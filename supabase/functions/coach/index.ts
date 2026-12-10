// coach: the AI coach (see the ai_coach migration).
// Head coach (Claude, header x-coach-key = COACH_API_KEY):
//   { action: 'digest' }                       everyone on the AI coach: day summary, meals to
//                                              check (1-hour photo links), open questions, playbook
//   { action: 'start_run' }                    → { run_id, mode }
//   { action: 'apply', run_id, actions: [] }   each action is checked against the safety rules;
//                                              dry_run = proposed only, live = small changes applied
//   { action: 'finish_run', run_id, report, people?, photos? }
// Scheduler (pg_cron, x-cron-secret): { action: 'tick' } morning/evening notes from the day coach
//   and a "head coach didn't run" alert for admins at 9 AM IST; { action: 'head_tick' } the daily
//   head coach review on Gemini, a few people per call.
// Client (JWT, mapped to the AI coach): { action: 'ask', question }  "Ask the coach".
// The head coach key may also run 'setup' (first set-up) and 'note_now' (a note on demand).
// Admin (JWT): setup | set_mode | approve | reject | undo | answer | save_playbook | note_now
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

import { COACH_CHAIN, generateJsonVia } from '../_shared/ai.ts';
import { adminClient, requireCaller } from '../_shared/auth.ts';
import {
  activePlan,
  addDays,
  adminIds,
  ASK_SCHEMA,
  ASK_SYSTEM,
  calorieFloor,
  chatSummary,
  coachAccount,
  coachedPeople,
  coachMode,
  currentTarget,
  escalatedLine,
  isCoached,
  isRedFlag,
  latestWeight,
  mentionsSymptom,
  loadCoachedPerson,
  loadPerson,
  localDate,
  localMinutes,
  localNow,
  NOTE_SCHEMA,
  NOTE_SYSTEM,
  personSummary,
  playbookFor,
  redFlagReply,
  requiredTags,
  type CoachPerson,
} from '../_shared/coach.ts';
import { clientBackground } from '../_shared/background.ts';
import { sendToUsers } from '../_shared/fcm.ts';
import { generateJson, type Part } from '../_shared/gemini.ts';
import { HEAD_SCHEMA, HEAD_SYSTEM } from '../_shared/headCoach.ts';
import {
  ADVICE_PROMPT,
  ADVICE_SCHEMA,
  AiResult,
  portionAdvice,
  SYSTEM as MEAL_SYSTEM,
} from '../_shared/mealAi.ts';
import type { PlateItem } from '../_shared/portion.ts';
import { HttpError, serveJson } from '../_shared/http.ts';
import { sameSecret } from '../_shared/util.ts';

type Db = SupabaseClient;
const IST = 'Asia/Kolkata';
const COACH_EMAIL = 'ai.coach@fitcoach.app';

const push = (db: Db, ids: string[], title: string, body: string, url: string, tag: string) =>
  sendToUsers(db, ids, { title, body: body.slice(0, 180), url, tag }).catch((e) =>
    console.error('push failed', e instanceof Error ? e.message : String(e)),
  );

// ---------------------------------------------------------------------------
// Actions from the head coach (also used for admin approvals)
// ---------------------------------------------------------------------------
const Item = z.object({
  name: z.string().trim().min(1).max(80),
  portion: z.string().trim().max(80).default(''),
  calories: z.number().min(0).max(5000),
  protein_g: z.number().min(0).max(500).default(0),
  carbs_g: z.number().min(0).max(1000).default(0),
  fat_g: z.number().min(0).max(500).default(0),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const Action = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('check_meal'), meal_id: uuid }),
  z.object({
    kind: z.literal('correct_meal'),
    meal_id: uuid,
    items: z.array(Item).min(1).max(20),
    reason: z.string().trim().min(1).max(300),
  }),
  z.object({
    kind: z.literal('day_plan'),
    client_id: uuid,
    date: day,
    plan: z.enum(['workout', 'light', 'rest']),
    plan_day_id: uuid.nullable().optional(),
    note: z.string().trim().max(500).optional(),
    kcal_adjust: z.number().int().min(-200).max(200).default(0),
  }),
  z.object({
    kind: z.literal('note'),
    client_id: uuid,
    date: day,
    text: z.string().trim().min(1).max(1500),
  }),
  z.object({ kind: z.literal('answer'), query_id: uuid, text: z.string().trim().min(1).max(2000) }),
  z.object({
    kind: z.literal('playbook'),
    client_id: uuid.nullable(),
    body: z.string().max(20000),
  }),
  z.object({
    kind: z.literal('target'),
    client_id: uuid,
    calories: z.number().int(),
    protein_g: z.number().int(),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    kind: z.literal('assign_plan'),
    client_id: uuid,
    plan_id: uuid,
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    kind: z.literal('flag'),
    client_id: uuid.nullable().optional(),
    text: z.string().trim().min(1).max(1000),
  }),
]);
type ActionInput = z.infer<typeof Action>;

/** Always waits for the admin's OK, even in live mode. */
const NEEDS_APPROVAL = new Set(['target', 'assign_plan']);

interface Ctx {
  db: Db;
  coachId: string;
  people: Map<string, CoachPerson>;
}

class Refused extends Error {}

async function personOf(ctx: Ctx, clientId: string) {
  const known = ctx.people.get(clientId);
  if (known) return known;
  const p = await loadCoachedPerson(ctx.db, ctx.coachId, clientId);
  if (!p) throw new Refused('This person is not on the AI coach');
  ctx.people.set(clientId, p);
  return p;
}

const totalsOf = (items: z.infer<typeof Item>[]) => ({
  total_calories: Math.round(items.reduce((s, i) => s + i.calories, 0)),
  protein_g: Math.round(items.reduce((s, i) => s + i.protein_g, 0) * 10) / 10,
  carbs_g: Math.round(items.reduce((s, i) => s + i.carbs_g, 0) * 10) / 10,
  fat_g: Math.round(items.reduce((s, i) => s + i.fat_g, 0) * 10) / 10,
});

/**
 * Check one action against the safety rules and, when `apply` is true, carry it out.
 * Returns the row to store in coach_actions (kind may change: a big correction becomes a
 * suggestion the person accepts or not).
 */
