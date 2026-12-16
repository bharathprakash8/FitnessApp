// mcp: FitCoach as a connector for ChatGPT and Claude (Model Context Protocol, Streamable HTTP,
// stateless JSON responses), plus the "Copy for AI" text for the app.
//
//   POST /mcp                                     JSON-RPC from ChatGPT / Claude. Needs an access
//                                                 token from Supabase Auth's OAuth 2.1 server
//                                                 (the person approved it on /oauth/consent).
//   GET  /mcp/.well-known/oauth-protected-resource  where to sign in (RFC 9728)
//   POST /mcp/export  { days }                    the app (person's own session): plain text
//
// Every read and write uses the PERSON's token, so RLS decides what is visible – the service
// role is used only to check that the account is active and to count today's connector meals.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

import { adminClient } from '../_shared/auth.ts';
import { corsHeaders } from '../_shared/http.ts';
import {
  activityDays,
  currentPlan,
  exportText,
  foodDays,
  loadMe,
  measurements,
  profileSummary,
  today,
  workoutDays,
  zonedToUtc,
  type Me,
} from '../_shared/myData.ts';
import { addDays } from '../_shared/util.ts';

const BASE = Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '');
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://fitcoach-ten-nu.vercel.app').replace(/\/$/, '');
// Two public addresses for the same connector:
//   https://<project>.supabase.co/functions/v1/mcp  (direct)
//   https://fitcoach-ten-nu.vercel.app/mcp          (Vercel rewrite adds ?via=web)
// The web one exists because some apps (Meta Muse) look for sign-in details at the domain root
// (/.well-known/oauth-protected-resource/...), which Supabase's gateway refuses ("No API key").
// We own the Vercel domain's root, so every discovery address answers there.
interface Where {
  resource: string;
  metadata: string;
}
function where(req: Request): Where {
  if (new URL(req.url).searchParams.get('via') === 'web') {
    return {
      resource: `${APP_URL}/mcp`,
      metadata: `${APP_URL}/.well-known/oauth-protected-resource/mcp`,
    };
  }
  const resource = `${BASE}/functions/v1/mcp`;
  return { resource, metadata: `${resource}/.well-known/oauth-protected-resource` };
}
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_AI_MEALS_PER_DAY = 25;

// ---------------------------------------------------------------- auth

interface Caller {
  db: SupabaseClient; // acts as the person (their token)
  me: Me;
  client: string | null; // OAuth client id (null = the app's own session)
}

class AuthError extends Error {}

function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1] ?? '';
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return {};
  }
}

async function authenticate(req: Request): Promise<Caller> {
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) throw new AuthError('missing token');
  const admin = adminClient();
  // getUser asks Supabase Auth, so a disconnected (revoked) session stops working at once.
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new AuthError('invalid token');
  const db = createClient(BASE, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: p } = await admin
    .from('profiles')
    .select('is_active, role, onboarded_at')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!p?.is_active || !['client', 'trainer'].includes(p.role) || !p.onboarded_at) {
    throw new AuthError('not allowed');
  }
  const me = await loadMe(db, data.user.id);
  if (!me) throw new AuthError('not allowed');
  const c = claims(token).client_id;
  return { db, me, client: typeof c === 'string' ? c : null };
}

// ---------------------------------------------------------------- tools

const Days = (def: number, max: number) =>
  z.coerce
    .number()
    .int()
    .min(1)
    .max(max)
    .default(def)
    .describe(`Number of days up to today (1–${max})`);

