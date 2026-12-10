// Day coach: morning/evening notes and "Ask the coach" chat.
import { COACH_CHAIN, generateJsonVia } from '../_shared/ai.ts';
import {
  adminIds,
  ASK_SCHEMA,
  ASK_SYSTEM,
  chatSummary,
  coachAccount,
  coachedPeople,
  coachMode,
  escalatedLine,
  isRedFlag,
  mentionsSymptom,
  loadCoachedPerson,
  localDate,
  localMinutes,
  localNow,
  NOTE_SCHEMA,
  NOTE_SYSTEM,
  personSummary,
  playbookFor,
  redFlagReply,
  type CoachPerson,
} from '../_shared/coach.ts';
import { clientBackground } from '../_shared/background.ts';
import { HttpError } from '../_shared/http.ts';
import { Db, IST, push } from './common.ts';

// ---------------------------------------------------------------------------
// Day coach: notes and questions
// ---------------------------------------------------------------------------
export async function writeNote(db: Db, p: CoachPerson, kind: 'morning' | 'evening') {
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

export async function tick(db: Db) {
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
export async function recentChat(db: Db, clientId: string) {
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
export async function askModel(db: Db, p: CoachPerson, question: string, lang: 'kn' | 'en') {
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

export async function ask(db: Db, clientId: string, question: string) {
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