async function runAction(ctx: Ctx, a: ActionInput, apply: boolean) {
  const { db } = ctx;
  const now = new Date().toISOString();

  switch (a.kind) {
    case 'check_meal':
    case 'correct_meal': {
      const { data: meal } = await db
        .from('meal_logs')
        .select(
          'id, client_id, items, total_calories, protein_g, carbs_g, fat_g, edited, coach_original',
        )
        .eq('id', a.meal_id)
        .maybeSingle();
      if (!meal) throw new Refused('Meal not found');
      await personOf(ctx, meal.client_id);
      const before = {
        items: meal.items,
        total_calories: meal.total_calories,
        protein_g: meal.protein_g,
        carbs_g: meal.carbs_g,
        fat_g: meal.fat_g,
      };
      if (a.kind === 'check_meal') {
        if (apply) await db.from('meal_logs').update({ coach_checked_at: now }).eq('id', meal.id);
        return { kind: a.kind, client_id: meal.client_id, target_id: meal.id, before: null };
      }
      const t = totalsOf(a.items);
      const diff = Math.abs(t.total_calories - Number(meal.total_calories));
      // Big = more than 300 kcal, or more than 150 kcal and over 60% of the meal.
      const big =
        diff > 300 || (diff > 150 && meal.total_calories > 0 && diff / meal.total_calories > 0.6);
      // The person's own edits, and big changes, are only suggested.
      if (meal.edited || big) {
        if (apply) {
          await db
            .from('meal_logs')
            .update({
              coach_suggestion: { items: a.items, ...t, reason: a.reason },
              coach_checked_at: now,
            })
            .eq('id', meal.id);
        }
        return { kind: 'suggest_meal', client_id: meal.client_id, target_id: meal.id, before };
      }
      if (apply) {
        await db
          .from('meal_logs')
          .update({
            items: a.items,
            ...t,
            coach_original: meal.coach_original ?? before,
            coach_reason: a.reason,
            coach_checked_at: now,
            coach_suggestion: null,
          })
          .eq('id', meal.id);
      }
      return { kind: a.kind, client_id: meal.client_id, target_id: meal.id, before };
    }

    case 'day_plan': {
      const p = await personOf(ctx, a.client_id);
      const today = localDate(p.timezone || IST);
      if (a.date !== today && a.date !== addDays(today, 1)) {
        throw new Refused('A day plan can only be for today or tomorrow');
      }
      if (a.plan_day_id) {
        const plan = await activePlan(db, p.id);
        const dayRow = plan?.days.find((d) => d.id === a.plan_day_id);
        if (!dayRow) throw new Refused('That workout day is not in their active plan');
        const need = requiredTags(p, today);
        const unsafe = dayRow.exercises.filter((e) => need.some((t) => !e.tags.includes(t)));
        if (unsafe.length) {
          throw new Refused(
            `Not safe for this person (${need.join(', ')}): ${unsafe.map((e) => e.name).join(', ')}`,
          );
        }
      }
      const { data: prev } = await db
        .from('coach_day_plans')
        .select('*')
        .eq('client_id', p.id)
        .eq('plan_date', a.date)
        .maybeSingle();
      if (apply) {
        await db.from('coach_day_plans').upsert({
          client_id: p.id,
          plan_date: a.date,
          kind: a.plan,
          plan_day_id: a.plan_day_id ?? null,
          note: a.note ?? null,
          kcal_adjust: a.kcal_adjust,
          status: 'active',
        });
      }
      return { kind: a.kind, client_id: p.id, target_id: a.date, before: prev };
    }

    case 'note': {
      const p = await personOf(ctx, a.client_id);
      const today = localDate(p.timezone || IST);
      if (a.date !== today) throw new Refused('Notes are for today only');
      const { data: prev } = await db
        .from('coach_notes')
        .select('body, status')
        .eq('client_id', p.id)
        .eq('note_date', a.date)
        .eq('kind', 'head')
        .maybeSingle();
      if (apply) {
        await db.from('coach_notes').upsert(
          {
            client_id: p.id,
            note_date: a.date,
            kind: 'head',
            body: a.text,
            source: 'claude',
            status: 'shared',
          },
          { onConflict: 'client_id,note_date,kind' },
        );
        await push(
          db,
          [p.id],
          p.language === 'kn' ? 'ನಿಮ್ಮ ಕೋಚ್‌ನ ಇಂದಿನ ಸಂದೇಶ 🌞' : "Your coach's note for today 🌞",
          a.text,
          '/today',
          'coach-note',
        );
      }
      return { kind: a.kind, client_id: p.id, target_id: a.date, before: prev };
    }

    case 'answer': {
      const { data: q } = await db
        .from('coach_queries')
        .select('id, client_id, follow_up, status')
        .eq('id', a.query_id)
        .maybeSingle();
      if (!q) throw new Refused('Question not found');
      const p = await personOf(ctx, q.client_id);
      if (apply) {
        await db
          .from('coach_queries')
          .update({
            follow_up: a.text,
            follow_up_by: 'claude',
            followed_up_at: now,
            status: 'resolved',
          })
          .eq('id', q.id);
        await push(
          db,
          [p.id],
          p.language === 'kn' ? 'ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರ 💬' : 'Your coach answered 💬',
          a.text,
          '/coach',
          'coach-answer',
        );
      }
      return { kind: a.kind, client_id: p.id, target_id: q.id, before: q };
    }

    case 'playbook': {
      if (a.client_id) await personOf(ctx, a.client_id);
      const q = db.from('coach_playbook').select('id, body');
      const { data: prev } = await (
        a.client_id ? q.eq('client_id', a.client_id) : q.is('client_id', null)
      ).maybeSingle();
      if (apply) {
        if (prev) {
          await db
            .from('coach_playbook')
            .update({ body: a.body, updated_by: 'claude', updated_at: now })
            .eq('id', prev.id);
        } else {
          await db
            .from('coach_playbook')
            .insert({ client_id: a.client_id, body: a.body, updated_by: 'claude' });
        }
      }
      return {
        kind: a.kind,
        client_id: a.client_id,
        target_id: a.client_id ?? 'shared',
        before: prev ? { body: prev.body } : null,
      };
    }

    case 'target': {
      const p = await personOf(ctx, a.client_id);
      const today = localDate(p.timezone || IST);
      const cur = await currentTarget(db, p.id, today);
      const floor = calorieFloor(p);
      if (a.calories < floor) throw new Refused(`Calories below the safe floor (${floor} kcal)`);
      if (cur && Math.abs(a.calories - cur.calories) > cur.calories * 0.1 + 1) {
        throw new Refused('A target may change by at most 10% at a time');
      }
      const weight = (await latestWeight(db, p.id))[0]?.weight_kg;
      if (weight && (a.protein_g < weight * 0.8 - 1 || a.protein_g > weight * 2.5)) {
        throw new Refused('Protein must be between 0.8 and 2.5 g per kg of body weight');
      }
      let after: Record<string, unknown> = {};
      if (apply) {
        const fat = Math.round((a.calories * 0.25) / 9);
        const carbs = Math.max(0, Math.round((a.calories - a.protein_g * 4 - fat * 9) / 4));
        const { data: row, error } = await db
          .from('targets')
          .insert({
            client_id: p.id,
            calories: a.calories,
            protein_g: a.protein_g,
            carbs_g: carbs,
            fat_g: fat,
            water_ml: cur?.water_ml ?? null,
            effective_from: today,
            set_by: ctx.coachId,
          })
          .select('id')
          .single();
        if (error) throw error;
        after = { target_row_id: row.id };
      }
      return { kind: a.kind, client_id: p.id, target_id: p.id, before: cur, extra: after };
    }

    case 'assign_plan': {
      const p = await personOf(ctx, a.client_id);
      // Assisted clients: their trainer owns the plan – the coach only picks days in it.
      if (p.supervisor) throw new Refused(`${p.supervisor.name} manages this person's plan`);
      // Assisted clients: their trainer owns the plan – the coach only picks days in it.
      if (p.supervisor) throw new Refused();
      const { data: plan } = await db
        .from('workout_plans')
        .select('id, trainer_id')
        .eq('id', a.plan_id)
        .maybeSingle();
      if (!plan || plan.trainer_id !== ctx.coachId) throw new Refused('Only the coach’s own plans');
      const { data: ex } = await db
        .from('plan_days')
        .select('plan_exercises(exercises(name, safety_tags))')
        .eq('plan_id', plan.id);
      const need = requiredTags(p, localDate(p.timezone || IST));
      type PlanDayEx = {
        plan_exercises:
          { exercises: { name: string; safety_tags: string[] | null } | null }[] | null;
      };
      const unsafe = ((ex ?? []) as unknown as PlanDayEx[])
        .flatMap((d) => d.plan_exercises ?? [])
        .filter((pe) => need.some((t) => !(pe.exercises?.safety_tags ?? []).includes(t)))
        .map((pe) => pe.exercises?.name);
      if (unsafe.length) throw new Refused(`Plan not safe for this person: ${unsafe.join(', ')}`);
      const current = await activePlan(db, p.id);
      if (apply) {
        const { error } = await db
          .from('plan_assignments')
          .insert({ plan_id: plan.id, client_id: p.id, is_active: true, assigned_by: ctx.coachId });
        if (error) throw error;
      }
      return {
        kind: a.kind,
        client_id: p.id,
        target_id: plan.id,
        before: current ? { plan_id: current.id } : null,
      };
    }

    case 'flag': {
      let name = '';
      let to: string[] | null = null;
      if (a.client_id) {
        const p = await personOf(ctx, a.client_id);
        name = p.full_name ?? '';
        if (p.supervisor) to = [p.supervisor.id];
      }
      if (apply) {
        await push(
          db,
          to ?? (await adminIds(db)),
          `Coach flag${name ? `: ${name}` : ''}`,
          a.text,
          '/admin',
          'coach-flag',
        );
      }
      return { kind: a.kind, client_id: a.client_id ?? null, target_id: null, before: null };
    }
  }
}