const Item = z.object({
  name: z.string().trim().min(1).max(80),
  portion: z.string().trim().max(60).optional(),
  calories: z.number().min(0).max(3000),
  protein_g: z.number().min(0).max(300).default(0),
  carbs_g: z.number().min(0).max(500).default(0),
  fat_g: z.number().min(0).max(300).default(0),
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const DEFAULT_TIME: Record<string, string> = {
  breakfast: '08:30',
  lunch: '13:30',
  snack: '17:00',
  dinner: '20:30',
};

type Tool = {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject<z.ZodRawShape>;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  run: (c: Caller, args: never) => Promise<unknown>;
};

const noArgs = { type: 'object', properties: {}, additionalProperties: false };
const daysSchema = (def: number, max: number) => ({
  type: 'object',
  properties: {
    days: {
      type: 'integer',
      minimum: 1,
      maximum: max,
      default: def,
      description: `Number of days up to and including today (1–${max}).`,
    },
  },
  additionalProperties: false,
});

const TOOLS: Tool[] = [
  {
    name: 'get_profile',
    title: 'My profile and targets',
    description:
      "The person's basics (age, sex, height, latest weight, goal, diet preference, foods they avoid, injuries and health notes), today's date in their time zone and the daily calorie, protein, carbs, fat and water target their trainer set. Start here.",
    input: z.object({}),
    inputSchema: noArgs,
    readOnly: true,
    run: (c) => profileSummary(c.db, c.me),
  },
  {
    name: 'get_food_log',
    title: 'Food log',
    description:
      "Meals logged per day (time, meal, items with portions and calories, protein/carbs/fat) with day totals and that day's calorie and protein target. Calories are estimates. Days with nothing logged are left out.",
    input: z.object({ days: Days(7, 31) }),
    inputSchema: daysSchema(7, 31),
    readOnly: true,
    run: (c, a: { days: number }) => {
      const to = today(c.me);
      return foodDays(c.db, c.me, addDays(to, -(a.days - 1)), to);
    },
  },
  {
    name: 'get_workouts',
    title: 'Workouts',
    description:
      'Workout sets logged per day (exercise, kg × reps or minutes) and the current workout plan from their trainer.',
    input: z.object({ days: Days(14, 90) }),
    inputSchema: daysSchema(14, 90),
    readOnly: true,
    run: async (c, a: { days: number }) => {
      const to = today(c.me);
      const [logged, plan] = await Promise.all([
        workoutDays(c.db, c.me, addDays(to, -(a.days - 1)), to),
        currentPlan(c.db, c.me),
      ]);
      return { current_plan: plan, logged };
    },
  },
  {
    name: 'get_activity',
    title: 'Steps, burn, sleep and water',
    description:
      'Per day: steps, active and resting calories and sleep from the phone or watch (Health Connect / Apple Health, or entered by hand), and water drunk.',
    input: z.object({ days: Days(14, 90) }),
    inputSchema: daysSchema(14, 90),
    readOnly: true,
    run: (c, a: { days: number }) => {
      const to = today(c.me);
      return activityDays(c.db, c.me, addDays(to, -(a.days - 1)), to);
    },
  },
  {
    name: 'get_weight_history',
    title: 'Weight and waist',
    description: 'Weight (kg) and waist (cm) measurements with notes.',
    input: z.object({ days: Days(180, 730) }),
    inputSchema: daysSchema(180, 730),
    readOnly: true,
    run: (c, a: { days: number }) => measurements(c.db, c.me, addDays(today(c.me), -(a.days - 1))),
  },
  {
    name: 'log_meal',
    title: 'Log a meal',
    description:
      "Save a meal to the person's FitCoach food log. Only use this when the person asks you to log it, and show them the items and calories first. Give your best estimate per item; they can edit it in the app. Date defaults to today, time to the usual time for that meal.",
    input: z.object({
      meal_type: z.enum(['breakfast', 'lunch', 'snack', 'dinner']),
      items: z.array(Item).min(1).max(15),
      date: z.string().regex(DATE).optional(),
      time: z.string().regex(TIME).optional(),
    }),
    inputSchema: {
      type: 'object',
      properties: {
        meal_type: { type: 'string', enum: ['breakfast', 'lunch', 'snack', 'dinner'] },
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 15,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Food name, e.g. "Chapati"' },
              portion: { type: 'string', description: 'e.g. "2 pieces" or "1 katori (150 g)"' },
              calories: { type: 'number', minimum: 0, maximum: 3000 },
              protein_g: { type: 'number', minimum: 0 },
              carbs_g: { type: 'number', minimum: 0 },
              fat_g: { type: 'number', minimum: 0 },
            },
            required: ['name', 'calories'],
            additionalProperties: false,
          },
        },
        date: { type: 'string', description: 'YYYY-MM-DD, today or up to 7 days back' },
        time: { type: 'string', description: "HH:MM, 24-hour, in the person's time zone" },
      },
      required: ['meal_type', 'items'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (c, a: never) => logMeal(c, a),
  },
  {
    name: 'log_water',
    title: 'Add water',
    description:
      'Add water the person drank today to their FitCoach water tracker (ml). Only when they ask.',
    input: z.object({ ml: z.coerce.number().int().min(50).max(2000) }),
    inputSchema: {
      type: 'object',
      properties: {
        ml: {
          type: 'integer',
          minimum: 50,
          maximum: 2000,
          description: 'Millilitres, e.g. 250 for one glass',
        },
      },
      required: ['ml'],
      additionalProperties: false,
    },
    readOnly: false,
    run: (c, a: { ml: number }) => logWater(c, a.ml),
  },
];

async function clientName(id: string | null) {
  if (!id) return 'an AI app';
  try {
    const { data } = await adminClient().auth.admin.oauth.getClient(id);
    return (data as { client_name?: string } | null)?.client_name || 'an AI app';
  } catch {
    return 'an AI app';
  }
}

async function logMeal(
  c: Caller,
  a: {
    meal_type: string;
    items: z.infer<typeof Item>[];
    date?: string;
    time?: string;
  },
) {
  if (c.me.role !== 'client' && c.me.role !== 'trainer') throw new ToolError('Not allowed.');
  const tz = c.me.timezone || 'Asia/Kolkata';
  const now = today(c.me);
  const day = a.date ?? now;
  if (day > now || day < addDays(now, -7)) {
    throw new ToolError(`The date must be between ${addDays(now, -7)} and today (${now}).`);
  }
  const at = a.time
    ? zonedToUtc(day, a.time, tz)
    : day === now
      ? new Date()
      : zonedToUtc(day, DEFAULT_TIME[a.meal_type]!, tz);
  if (at.getTime() > Date.now() + 5 * 60_000) throw new ToolError('That time is in the future.');

  const { count } = await adminClient()
    .from('meal_logs')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', c.me.id)
    .eq('source', 'assistant')
    .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= MAX_AI_MEALS_PER_DAY) {
    throw new ToolError(
      'Daily limit reached for meals added from AI apps. Please log in the FitCoach app.',
    );
  }

  const items = a.items.map((i) => ({
    name: i.name,
    portion: i.portion ?? '',
    calories: Math.round(i.calories),
    protein_g: Math.round(i.protein_g * 10) / 10,
    carbs_g: Math.round(i.carbs_g * 10) / 10,
    fat_g: Math.round(i.fat_g * 10) / 10,
    confidence: 'medium',
  }));
  const sum = (k: 'protein_g' | 'carbs_g' | 'fat_g') =>
    Math.min(999, Math.round(items.reduce((s, i) => s + i[k], 0) * 10) / 10);
  const total = Math.min(
    10000,
    items.reduce((s, i) => s + i.calories, 0),
  );
  const { data, error } = await c.db
    .from('meal_logs')
    .insert({
      client_id: c.me.id,
      eaten_at: at.toISOString(),
      eaten_on: day,
      meal_type: a.meal_type,
      source: 'assistant',
      input_text: `Added from ${await clientName(c.client)}`.slice(0, 1000),
      items,
      total_calories: total,
      protein_g: sum('protein_g'),
      carbs_g: sum('carbs_g'),
      fat_g: Math.min(999, sum('fat_g')),
    })
    .select('id')
    .single();
  if (error) {
    console.error('log_meal failed:', error.message);
    throw new ToolError('Could not save the meal. Please try again or log it in the FitCoach app.');
  }
  const [dayFood] = await foodDays(c.db, c.me, day, day);
  return {
    saved: true,
    meal_id: data.id,
    date: day,
    meal_calories: total,
    day_total_calories: dayFood?.total.calories ?? total,
    day_target_calories: dayFood?.target_calories ?? null,
    note: 'Saved as an estimate. The person can edit or delete it in FitCoach → Food.',
  };
}

