// Admin and trainer actions: set-up, approvals, answers, playbook, settings.
import { z } from 'npm:zod@3';
import { coachAccount, loadPerson } from '../_shared/coach.ts';
import { HttpError } from '../_shared/http.ts';
import { COACH_EMAIL, Db, push } from './common.ts';
import { Action, Ctx, Refused, personOf, runAction, undo, uuid } from './actions.ts';
import { writeNote } from './day.ts';

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
export const DEFAULT_PLAYBOOK = `Shared coaching rules (edited by the head coach and the admin):
- Be warm, short and practical. Indian home food first. Praise small wins.
- Older adults: walking, chair exercises and gentle yoga first; never push through pain.
- Protein: add dal, curd, paneer, sprouts, chana, soya (eggs/chicken/fish only if the diet allows).
- Tea/coffee with sugar and biscuits add up – suggest less sugar, not none.
- Never comment on medicines, tests or supplements; the doctor decides those.`;

export async function setup(db: Db) {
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

export const AdminBody = z.discriminatedUnion('action', [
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
export const TRAINER_ACTIONS = new Set([
  'approve',
  'approve_many',
  'reject',
  'undo',
  'answer',
  'save_playbook',
  'set_assist',
  'set_auto_apply',
]);

export type Actor = { role: 'admin' | 'trainer'; id: string | null };

/** Apply one proposed change (safety rules are checked again at this moment). */
export async function approveOne(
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

export async function adminAction(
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
export async function trainerOwns(db: Db, trainerId: string, body: z.infer<typeof AdminBody>) {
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