/** Assisted clients: the trainer approves, unless they chose to let small changes apply. */
async function needsTrainerOk(ctx: Ctx, input: ActionInput) {
  let clientId: string | null = 'client_id' in input ? (input.client_id ?? null) : null;
  if (!clientId && 'meal_id' in input) {
    const { data } = await ctx.db
      .from('meal_logs')
      .select('client_id')
      .eq('id', input.meal_id)
      .maybeSingle();
    clientId = data?.client_id ?? null;
  }
  if (!clientId && 'query_id' in input) {
    const { data } = await ctx.db
      .from('coach_queries')
      .select('client_id')
      .eq('id', input.query_id)
      .maybeSingle();
    clientId = data?.client_id ?? null;
  }
  if (!clientId) return false;
  const p = await personOf(ctx, clientId).catch(() => null);
  return Boolean(p?.supervisor && !p.supervisor.auto_apply);
}

async function recordAction(
  ctx: Ctx,
  runId: string | null,
  input: ActionInput,
  mode: 'dry_run' | 'live',
) {
  const proposeOnly =
    mode === 'dry_run' || NEEDS_APPROVAL.has(input.kind) || (await needsTrainerOk(ctx, input));
  try {
    const r = await runAction(ctx, input, !proposeOnly);
    const reason = 'reason' in input ? input.reason : 'note' in input ? (input.note ?? null) : null;
    const { data, error } = await ctx.db
      .from('coach_actions')
      .insert({
        run_id: runId,
        client_id: r.client_id,
        kind: r.kind,
        target_id: r.target_id,
        before: r.before ?? null,
        after: { ...input, ...('extra' in r ? r.extra : {}) },
        reason,
        status: proposeOnly ? 'proposed' : 'applied',
      })
      .select('id, kind, status')
      .single();
    if (error) throw error;
    return data;
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    // Only keep the person link when they really are on the coach (an unknown id would
    // break the insert).
    const cid = 'client_id' in input ? (input.client_id ?? null) : null;
    const { data } = await ctx.db
      .from('coach_actions')
      .insert({
        run_id: runId,
        client_id: cid && ctx.people.has(cid) ? cid : null,
        kind: input.kind,
        after: input,
        status: 'refused',
        refused_reason: err.message,
      })
      .select('id, kind, status, refused_reason')
      .single();
    return data ?? { kind: input.kind, status: 'refused', refused_reason: err.message };
  }
}

// ---------------------------------------------------------------------------
// Undo (admin)
// ---------------------------------------------------------------------------
async function undo(ctx: Ctx, id: string) {
  const { db } = ctx;
  const { data: a } = await db.from('coach_actions').select('*').eq('id', id).maybeSingle();
  if (!a) throw new HttpError(404, 'Change not found', 'not_found');
  if (a.status !== 'applied')
    throw new HttpError(400, 'Only applied changes can be undone', 'bad_state');
  const before = a.before as Record<string, unknown> | null;
  const after = a.after as Record<string, unknown>;
  switch (a.kind) {
    case 'correct_meal':
      await db
        .from('meal_logs')
        .update({ ...(before ?? {}), coach_original: null, coach_reason: null })
        .eq('id', a.target_id);
      break;
    case 'suggest_meal':
      await db.from('meal_logs').update({ coach_suggestion: null }).eq('id', a.target_id);
      break;
    case 'check_meal':
      await db.from('meal_logs').update({ coach_checked_at: null }).eq('id', a.target_id);
      break;
    case 'day_plan':
      if (before) await db.from('coach_day_plans').upsert(before);
      else {
        await db
          .from('coach_day_plans')
          .update({ status: 'undone' })
          .eq('client_id', a.client_id)
          .eq('plan_date', a.target_id);
      }
      break;
    case 'note':
      if (before) {
        await db
          .from('coach_notes')
          .update(before)
          .eq('client_id', a.client_id)
          .eq('note_date', a.target_id)
          .eq('kind', 'head');
      } else {
        await db
          .from('coach_notes')
          .update({ status: 'undone' })
          .eq('client_id', a.client_id)
          .eq('note_date', a.target_id)
          .eq('kind', 'head');
      }
      break;
    case 'answer':
      await db
        .from('coach_queries')
        .update({
          follow_up: (before?.follow_up as string | null) ?? null,
          status: (before?.status as string) ?? 'escalated',
          follow_up_by: null,
          followed_up_at: null,
        })
        .eq('id', a.target_id);
      break;
    case 'playbook': {
      const q = db
        .from('coach_playbook')
        .update({ body: (before?.body as string) ?? '', updated_by: 'admin' });
      await (a.client_id ? q.eq('client_id', a.client_id) : q.is('client_id', null));
      break;
    }
    case 'target':
      if (after.target_row_id) await db.from('targets').delete().eq('id', after.target_row_id);
      break;
    case 'assign_plan':
      if (before?.plan_id) {
        await db.from('plan_assignments').insert({
          plan_id: before.plan_id,
          client_id: a.client_id,
          is_active: true,
          assigned_by: ctx.coachId,
        });
      } else {
        await db
          .from('plan_assignments')
          .update({ is_active: false })
          .eq('client_id', a.client_id)
          .eq('plan_id', a.target_id)
          .eq('is_active', true);
      }
      break;
    default:
      throw new HttpError(400, 'This change cannot be undone', 'bad_state');
  }
  await db
    .from('coach_actions')
    .update({ status: 'undone', decided_at: new Date().toISOString() })
    .eq('id', id);
  return { status: 'undone' };
}

// ---------------------------------------------------------------------------
// Head coach: digest
// ---------------------------------------------------------------------------
async function personDigest(db: Db, p: CoachPerson) {
  const today = localDate(p.timezone || IST);
  const [summary, playbook, background, meals, questions] = await Promise.all([
    personSummary(db, p, today),
    playbookFor(db, p.id),
    clientBackground(db, p, today),
    db
      .from('meal_logs')
      .select(
        'id, eaten_on, eaten_at, meal_type, source, input_text, items, total_calories, edited, photo_path, coach_suggestion',
      )
      .eq('client_id', p.id)
      .gte('eaten_on', addDays(today, -2))
      .is('coach_checked_at', null)
      .order('eaten_at'),
    db
      .from('coach_queries')
      .select('id, question, answer, status, red_flag, escalate_reason, created_at')
      .eq('client_id', p.id)
      .gte('created_at', new Date(Date.now() - 3 * 86_400_000).toISOString())
      .order('created_at'),
  ]);
  // Meals already waiting for a decision, or turned down, aren't proposed again each morning.
  const { data: decided } = await db
    .from('coach_actions')
    .select('target_id')
    .in('status', ['proposed', 'rejected'])
    .in(
      'target_id',
      (meals.data ?? []).map((m) => m.id),
    );
  const skip = new Set((decided ?? []).map((d) => d.target_id));
  const toCheck = [];
  for (const m of (meals.data ?? []).filter((x) => !skip.has(x.id))) {
    let photo_url: string | null = null;
    if (m.photo_path) {
      const { data } = await db.storage.from('meal-photos').createSignedUrl(m.photo_path, 3600);
      photo_url = data?.signedUrl ?? null;
    }
    toCheck.push({
      meal_id: m.id,
      date: m.eaten_on,
      meal_type: m.meal_type,
      source: m.source,
      typed_text: m.input_text,
      edited_by_person: m.edited,
      items: m.items,
      total_kcal: m.total_calories,
      photo_url,
    });
  }
  return {
    client_id: p.id,
    today,
    // "AI-only" (admin approves) or the human trainer the AI assists (they approve).
    coached_by: p.supervisor ? `AI assistant to trainer ${p.supervisor.name}` : 'AI-only',
    summary,
    background,
    person_playbook: playbook.person,
    meals_to_check: toCheck,
    questions_last_3_days: questions.data ?? [],
  };
}