async function logWater(c: Caller, ml: number) {
  const day = today(c.me);
  const { data: row } = await c.db
    .from('habits_daily')
    .select('water_ml')
    .eq('client_id', c.me.id)
    .eq('habit_date', day)
    .maybeSingle();
  const water = Math.min(10000, Number(row?.water_ml ?? 0) + ml);
  const { error } = await c.db
    .from('habits_daily')
    .upsert({ client_id: c.me.id, habit_date: day, water_ml: water });
  if (error) {
    console.error('log_water failed:', error.message);
    throw new ToolError('Could not save the water. Please try again in the FitCoach app.');
  }
  return { saved: true, date: day, water_today_ml: water };
}

class ToolError extends Error {}

// ---------------------------------------------------------------- JSON-RPC

const INSTRUCTIONS =
  "FitCoach is a private fitness coaching app (India) where a personal trainer guides each person. These tools read the signed-in person's own food log, workouts, phone activity, water and weight, and can log a meal or water when they ask. Food calories are estimates. Use kg, cm, kcal and ml. Be encouraging and practical, and respect their diet preference and foods they avoid. Do not give medical advice, diagnose, or recommend supplements or medicines – for pain, symptoms or health conditions tell them to speak to their trainer or a doctor. Their trainer's targets and plan come first; do not tell them to ignore them.";

type RpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

const ok = (id: RpcRequest['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: RpcRequest['id'], code: number, message: string) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
});

