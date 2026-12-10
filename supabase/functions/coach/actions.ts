// Head coach actions: safety checks, apply / propose, undo.
import { z } from 'npm:zod@3';
import {
  activePlan,
  addDays,
  adminIds,
  calorieFloor,
  currentTarget,
  latestWeight,
  loadCoachedPerson,
  localDate,
  requiredTags,
  type CoachPerson,
} from '../_shared/coach.ts';
import { HttpError } from '../_shared/http.ts';
import { Db, IST, push } from './common.ts';

// ---------------------------------------------------------------------------
// Actions from the head coach (also used for admin approvals)
// ---------------------------------------------------------------------------
export const Item = z.object({
  name: z.string().trim().min(1).max(80),
  portion: z.string().trim().max(80).default(''),
  calories: z.number().min(0).max(5000),
  protein_g: z.number().min(0).max(500).default(0),
  carbs_g: z.number().min(0).max(1000).default(0),
  fat_g: z.number().min(0).max(500).default(0),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});
export const uuid = z.string().uuid();
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const Action = z.discriminatedUnion('kind', [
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
export type ActionInput = z.infer<typeof Action>;

/** Always waits for the admin's OK, even in live mode. */
export const NEEDS_APPROVAL = new Set(['target', 'assign_plan']);

export interface Ctx {
  db: Db;
  coachId: string;
  people: Map<string, CoachPerson>;
}

export class Refused extends Error {}

export async function personOf(ctx: Ctx, clientId: string) {
  const known = ctx.people.get(clientId);
  if (known) return known;
  const p = await loadCoachedPerson(ctx.db, ctx.coachId, clientId);
  if (!p) throw new Refused('This person is not on the AI coach');
  ctx.people.set(clientId, p);
  return p;
}

export const totalsOf = (items: z.infer<typeof Item>[]) => ({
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
export async function runAction(ctx: Ctx, a: ActionInput, apply: boolean) {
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
export async function needsTrainerOk(ctx: Ctx, input: ActionInput) {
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

export async function recordAction(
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
export async function undo(ctx: Ctx, id: string) {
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