/** The AI coach's shared rules and its own safe plans. */
async function coachLibrary(db: Db, coachId: string) {
  const { data: shared } = await db
    .from('coach_playbook')
    .select('body')
    .is('client_id', null)
    .maybeSingle();
  const { data: plans } = await db
    .from('workout_plans')
    .select('id, name, description, plan_days(id, day_index, title)')
    .eq('trainer_id', coachId);
  return { shared_playbook: shared?.body ?? '', coach_plans: plans ?? [] };
}

async function digest(db: Db, coachId: string) {
  const people = await coachedPeople(db, coachId);
  // Several people at a time (each needs ~20 small queries); 50 people stay well inside the
  // function time limit.
  const out = [];
  for (let i = 0; i < people.length; i += 5) {
    out.push(...(await Promise.all(people.slice(i, i + 5).map((p) => personDigest(db, p)))));
  }
  return {
    mode: await coachMode(db),
    generated_at: new Date().toISOString(),
    ...(await coachLibrary(db, coachId)),
    people: out,
    photos: out.reduce((n, d) => n + d.meals_to_check.filter((m) => m.photo_url).length, 0),
  };
}

// ---------------------------------------------------------------------------
// Head coach on the server (Gemini): one person per AI call, a few people per tick
// ---------------------------------------------------------------------------
type PersonDigest = Awaited<ReturnType<typeof personDigest>>;
interface HeadProgress {
  name: string;
  attempts: number;
  done: boolean;
  summary?: string;
  error?: string;
  photos?: number;
  counts?: Record<string, number>;
  needs_ok?: string[];
}
const MAX_PHOTOS_PER_PERSON = 12;
const MAX_ATTEMPTS = 3;
const IST_START = 420; // 7:00 AM

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/**
 * One AI action → a checked action for this person only. The person, date and ids can't point
 * at anyone else, whatever the AI (or text in someone's log) says.
 */
function headAction(raw: Record<string, unknown>, d: PersonDigest, planIds: Set<string>) {
  const client_id = d.client_id;
  const meal = d.meals_to_check.some((m) => m.meal_id === raw.meal_id);
  const open = d.questions_last_3_days.some(
    (q) => q.id === raw.query_id && q.status === 'escalated',
  );
  let input: unknown;
  switch (raw.kind) {
    case 'check_meal':
      if (!meal) return null;
      input = { kind: raw.kind, meal_id: raw.meal_id };
      break;
    case 'correct_meal':
      if (!meal) return null;
      input = { kind: raw.kind, meal_id: raw.meal_id, items: raw.items, reason: raw.reason };
      break;
    case 'day_plan':
      input = {
        kind: raw.kind,
        client_id,
        date: d.today,
        plan: raw.plan,
        // Only a day from their own active plan; otherwise the normal rotation.
        plan_day_id: d.summary.plan?.days.some((x) => x.plan_day_id === raw.plan_day_id)
          ? raw.plan_day_id
          : undefined,
        note: raw.note || undefined,
        kcal_adjust: raw.kcal_adjust ?? 0,
      };
      break;
    case 'note':
      input = { kind: raw.kind, client_id, date: d.today, text: raw.text };
      break;
    case 'answer':
      if (!open) return null;
      input = { kind: raw.kind, query_id: raw.query_id, text: raw.text };
      break;
    case 'playbook':
      input = { kind: raw.kind, client_id, body: raw.body };
      break;
    case 'target':
      input = {
        kind: raw.kind,
        client_id,
        calories: raw.calories,
        protein_g: raw.protein_g,
        reason: raw.reason,
      };
      break;
    case 'assign_plan':
      if (!planIds.has(String(raw.plan_id))) return null;
      input = { kind: raw.kind, client_id, plan_id: raw.plan_id, reason: raw.reason };
      break;
    case 'flag':
      input = { kind: raw.kind, client_id, text: raw.text };
      break;
    default:
      return null;
  }
  const parsed = Action.safeParse(input);
  return parsed.success ? parsed.data : null;
}

async function reviewPerson(
  ctx: Ctx,
  runId: string,
  mode: 'dry_run' | 'live',
  p: CoachPerson,
  library: Awaited<ReturnType<typeof coachLibrary>>,
  entry: HeadProgress,
  save: () => Promise<unknown>,
) {
  const d = await personDigest(ctx.db, p);
  const parts: Part[] = [];
  let photos = 0;
  const meals = [];
  for (const { photo_url, ...m } of d.meals_to_check) {
    meals.push(m);
    if (!photo_url || photos >= MAX_PHOTOS_PER_PERSON) continue;
    const img = await fetch(photo_url).catch(() => null);
    if (!img?.ok) continue;
    parts.push({ text: `Photo of meal_id ${m.meal_id}:` });
    parts.push({
      inline_data: { mime_type: 'image/jpeg', data: toBase64(await img.arrayBuffer()) },
    });
    photos++;
  }
  parts.push({
    text: JSON.stringify({
      shared_playbook: library.shared_playbook,
      coach_plans: library.coach_plans,
      weekday_today: new Date(`${d.today}T12:00:00Z`).toLocaleDateString('en-GB', {
        weekday: 'long',
      }),
      person: { ...d, meals_to_check: meals },
    }),
  });
  const json = (await generateJson({
    system: HEAD_SYSTEM,
    parts,
    schema: HEAD_SCHEMA,
    feature: 'head-coach',
    thinking: 'medium',
    timeoutMs: 50_000,
    budgetMs: 85_000,
  })) as { summary?: unknown; actions?: unknown };

  // From here on it is never tried again, so a failure can't send the same suggestions twice.
  entry.done = true;
  entry.photos = photos;
  entry.summary = String(json?.summary ?? '').slice(0, 1500);
  await save();

  const planIds = new Set(library.coach_plans.map((x) => x.id as string));
  const counts: Record<string, number> = {};
  const needsOk: string[] = [];
  const seen = new Set<string>();
  const raws = Array.isArray(json?.actions) ? (json.actions as Record<string, unknown>[]) : [];
  for (const raw of raws.slice(0, 60)) {
    const a = headAction(raw, d, planIds);
    if (!a) {
      counts.skipped = (counts.skipped ?? 0) + 1;
      continue;
    }
    // One day plan, one note and one playbook page per person.
    if (['day_plan', 'note', 'playbook'].includes(a.kind)) {
      if (seen.has(a.kind)) continue;
      seen.add(a.kind);
    }
    const r = await recordAction(ctx, runId, a, mode);
    const status = String(r?.status ?? 'error');
    counts[status] = (counts[status] ?? 0) + 1;
    if (NEEDS_APPROVAL.has(a.kind) && status === 'proposed') {
      needsOk.push(
        `${p.full_name ?? 'Someone'}: ${a.kind === 'target' ? 'a target' : 'a workout plan'}`,
      );
    }
  }
  entry.counts = counts;
  entry.needs_ok = needsOk;
  await save();
}

