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
import { z } from 'npm:zod@3';
import { adminClient, requireCaller } from '../_shared/auth.ts';
import {
  coachAccount,
  coachMode,
  isCoached,
  loadCoachedPerson,
  loadPerson,
  localDate,
} from '../_shared/coach.ts';
import { generateJson, type Part } from '../_shared/gemini.ts';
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
import { IST } from './common.ts';
import { Action, Ctx, recordAction, uuid } from './actions.ts';
import { digest, finishRun, headTick, toBase64 } from './head.ts';
import { ask, askModel, tick, writeNote } from './day.ts';
import { AdminBody, TRAINER_ACTIONS, adminAction, setup, trainerOwns } from './admin.ts';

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