async function handleRpc(c: Caller, m: RpcRequest) {
  const id = m.id;
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion ?? '');
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'fitcoach', title: 'FitCoach', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: {
            title: t.title,
            readOnlyHint: t.readOnly,
            destructiveHint: false,
            idempotentHint: t.readOnly,
            openWorldHint: false,
          },
        })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      const parsed = tool.input.safeParse(m.params?.arguments ?? {});
      if (!parsed.success) {
        return ok(id, {
          content: [
            {
              type: 'text',
              text: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`,
            },
          ],
          isError: true,
        });
      }
      try {
        const result = await tool.run(c, parsed.data as never);
        const structured = Array.isArray(result) ? { days: result } : (result ?? {});
        return ok(id, {
          content: [{ type: 'text', text: JSON.stringify(structured) }],
          structuredContent: structured,
        });
      } catch (err) {
        if (err instanceof ToolError) {
          return ok(id, { content: [{ type: 'text', text: err.message }], isError: true });
        }
        console.error('tool failed:', tool.name, err instanceof Error ? err.message : String(err));
        return ok(id, {
          content: [
            { type: 'text', text: 'Something went wrong reading FitCoach. Please try again.' },
          ],
          isError: true,
        });
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${String(m.method)}`);
  }
}

// ---------------------------------------------------------------- HTTP

const MCP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};

const reply = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...MCP_CORS, 'Content-Type': 'application/json', ...extra },
  });

const unauthorized = (why: string, at: Where) =>
  reply(
    401,
    { error: 'unauthorized', error_description: 'Connect FitCoach and sign in first.' },
    {
      'WWW-Authenticate': `Bearer resource_metadata="${at.metadata}"${why === 'missing token' ? '' : ', error="invalid_token"'}`,
    },
  );

async function mcp(req: Request) {
  if (req.method === 'GET' || req.method === 'DELETE') {
    // No server-sent events stream and no sessions: every reply comes back on the POST.
    return reply(405, { error: 'Use POST' }, { Allow: 'POST' });
  }
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' });
  let caller: Caller;
  try {
    caller = await authenticate(req);
  } catch (err) {
    if (err instanceof AuthError) {
      return err.message === 'not allowed'
        ? reply(403, {
            error: 'forbidden',
            error_description: 'This FitCoach account cannot be connected.',
          })
        : unauthorized(err.message, where(req));
    }
    throw err;
  }
  const body = await req.json().catch(() => undefined);
  if (body === undefined) return reply(400, fail(null, -32700, 'Parse error'));
  const list: RpcRequest[] = Array.isArray(body) ? body : [body];
  const answers = [];
  for (const m of list) {
    if (m?.id === undefined || m.id === null) continue; // notification: nothing to answer
    answers.push(await handleRpc(caller, m));
  }
  if (!answers.length) return new Response(null, { status: 202, headers: MCP_CORS });
  return reply(200, Array.isArray(body) ? answers : answers[0]);
}

const ExportInput = z.object({ days: z.union([z.literal(7), z.literal(30)]).default(7) });

async function exportForApp(req: Request) {
  const cors = { ...corsHeaders(req), 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return new Response('{}', { status: 405, headers: cors });
  try {
    const c = await authenticate(req);
    if (c.client) throw new AuthError('not allowed'); // only the app's own session
    const parsed = ExportInput.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: { code: 'invalid_input', message: 'Pick 7 or 30 days' } }),
        { status: 400, headers: cors },
      );
    }
    const text = await exportText(c.db, c.me, parsed.data.days);
    return new Response(JSON.stringify({ data: { text } }), { headers: cors });
  } catch (err) {
    if (err instanceof AuthError) {
      return new Response(
        JSON.stringify({ error: { code: 'unauthorized', message: 'Please log in again.' } }),
        { status: 401, headers: cors },
      );
    }
    console.error('export failed:', err instanceof Error ? err.message : String(err));
    return new Response(
      JSON.stringify({ error: { code: 'internal', message: 'Something went wrong' } }),
      { status: 500, headers: cors },
    );
  }
}

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  try {
    if (path.endsWith('/export')) return await exportForApp(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: MCP_CORS });
    if (path.endsWith('/.well-known/oauth-protected-resource')) {
      return reply(200, {
        resource: where(req).resource,
        authorization_servers: [`${BASE}/auth/v1`],
        bearer_methods_supported: ['header'],
        resource_name: 'FitCoach',
      });
    }
    return await mcp(req);
  } catch (err) {
    console.error('mcp error:', err instanceof Error ? err.message : String(err));
    return reply(500, fail(null, -32603, 'Internal error'));
  }
});