function headReport(mode: string, list: HeadProgress[]) {
  const ok = list.filter((e) => e.done);
  const failed = list.filter((e) => !e.done);
  const waiting = ok.reduce((n, e) => n + (e.counts?.proposed ?? 0), 0);
  const applied = ok.reduce((n, e) => n + (e.counts?.applied ?? 0), 0);
  const first =
    `Head coach checked ${ok.length} of ${list.length} people: ` +
    (mode === 'live'
      ? `${applied} changes made, ${waiting} waiting for OK.`
      : `${waiting} suggestions waiting.`);
  const blocks = list.map((e) => {
    const tally = Object.entries(e.counts ?? {})
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
    return e.done
      ? `${e.name}\n${e.summary ?? ''}${tally ? `\n(${tally})` : ''}`
      : `${e.name}\nNot reviewed: ${e.error ?? 'the AI was busy'}`;
  });
  const needs = ok.flatMap((e) => e.needs_ok ?? []);
  return [
    first,
    ...blocks,
    needs.length ? `Needs your OK:\n${needs.join('\n')}` : '',
    failed.length ? 'Those not reviewed keep their normal plans today.' : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

async function headTick(db: Db, force: boolean) {
  const started = Date.now();
  const coach = await coachAccount(db);
  if (!coach) return { skipped: 'no coach' };
  const mode = await coachMode(db);
  if (mode === 'off') return { skipped: 'off' };
  if (!force && localMinutes(IST) < IST_START) return { skipped: 'too early' };
  const dayStart = `${localDate(IST)}T00:00:00+05:30`;

  const { data: existing } = await db
    .from('coach_runs')
    .select('id, mode, finished_at, progress')
    .eq('source', 'gemini')
    .gte('started_at', dayStart)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing?.finished_at) return { finished: true, already: true };

  let run = existing;
  if (!run) {
    // Yesterday's unanswered notes and day plans are out of date by now.
    await db
      .from('coach_actions')
      .update({ status: 'rejected', decided_at: new Date().toISOString() })
      .eq('status', 'proposed')
      .in('kind', ['note', 'day_plan'])
      .lt('created_at', dayStart);
    const { data, error } = await db
      .from('coach_runs')
      .insert({ mode, source: 'gemini' })
      .select('id, mode, finished_at, progress')
      .single();
    if (error) throw error;
    run = data;
  }
  const runId = run.id as string;
  const runMode = run.mode as 'dry_run' | 'live';
  const progress = (run.progress ?? {}) as Record<string, HeadProgress>;
  const people = await coachedPeople(db, coach.id);
  const library = await coachLibrary(db, coach.id);
  const ctx: Ctx = { db, coachId: coach.id, people: new Map() };
  const save = async () => await db.from('coach_runs').update({ progress }).eq('id', runId);

  for (const p of people) {
    const entry: HeadProgress = (progress[p.id] ??= {
      name: p.full_name ?? 'Someone',
      attempts: 0,
      done: false,
    });
    if (entry.done || entry.attempts >= MAX_ATTEMPTS) continue;
    // One person can take up to ~90 s; stay inside the function's 150 s limit.
    if (Date.now() - started > 30_000) return { more: true };
    entry.attempts++;
    await save();
    try {
      await reviewPerson(ctx, runId, runMode, p, library, entry, save);
    } catch (err) {
      entry.error = err instanceof Error ? err.message.slice(0, 200) : 'Unknown error';
      console.error('head coach person failed', entry.error);
      await save();
    }
  }

  const list = Object.values(progress);
  if (list.some((e) => !e.done && e.attempts < MAX_ATTEMPTS)) return { more: true };
  const failed = list.filter((e) => !e.done).length;
  await finishRun(
    db,
    runId,
    headReport(runMode, list),
    list.length - failed,
    list.reduce((n, e) => n + (e.photos ?? 0), 0),
    failed ? `${failed} not reviewed` : null,
  );
  return { finished: true, people: list.length, failed };
}

/** Save the report and tell the admins and the trainers with suggestions waiting. */
async function finishRun(
  db: Db,
  runId: string,
  report: string,
  people: number,
  photos: number,
  error: string | null,
) {
  const { count } = await db
    .from('coach_actions')
    .select('id', { count: 'exact', head: true })
    .eq('run_id', runId);
  await db
    .from('coach_runs')
    .update({
      finished_at: new Date().toISOString(),
      report,
      actions: count ?? 0,
      people,
      photos,
      error,
    })
    .eq('id', runId);
  await push(
    db,
    await adminIds(db),
    'Head coach report is ready',
    report.split('\n').find((l) => l.trim()) ?? 'Open the AI Coach tab.',
    '/admin',
    'coach-report',
  );
  // Each trainer hears how many suggestions wait for them (assisted clients).
  const { data: waiting } = await db
    .from('coach_actions')
    .select('client_id')
    .eq('run_id', runId)
    .eq('status', 'proposed');
  const clientIds = [...new Set((waiting ?? []).map((w) => w.client_id as string))];
  if (!clientIds.length) return;
  const { data: links } = await db
    .from('trainer_clients')
    .select('client_id, trainer_id')
    .in('client_id', clientIds)
    .eq('ai_assist', true);
  const perTrainer = new Map<string, number>();
  for (const w of waiting ?? []) {
    const t = links?.find((l) => l.client_id === w.client_id)?.trainer_id;
    if (t) perTrainer.set(t, (perTrainer.get(t) ?? 0) + 1);
  }
  for (const [trainerId, n] of perTrainer) {
    await push(
      db,
      [trainerId],
      `Your AI assistant has ${n} suggestion${n === 1 ? '' : 's'}`,
      'Open AI assistant to approve or skip them.',
      '/trainer/assistant',
      'coach-suggestions',
    );
  }
}

// ---------------------------------------------------------------------------
// Day coach: notes and questions
// ---------------------------------------------------------------------------
async function writeNote(db: Db, p: CoachPerson, kind: 'morning' | 'evening') {
  const today = localDate(p.timezone || IST);
  const [summary, playbook, background] = await Promise.all([
    personSummary(db, p, today),
    playbookFor(db, p.id),
    clientBackground(db, p, today),
  ]);
  const { data, model } = await generateJsonVia({
    chain: COACH_CHAIN,
    system: NOTE_SYSTEM,
    parts: [
      {
        text: `Note type: ${kind}.\nRight now for this person: ${localNow(p.timezone || IST)}.\nCoach playbook (shared):\n${playbook.shared}\nCoach playbook (this person):\n${playbook.person}\nClient background (last 30–90 days): ${JSON.stringify(background)}\nPerson today: ${JSON.stringify(chatSummary(summary))}`,
      },
    ],
    schema: NOTE_SCHEMA,
    feature: 'coach-note',
    maxTokens: 500,
    accept: (j) => {
      const t = String((j as { note?: unknown } | null)?.note ?? '').trim();
      return t.length >= 20 ? t.slice(0, 1500) : null;
    },
  });
  await db
    .from('coach_notes')
    .upsert(
      { client_id: p.id, note_date: today, kind, body: data, source: 'ai', status: 'shared' },
      { onConflict: 'client_id,note_date,kind' },
    );
  const kn = p.language === 'kn';
  await push(
    db,
    [p.id],
    kind === 'morning'
      ? kn
        ? 'ಶುಭೋದಯ! ಇಂದಿನ ಯೋಜನೆ 🌞'
        : 'Good morning! Your plan for today 🌞'
      : kn
        ? 'ಇಂದಿನ ದಿನ ಹೇಗಿತ್ತು 🌙'
        : 'How today went 🌙',
    data,
    '/today',
    `coach-${kind}`,
  );
  return { note: data, model };
}

async function tick(db: Db) {
  const coach = await coachAccount(db);
  if (!coach) return { skipped: 'no coach' };
  const mode = await coachMode(db);
  if (mode === 'off') return { skipped: 'off' };
  let written = 0;
  const people = await coachedPeople(db, coach.id);
  for (const p of people) {
    if (written >= 25) break; // the rest next run (every 30 minutes)
    const tz = p.timezone || IST;
    const min = localMinutes(tz);
    const today = localDate(tz);
    const kind = min >= 510 && min < 720 ? 'morning' : min >= 1230 && min < 1380 ? 'evening' : null;
    if (!kind) continue;
    const { data: notes } = await db
      .from('coach_notes')
      .select('kind')
      .eq('client_id', p.id)
      .eq('note_date', today);
    const have = new Set((notes ?? []).map((n) => n.kind));
    // The head coach's note counts as the morning note.
    if (have.has(kind) || (kind === 'morning' && have.has('head'))) continue;
    try {
      await writeNote(db, p, kind);
      written++;
    } catch (err) {
      console.error('coach note failed', err instanceof Error ? err.message : String(err));
    }
  }

  // 9 AM IST: tell the admins if the head coach hasn't run today.
  const istMin = localMinutes(IST);
  const istDay = localDate(IST);
  if (istMin >= 540 && istMin < 600 && people.length) {
    const { count } = await db
      .from('coach_runs')
      .select('id', { count: 'exact', head: true })
      .gte('started_at', `${istDay}T00:00:00+05:30`)
      .not('finished_at', 'is', null);
    if (!count) {
      const admins = await adminIds(db);
      for (const id of admins) {
        const { error } = await db
          .from('notification_log')
          .insert({ user_id: id, kind: 'coach_missed', ref_date: istDay });
        if (!error) {
          await push(
            db,
            [id],
            'Head coach did not run today',
            'The app is using the normal plans today. Check the AI Coach tab.',
            '/admin',
            'coach-missed',
          );
        }
      }
    }
  }
  return { written };
}

/** The last messages with the coach (2 weeks), so follow-ups and past chats make sense. */
async function recentChat(db: Db, clientId: string) {
  const { data } = await db
    .from('coach_queries')
    .select('question, answer, follow_up, follow_up_by, created_at')
    .eq('client_id', clientId)
    .gte('created_at', new Date(Date.now() - 14 * 86_400_000).toISOString())
    .order('created_at', { ascending: false })
    .limit(30);
  return (data ?? [])
    .reverse()
    .map((q) => {
      const answer = String(q.answer ?? '')
        .replace(escalatedLine('en'), '')
        .replace(escalatedLine('kn'), '')
        .trim();
      return [
        `[${String(q.created_at).slice(0, 10)}] Person: ${q.question}`,
        answer ? `Coach: ${answer}` : '',
        q.follow_up ? `${q.follow_up_by === 'admin' ? 'Admin' : 'Head coach'}: ${q.follow_up}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
}

/** The AI's answer to one chat message, with this person's full picture. Saves nothing. */
async function askModel(db: Db, p: CoachPerson, question: string, lang: 'kn' | 'en') {
  const today = localDate(p.timezone || IST);
  const [summary, playbook, history, background] = await Promise.all([
    personSummary(db, p, today),
    playbookFor(db, p.id),
    recentChat(db, p.id),
    clientBackground(db, p, today),
  ]);
  const text = [
    `Right now for this person: ${localNow(p.timezone || IST)}.`,
    `Coach playbook (shared):\n${playbook.shared}`,
    `Coach playbook (this person):\n${playbook.person || '(empty)'}`,
    `Client background (last 30–90 days): ${JSON.stringify(background)}`,
    `Person and this week's numbers: ${JSON.stringify(chatSummary(summary))}`,
    history
      ? `Conversation so far (oldest first) – the new message may continue it:\n${history}`
      : 'Conversation so far: (this is the first message)',
    `Reply language: ${lang === 'kn' ? 'Kannada (Kannada script)' : 'English'} – the language of the new message.`,
    `New message from ${summary.name}: "${question}"`,
  ].join('\n\n');
  const r = await generateJsonVia({
    chain: COACH_CHAIN,
    system: ASK_SYSTEM,
    parts: [{ text }],
    schema: ASK_SCHEMA,
    feature: 'coach-ask',
    // Chat must feel quick: give up on a slow model sooner.
    timeoutMs: 15_000,
    budgetMs: 30_000,
    accept: (j) => {
      const o = j as {
        reply?: unknown;
        escalate?: unknown;
        red_flag?: unknown;
        reason?: unknown;
        remember?: unknown;
      } | null;
      const reply = String(o?.reply ?? '').trim();
      return reply.length >= 2
        ? {
            reply: reply.slice(0, 1500),
            escalate: o?.escalate === true,
            red: o?.red_flag === true,
            reason: String(o?.reason ?? '').slice(0, 300),
            remember:
              String(o?.remember ?? '')
                .trim()
                .slice(0, 200) || null,
          }
        : null;
    },
  });
  return { ...r, context_chars: text.length };
}

async function ask(db: Db, clientId: string, question: string) {
  const coach = await coachAccount(db);
  const p = coach ? await loadCoachedPerson(db, coach.id, clientId) : null;
  if (!p) {
    throw new HttpError(403, 'Ask the coach is for people on the AI coach.', 'forbidden');
  }
  if (!p.coach_consent_at) {
    throw new HttpError(403, 'Please accept the AI coach terms first.', 'no_consent');
  }
  const { count } = await db
    .from('coach_queries')
    .select('id', { count: 'exact', head: true })
    .eq('client_id', clientId)
    .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 20) {
    throw new HttpError(
      429,
      "You've asked 20 questions today. Please try again tomorrow.",
      'rate_limited',
    );
  }
  // Questions are usually in the person's app language; a Kannada message gets Kannada.
  const lang = /[ಀ-೿]/.test(question) ? 'kn' : 'en';

  let reply: string;
  let status = 'answered';
  let red = false;
  let reason: string | null = null;
  let model: string | null = null;
  let remembered: string | null = null;
  if (isRedFlag(question)) {
    reply = redFlagReply(lang);
    red = true;
    status = 'escalated';
    reason = 'Red-flag words in the message';
  } else {
    const r = await askModel(db, p, question, lang);
    model = r.model;
    remembered = r.data.remember;
    // The emergency reply only when this message itself is about a symptom (models sometimes
    // flag a normal question because an earlier message mentioned one).
    red = r.data.red && mentionsSymptom(question);
    reply = red ? redFlagReply(lang) : r.data.reply;
    // Pass a topic up once: if the head coach already has an open question from the last
    // 12 hours, don't repeat "I've passed this on" under every answer.
    const { count: open } = await db
      .from('coach_queries')
      .select('id', { count: 'exact', head: true })
      .eq('client_id', clientId)
      .eq('status', 'escalated')
      .gte('created_at', new Date(Date.now() - 12 * 3_600_000).toISOString());
    if (red || (r.data.escalate && !open)) {
      status = 'escalated';
      reason = r.data.reason || null;
      if (!red) reply = `${reply}\n\n${escalatedLine(lang, p.supervisor?.name.split(' ')[0])}`;
    }
  }

  const { data: row, error } = await db
    .from('coach_queries')
    .insert({
      client_id: clientId,
      question,
      answer: reply,
      model,
      remembered,
      red_flag: red,
      status,
      escalate_reason: reason,
    })
    .select('*')
    .single();
  if (error) throw error;
  if (status === 'escalated') {
    // Assisted: the trainer answers (admins also hear about red flags). AI-only: the admins.
    const to = p.supervisor
      ? [p.supervisor.id, ...(red ? await adminIds(db) : [])]
      : await adminIds(db);
    await push(
      db,
      to,
      red
        ? `⚠️ Red flag from ${p.full_name ?? 'a client'}`
        : `Question for ${p.supervisor ? 'you' : 'the head coach'} – ${p.full_name ?? ''}`,
      question,
      p.supervisor ? '/trainer/assistant' : '/admin',
      'coach-question',
    );
  }
  return row;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
const DEFAULT_PLAYBOOK = `Shared coaching rules (edited by the head coach and the admin):
- Be warm, short and practical. Indian home food first. Praise small wins.
- Older adults: walking, chair exercises and gentle yoga first; never push through pain.
- Protein: add dal, curd, paneer, sprouts, chana, soya (eggs/chicken/fish only if the diet allows).
- Tea/coffee with sugar and biscuits add up – suggest less sugar, not none.
- Never comment on medicines, tests or supplements; the doctor decides those.`;

async function setup(db: Db) {
  let coach = await coachAccount(db);
  if (!coach) {
    const { data: created, error } = await db.auth.admin.createUser({
      email: COACH_EMAIL,
      email_confirm: true,
      app_metadata: { role: 'trainer' },
      user_metadata: { full_name: 'FitCoach AI Coach' },
    });
    let id = created?.user?.id;
    if (error) {
      // Already exists from an earlier attempt.
      const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
      id = list?.users.find((u) => u.email === COACH_EMAIL)?.id;
      if (!id) throw error;
    }
    // Nobody logs in as the coach: the account only owns plans and answers.
    await db.auth.admin.updateUserById(id!, { ban_duration: '876000h' });
    const { error: pErr } = await db
      .from('profiles')
      .update({ role: 'trainer', is_ai_coach: true, full_name: 'FitCoach AI Coach' })
      .eq('id', id!);
    if (pErr) throw pErr;
    coach = { id: id!, full_name: 'FitCoach AI Coach' };
  }
  const { data: seeded, error: sErr } = await db.rpc('seed_coach_plans', { coach: coach.id });
  if (sErr) throw sErr;
  const { data: shared } = await db
    .from('coach_playbook')
    .select('id')
    .is('client_id', null)
    .maybeSingle();
  if (!shared) {
    await db
      .from('coach_playbook')
      .insert({ client_id: null, body: DEFAULT_PLAYBOOK, updated_by: 'admin' });
  }
  return { coach_id: coach.id, plans_created: seeded };
}

const AdminBody = z.discriminatedUnion('action', [
  z.object({ action: z.literal('setup') }),
  z.object({ action: z.literal('set_mode'), mode: z.enum(['off', 'dry_run', 'live']) }),
  z.object({ action: z.literal('approve'), action_id: uuid }),
  z.object({ action: z.literal('approve_many'), action_ids: z.array(uuid).min(1).max(200) }),
  z.object({ action: z.literal('reject'), action_id: uuid }),
  z.object({ action: z.literal('undo'), action_id: uuid }),
  z.object({
    action: z.literal('answer'),
    query_id: uuid,
    text: z.string().trim().min(1).max(2000),
  }),
  z.object({
    action: z.literal('save_playbook'),
    client_id: uuid.nullable(),
    body: z.string().max(20000),
  }),
  z.object({
    action: z.literal('note_now'),
    client_id: uuid,
    kind: z.enum(['morning', 'evening']),
  }),
  z.object({ action: z.literal('set_assist'), client_id: uuid, on: z.boolean() }),
  z.object({ action: z.literal('set_auto_apply'), on: z.boolean() }),
]);

/** What a trainer may do (for their own clients only – checked in the handler). */
const TRAINER_ACTIONS = new Set([
  'approve',
  'approve_many',
  'reject',
  'undo',
  'answer',
  'save_playbook',
  'set_assist',
  'set_auto_apply',
]);

type Actor = { role: 'admin' | 'trainer'; id: string | null };

/** Apply one proposed change (safety rules are checked again at this moment). */
async function approveOne(
  ctx: Ctx,
  id: string,
): Promise<{ status: 'applied' } | { status: 'refused' | 'bad_state'; reason: string }> {
  const { db } = ctx;
  const { data: a } = await db.from('coach_actions').select('*').eq('id', id).maybeSingle();
  if (!a || a.status !== 'proposed') return { status: 'bad_state', reason: 'Already decided' };
  const input = Action.parse(a.after);
  try {
    const r = await runAction(ctx, input, true);
    await db
      .from('coach_actions')
      .update({
        status: 'applied',
        kind: r.kind,
        before: r.before ?? null,
        after: { ...input, ...('extra' in r ? r.extra : {}) },
        decided_at: new Date().toISOString(),
      })
      .eq('id', a.id);
    return { status: 'applied' };
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    await db
      .from('coach_actions')
      .update({ status: 'refused', refused_reason: err.message })
      .eq('id', a.id);
    return { status: 'refused', reason: err.message };
  }
}

async function adminAction(
  db: Db,
  body: z.infer<typeof AdminBody>,
  actor: Actor = { role: 'admin', id: null },
) {
  if (body.action === 'setup') return await setup(db);
  if (body.action === 'set_mode') {
    await db
      .from('app_settings')
      .upsert({ key: 'coach_mode', value: body.mode, updated_at: new Date().toISOString() });
    return { mode: body.mode };
  }
  const coach = await coachAccount(db);
  if (!coach) throw new HttpError(400, 'Set up the AI coach first', 'no_coach');
  const ctx: Ctx = { db, coachId: coach.id, people: new Map() };

  switch (body.action) {
    case 'approve': {
      const r = await approveOne(ctx, body.action_id);
      if (r.status !== 'applied') throw new HttpError(400, r.reason, r.status);
      return r;
    }
    case 'approve_many': {
      // One request for "Approve all": each change is still checked on its own.
      // Several at a time (each one is a few small queries).
      const results: ({ id: string } & Awaited<ReturnType<typeof approveOne>>)[] = [];
      for (let i = 0; i < body.action_ids.length; i += 6) {
        const batch = body.action_ids.slice(i, i + 6);
        results.push(
          ...(await Promise.all(batch.map(async (id) => ({ id, ...(await approveOne(ctx, id)) })))),
        );
      }
      const failed = results.filter((r) => r.status !== 'applied');
      return { applied: results.length - failed.length, failed };
    }
    case 'reject':
      await db
        .from('coach_actions')
        .update({ status: 'rejected', decided_at: new Date().toISOString() })
        .eq('id', body.action_id)
        .eq('status', 'proposed');
      return { status: 'rejected' };
    case 'undo':
      return await undo(ctx, body.action_id);
    case 'answer': {
      const { data: q } = await db
        .from('coach_queries')
        .select('id, client_id')
        .eq('id', body.query_id)
        .maybeSingle();
      if (!q) throw new HttpError(404, 'Question not found', 'not_found');
      const p = await loadPerson(db, q.client_id);
      await db
        .from('coach_queries')
        .update({
          follow_up: body.text,
          follow_up_by: actor.role,
          followed_up_at: new Date().toISOString(),
          status: 'resolved',
        })
        .eq('id', q.id);
      await push(
        db,
        [q.client_id],
        p?.language === 'kn' ? 'ನಿಮ್ಮ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರ 💬' : 'Your coach answered 💬',
        body.text,
        '/coach',
        'coach-answer',
      );
      return { status: 'resolved' };
    }
    case 'save_playbook': {
      const q = db.from('coach_playbook').select('id');
      const { data: prev } = await (
        body.client_id ? q.eq('client_id', body.client_id) : q.is('client_id', null)
      ).maybeSingle();
      if (prev) {
        await db
          .from('coach_playbook')
          .update({ body: body.body, updated_by: actor.role, updated_at: new Date().toISOString() })
          .eq('id', prev.id);
      } else {
        await db
          .from('coach_playbook')
          .insert({ client_id: body.client_id, body: body.body, updated_by: actor.role });
      }
      return { saved: true };
    }
    case 'note_now': {
      const p = await personOf(ctx, body.client_id);
      return await writeNote(db, p, body.kind);
    }
    case 'set_assist': {
      // On/off for a client with a human trainer (not for people on the AI coach account).
      const { data, error } = await db
        .from('trainer_clients')
        .update({ ai_assist: body.on })
        .eq('client_id', body.client_id)
        .neq('trainer_id', coach.id)
        .select('client_id');
      if (error) throw error;
      if (!data?.length) throw new HttpError(400, 'This person has no human trainer', 'bad_state');
      return { ai_assist: body.on };
    }
    case 'set_auto_apply': {
      if (actor.role !== 'trainer' || !actor.id) {
        throw new HttpError(400, 'This is a trainer setting', 'bad_state');
      }
      await db.from('profiles').update({ ai_auto_apply: body.on }).eq('id', actor.id);
      return { ai_auto_apply: body.on };
    }
  }
}

/** Every client this request touches belongs to the trainer. */
async function trainerOwns(db: Db, trainerId: string, body: z.infer<typeof AdminBody>) {
  const ids: string[] = [];
  if ('action_ids' in body || 'action_id' in body) {
    const list = 'action_ids' in body ? body.action_ids : [body.action_id];
    const { data } = await db.from('coach_actions').select('client_id').in('id', list);
    if ((data ?? []).length !== list.length) return false;
    ids.push(...(data ?? []).map((r) => r.client_id as string | null).filter((x) => x !== null));
    if (ids.length !== list.length) return false;
  } else if ('query_id' in body) {
    const { data } = await db
      .from('coach_queries')
      .select('client_id')
      .eq('id', body.query_id)
      .maybeSingle();
    if (!data) return false;
    ids.push(data.client_id);
  } else if ('client_id' in body) {
    if (!body.client_id) return false; // the shared playbook is admin-only
    ids.push(body.client_id);
  }
  const unique = [...new Set(ids)];
  if (!unique.length) return body.action === 'set_auto_apply';
  const { data: links } = await db
    .from('trainer_clients')
    .select('client_id')
    .eq('trainer_id', trainerId)
    .in('client_id', unique);
  return (links ?? []).length === unique.length;
}

// ---------------------------------------------------------------------------
serveJson(async (req) => {
  const db = adminClient();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // Head coach
  const coachKey = req.headers.get('x-coach-key');
  if (coachKey !== null) {
    if (!sameSecret(coachKey, Deno.env.get('COACH_API_KEY') ?? '')) {
      throw new HttpError(401, 'Not allowed', 'unauthorized');
    }
    if (body.action === 'setup') return await setup(db);
    const coach = await coachAccount(db);
    if (!coach) throw new HttpError(400, 'Set up the AI coach first', 'no_coach');
    const mode = await coachMode(db);
    switch (body.action) {
      case 'note_now': {
        const p = await loadPerson(db, String(body.client_id ?? ''));
        if (!p || !(await isCoached(db, coach.id, p.id)))
          throw new HttpError(404, 'Not on the coach', 'not_found');
        return await writeNote(db, p, body.kind === 'evening' ? 'evening' : 'morning');
      }
      case 'digest':
        return await digest(db, coach.id);
      case 'start_run': {
        if (mode === 'off') throw new HttpError(400, 'The AI coach is switched off', 'off');
        const { data, error } = await db
          .from('coach_runs')
          .insert({ mode, source: body.source === 'claude_api' ? 'claude_api' : 'claude' })
          .select('id, mode')
          .single();
        if (error) throw error;
        return { run_id: data.id, mode: data.mode };
      }
      case 'apply': {
        const runId = String(body.run_id ?? '');
        const { data: run } = await db
          .from('coach_runs')
          .select('id, mode, finished_at')
          .eq('id', runId)
          .maybeSingle();
        if (!run || run.finished_at) throw new HttpError(400, 'Unknown or finished run', 'bad_run');
        const list = z
          .array(z.unknown())
          .max(400)
          .parse(body.actions ?? []);
        const ctx: Ctx = { db, coachId: coach.id, people: new Map() };
        const results = [];
        for (const raw of list) {
          const parsed = Action.safeParse(raw);
          if (!parsed.success) {
            results.push({ status: 'invalid', error: parsed.error.issues[0]?.message });
            continue;
          }
          results.push(
            await recordAction(ctx, run.id, parsed.data, run.mode as 'dry_run' | 'live'),
          );
        }
        return { results };
      }
      case 'head_tick':
        return await headTick(db, true);
      case 'portion_preview': {
        // Try "How much should I eat?" for someone on the coach, with a meal photo of theirs from
        // the last few days or typed text. Nothing is saved, sent or counted.
        const p = await loadCoachedPerson(db, coach.id, String(body.client_id ?? ''));
        if (!p) throw new HttpError(404, 'Not on the coach', 'not_found');
        const input = z
          .object({
            meal_id: uuid.optional(),
            text: z.string().trim().max(1000).optional(),
            meal_type: z.enum(['breakfast', 'lunch', 'snack', 'dinner']),
          })
          .parse(body);
        const parts: Part[] = [];
        let photo_url: string | null = null;
        if (input.meal_id) {
          const { data: meal } = await db
            .from('meal_logs')
            .select('photo_path')
            .eq('id', input.meal_id)
            .eq('client_id', p.id)
            .maybeSingle();
          if (!meal?.photo_path) throw new HttpError(404, 'No photo for this meal', 'not_found');
          const { data: file, error } = await db.storage
            .from('meal-photos')
            .download(meal.photo_path);
          if (error || !file) throw new HttpError(404, 'Photo not found', 'not_found');
          const signed = await db.storage.from('meal-photos').createSignedUrl(meal.photo_path, 300);
          photo_url = signed.data?.signedUrl ?? null;
          parts.push({
            inline_data: { mime_type: 'image/jpeg', data: toBase64(await file.arrayBuffer()) },
          });
        }
        let prompt = `Diet preference: ${p.diet_preference ?? 'not given'}. Meal type: ${input.meal_type}.`;
        if (input.text) prompt += `\nThe client describes the meal as: "${input.text}"`;
        parts.push({ text: `${prompt}\n${ADVICE_PROMPT}` });
        const t0 = Date.now();
        const plate = AiResult.parse(
          await generateJson({
            system: MEAL_SYSTEM,
            parts,
            schema: ADVICE_SCHEMA,
            feature: 'meal-portion',
            preferLite: true,
            temperature: 0,
            thinking: 'low',
            timeoutMs: 10_000,
            budgetMs: 24_000,
          }),
        );
        return {
          ms: Date.now() - t0,
          photo_url,
          plate: plate.items,
          advice: plate.items.length
            ? await portionAdvice(
                db,
                p.id,
                localDate(p.timezone || IST),
                { ...p, health_conditions: p.health_conditions ?? [] },
                plate.items as PlateItem[],
                input.meal_type,
              )
            : null,
        };
      }
      case 'ask_preview': {
        // Try the AI trainer's answer for someone on the coach: nothing is saved or sent.
        const p = await loadCoachedPerson(db, coach.id, String(body.client_id ?? ''));
        if (!p) throw new HttpError(404, 'Not on the coach', 'not_found');
        const q = z.string().trim().min(1).max(1000).parse(body.question);
        const t0 = Date.now();
        const r = await askModel(db, p, q, /[ಀ-೿]/.test(q) ? 'kn' : 'en');
        return { ...r, ms: Date.now() - t0 };
      }
      case 'finish_run':
        await finishRun(
          db,
          String(body.run_id ?? ''),
          String(body.report ?? '').slice(0, 20000),
          Number(body.people ?? 0) || 0,
          Number(body.photos ?? 0) || 0,
          body.error ? String(body.error).slice(0, 2000) : null,
        );
        return { finished: true };
      default:
        throw new HttpError(400, 'Unknown action', 'invalid_input');
    }
  }

  // Scheduler
  const cronSecret = req.headers.get('x-cron-secret');
  if (cronSecret !== null) {
    if (!sameSecret(cronSecret, Deno.env.get('CRON_SECRET') ?? '')) {
      throw new HttpError(401, 'Not allowed', 'unauthorized');
    }
    return body.action === 'head_tick' ? await headTick(db, false) : await tick(db);
  }

  // People in the app
  const caller = await requireCaller(req, db);
  if (body.action === 'ask') {
    const q = z.string().trim().min(1).max(1000).safeParse(body.question);
    if (!q.success)
      throw new HttpError(400, 'Please type a question (up to 1,000 characters).', 'invalid_input');
    return await ask(db, caller.id, q.data);
  }
  const parsed = AdminBody.safeParse(body);
  if (caller.role === 'trainer' && parsed.success && TRAINER_ACTIONS.has(parsed.data.action)) {
    // A trainer approves and answers for their own (assisted) clients only.
    if (!(await trainerOwns(db, caller.id, parsed.data))) {
      throw new HttpError(403, 'This is not your client', 'forbidden');
    }
    return await adminAction(db, parsed.data, { role: 'trainer', id: caller.id });
  }
  if (caller.role !== 'admin') throw new HttpError(403, 'Admins only', 'forbidden');
  if (!parsed.success)
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid input', 'invalid_input');
  return await adminAction(db, parsed.data, { role: 'admin', id: caller.id });
});
