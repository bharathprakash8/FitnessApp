import type { Tables } from '../../lib/database.types';

export type Exercise = Tables<'exercises'>;
export type LogType = 'weights' | 'bodyweight' | 'timed';
export type WorkoutPlan = Tables<'workout_plans'>;
export type PlanAssignment = Tables<'plan_assignments'>;
export type WorkoutLog = Tables<'workout_logs'>;

export type PlanExerciseFull = Tables<'plan_exercises'> & { exercises: Exercise };
export type PlanDayFull = Tables<'plan_days'> & { plan_exercises: PlanExerciseFull[] };
export type PlanFull = WorkoutPlan & { plan_days: PlanDayFull[] };

export type LogWithExercise = WorkoutLog & {
  exercises: Pick<Exercise, 'id' | 'name' | 'log_type' | 'muscle_group'> &
    Partial<Pick<Exercise, 'primary_muscles' | 'secondary_muscles' | 'category'>>;
};

export type WorkoutTemplate = Tables<'workout_templates'>;
export type TemplateExerciseFull = Tables<'workout_template_exercises'> & { exercises: Exercise };
export type WorkoutTemplateFull = WorkoutTemplate & {
  workout_template_exercises: TemplateExerciseFull[];
};
export type WeekPlan = Tables<'week_plans'>;
export type WeekPlanDayFull = Tables<'week_plan_days'> & { workout_templates: WorkoutTemplateFull };
export type WeekPlanFull = WeekPlan & { week_plan_days: WeekPlanDayFull[] };
export type Place = 'gym' | 'home' | 'both';

/** Each workout is split into these parts, shown in this order. */
export const CATEGORIES = ['warm_up', 'workout', 'stretch', 'cardio'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<Category, string> = {
  warm_up: 'Warm-up',
  workout: 'Workout',
  stretch: 'Stretch',
  cardio: 'Cardio',
};

export function categoryOf(ex: { category?: string | null } | null | undefined): Category {
  return (CATEGORIES as readonly string[]).includes(ex?.category ?? '')
    ? (ex!.category as Category)
    : 'workout';
}

/**
 * Items split into Warm-up, Workout, Stretch, Cardio (in that order), keeping each part's own
 * order. Parts with nothing in them are left out.
 */
export function byCategory<T>(items: T[], exerciseOf: (item: T) => { category?: string | null }) {
  return CATEGORIES.map((category) => ({
    category,
    items: items.filter((it) => categoryOf(exerciseOf(it)) === category),
  })).filter((g) => g.items.length > 0);
}

/** Days and their exercises in display order. */
export function sortPlan(plan: PlanFull): PlanFull {
  return {
    ...plan,
    plan_days: [...plan.plan_days]
      .sort((a, b) => a.day_index - b.day_index || a.created_at.localeCompare(b.created_at))
      .map((d) => ({
        ...d,
        plan_exercises: [...d.plan_exercises].sort(
          (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at),
        ),
      })),
  };
}

/** "3 × 8-10 · rest 90 s" */
export function prescription(pe: Pick<PlanExerciseFull, 'sets' | 'reps' | 'rest_seconds'>) {
  const parts = [`${pe.sets} × ${pe.reps || '—'}`];
  if (pe.rest_seconds) parts.push(`rest ${formatRest(pe.rest_seconds)}`);
  return parts.join(' · ');
}

export function formatRest(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

const trim = (n: number) => Number(n.toFixed(2)).toString();

/**
 * What a set records. Any exercise can be logged as reps, a hold (seconds held in position) or
 * reps with a hold on each rep; timed exercises also as minutes. Sets of one exercise can differ.
 */
export type SetKind = 'minutes' | 'reps' | 'hold' | 'reps_hold';

/** The kinds offered for an exercise type, in the order shown. */
export const setKindsFor = (type: string): SetKind[] =>
  type === 'timed' ? ['minutes', 'reps', 'hold', 'reps_hold'] : ['reps', 'hold', 'reps_hold'];

type SetFields = Pick<WorkoutLog, 'reps' | 'weight_kg' | 'duration_min'> & {
  machine_kcal?: number | null;
  hold_seconds?: number | null;
};

/** The kind of a logged set, worked out from what it holds. */
export function setKindOf(log: SetFields, type: string): SetKind {
  if (log.duration_min != null) return 'minutes';
  if (log.hold_seconds != null) return log.reps != null ? 'reps_hold' : 'hold';
  if (log.reps != null) return 'reps';
  return type === 'timed' ? 'minutes' : 'reps';
}

/** "45 s", "2 min", "1 min 30 s" */
export function formatHold(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}

/** "40 kg × 8", "12 reps", "1.5 min", "Hold 30 s", "10 reps · 5 s hold each" */
export function formatSet(log: SetFields, type: string) {
  const kind = setKindOf(log, type);
  const kg = type === 'weights' && log.weight_kg != null ? `${trim(log.weight_kg)} kg` : null;
  if (kind === 'minutes')
    return `${trim(log.duration_min ?? 0)} min${log.machine_kcal != null ? ` (${log.machine_kcal} kcal)` : ''}`;
  if (kind === 'hold') return `${kg ? `${kg} · ` : ''}Hold ${formatHold(log.hold_seconds ?? 0)}`;
  const reps = kg ? `${kg} × ${log.reps ?? 0}` : `${log.reps ?? 0} reps`;
  return kind === 'reps_hold' ? `${reps} · ${formatHold(log.hold_seconds ?? 0)} hold each` : reps;
}

/**
 * Seconds actually held in position: the hold itself, or the hold on each rep × reps.
 * 0 when the set has no hold.
 */
export function heldSeconds(log: Pick<SetFields, 'reps' | 'hold_seconds'>): number {
  if (log.hold_seconds == null) return 0;
  return log.hold_seconds * (log.reps != null && log.reps > 0 ? log.reps : 1);
}

/**
 * Which plan day is next: plan days rotate. If the last logged plan day was today it is
 * still "today's workout"; otherwise it's the day after the last one logged.
 */
export function nextDay(
  days: PlanDayFull[],
  logs: Pick<WorkoutLog, 'plan_day_id' | 'performed_on' | 'created_at'>[],
  today: string,
): { day: PlanDayFull; inProgress: boolean } | null {
  if (days.length === 0) return null;
  const ids = new Set(days.map((d) => d.id));
  const last = logs
    .filter((l) => l.plan_day_id && ids.has(l.plan_day_id))
    .sort(
      (a, b) =>
        b.performed_on.localeCompare(a.performed_on) || b.created_at.localeCompare(a.created_at),
    )[0];
  if (!last) return { day: days[0]!, inProgress: false };
  const idx = days.findIndex((d) => d.id === last.plan_day_id);
  if (last.performed_on === today) return { day: days[idx]!, inProgress: true };
  return { day: days[(idx + 1) % days.length]!, inProgress: false };
}

// ---------------------------------------------------------------------------
// Weekly plans: plan days with a weekday (1 = Monday … 7 = Sunday). Plans whose days have
// no weekday are the older rotating plans.
// ---------------------------------------------------------------------------

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export const WEEKDAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const WEEKDAY_LONG = [
  '',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/** 'YYYY-MM-DD' plus n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 = Monday … 7 = Sunday. */
export function weekdayOf(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Monday of the week that contains `date`. */
export const weekStart = (date: string) => addDays(date, 1 - weekdayOf(date));

export const isWeeklyPlan = (plan: { plan_days: { weekday: number | null }[] }) =>
  plan.plan_days.some((d) => d.weekday != null);

/** Dates a plan runs (assignment start/end); either may be missing. */
export interface PlanWindow {
  start_date: string;
  end_date: string | null;
}

const inWindow = (date: string, w?: PlanWindow | null) =>
  !w || (date >= w.start_date && (!w.end_date || date <= w.end_date));

type LogRef = Pick<WorkoutLog, 'plan_day_id' | 'performed_on' | 'created_at'>;

/** Plan days done in the week starting `monday` (on any day of that week – catching up counts). */
export function doneInWeek(logs: LogRef[], monday: string): Set<string> {
  const sunday = addDays(monday, 6);
  const done = new Set<string>();
  for (const l of logs) {
    if (l.plan_day_id && l.performed_on >= monday && l.performed_on <= sunday)
      done.add(l.plan_day_id);
  }
  return done;
}

export type DayStatus = 'done' | 'today' | 'missed' | 'upcoming' | 'rest' | 'off';

export interface WeekDay {
  date: string;
  weekday: number;
  days: PlanDayFull[];
  status: DayStatus;
}

/** Mon..Sun of the week with `monday`, each with its workouts and how it went. */
export function weekView(
  plan: PlanFull,
  logs: LogRef[],
  monday: string,
  today: string,
  window?: PlanWindow | null,
): WeekDay[] {
  const done = doneInWeek(logs, monday);
  return WEEKDAYS.map((wd) => {
    const date = addDays(monday, wd - 1);
    const days = plan.plan_days.filter((d) => d.weekday === wd);
    let status: DayStatus;
    if (!days.length) status = 'rest';
    else if (!inWindow(date, window)) status = 'off';
    else if (days.every((d) => done.has(d.id))) status = 'done';
    else if (date === today) status = 'today';
    else status = date < today ? 'missed' : 'upcoming';
    return { date, weekday: wd, days, status };
  });
}

export interface TodayPick {
  /** The AI coach made today a rest day. */
  rest: boolean;
  byCoach: boolean;
  /** No workout planned for today in a weekly plan. */
  restDay: boolean;
  next: { day: PlanDayFull; inProgress: boolean } | null;
  /** Weekly plan: earlier workouts this week that weren't done (can be done today). */
  catchUp: PlanDayFull[];
}

/**
 * The workout for today. Weekly plan: today's weekday workout (the one already started today
 * first), plus missed ones from earlier this week. Rotating plan: the next day in the rotation.
 * The AI coach's pick for today (a day from the plan, or rest) wins over both. Today and the
 * Workouts tab both use this, so they always name the same workout.
 */
export function todaysWorkout(
  days: PlanDayFull[],
  logs: LogRef[],
  today: string,
  coachPlan?: { kind: string; plan_day_id: string | null } | null,
  window?: PlanWindow | null,
): TodayPick {
  const loggedToday = (d: PlanDayFull) =>
    logs.some((l) => l.plan_day_id === d.id && l.performed_on === today);
  let base: TodayPick;

  if (days.some((d) => d.weekday != null)) {
    const monday = weekStart(today);
    const done = doneInWeek(logs, monday);
    const wd = weekdayOf(today);
    const active = inWindow(today, window);
    const started = days.find(loggedToday);
    const todays = active ? days.filter((d) => d.weekday === wd) : [];
    const open = todays.find((d) => !done.has(d.id));
    const catchUp = days.filter(
      (d) =>
        d.weekday != null &&
        d.weekday < wd &&
        !done.has(d.id) &&
        inWindow(addDays(monday, d.weekday - 1), window) &&
        // Same workout as today's: doing today's covers it.
        !todays.some((x) => (x.template_id ?? x.title) === (d.template_id ?? d.title)),
    );
    base = {
      rest: false,
      byCoach: false,
      restDay: todays.length === 0,
      next: started
        ? { day: started, inProgress: true }
        : open
          ? { day: open, inProgress: false }
          : null,
      catchUp,
    };
  } else {
    base = {
      rest: false,
      byCoach: false,
      restDay: false,
      next: nextDay(days, logs, today),
      catchUp: [],
    };
  }

  if (coachPlan?.kind === 'rest') return { ...base, rest: true, byCoach: true };
  const chosen = days.find((d) => d.id === coachPlan?.plan_day_id);
  if (!chosen) return base;
  return {
    ...base,
    byCoach: true,
    restDay: false,
    next: { day: chosen, inProgress: loggedToday(chosen) },
  };
}

/** "Mon · Push day" for weekly plans, the title alone for rotating plans. */
export const dayLabel = (d: Pick<PlanDayFull, 'weekday' | 'title'>, t: (s: string) => string) =>
  d.weekday ? `${t(WEEKDAY_SHORT[d.weekday]!)} · ${d.title}` : d.title;

export interface PersonalBest {
  exerciseId: string;
  name: string;
  type: LogType;
  text: string;
  date: string;
}

/** True when `a` beats `b`, comparing number by number. */
function isHigher(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/** Heaviest weight (weights), most reps (bodyweight), longest time (timed); else longest hold. */
export function personalBests(logs: LogWithExercise[]): PersonalBest[] {
  const best = new Map<string, { log: LogWithExercise; score: number[] }>();
  for (const log of logs) {
    const type = log.exercises.log_type as LogType;
    // Compared in order: the main number first, then the next one breaks a tie (a hold only
    // counts when there is nothing else, e.g. hold sets of a bodyweight exercise).
    const hold = heldSeconds(log);
    const score =
      type === 'weights'
        ? [Number(log.weight_kg ?? 0), log.reps ?? 0, hold]
        : type === 'bodyweight'
          ? [log.reps ?? 0, hold]
          : [Number(log.duration_min ?? 0), log.reps ?? 0, hold];
    if (score.every((v) => v === 0)) continue;
    const current = best.get(log.exercise_id);
    const better = !current || isHigher(score, current.score);
    if (better) best.set(log.exercise_id, { log, score });
  }
  return [...best.values()]
    .map(({ log }) => ({
      exerciseId: log.exercise_id,
      name: log.exercises.name,
      type: log.exercises.log_type as LogType,
      text: formatSet(log, log.exercises.log_type),
      date: log.performed_on,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Logs grouped by date (newest first), then by exercise in the order they were done. */
export function groupByDate(logs: LogWithExercise[]) {
  const byDate = new Map<string, LogWithExercise[]>();
  for (const l of [...logs].sort(
    (a, b) =>
      b.performed_on.localeCompare(a.performed_on) || a.created_at.localeCompare(b.created_at),
  )) {
    const list = byDate.get(l.performed_on) ?? [];
    list.push(l);
    byDate.set(l.performed_on, list);
  }
  return [...byDate.entries()].map(([date, items]) => {
    // Plan and self sets of the same exercise on one day are shown separately.
    const byExercise = new Map<string, LogWithExercise[]>();
    for (const l of items) {
      const key = `${l.exercise_id}:${l.source}`;
      const list = byExercise.get(key) ?? [];
      list.push(l);
      byExercise.set(key, list);
    }
    const groups = byCategory([...byExercise.entries()], ([, sets]) => sets[0]!.exercises);
    return {
      date,
      exercises: groups
        .flatMap((g) => g.items)
        .map(([key, sets]) => ({
          key,
          name: sets[0]!.exercises.name,
          type: sets[0]!.exercises.log_type,
          category: categoryOf(sets[0]!.exercises),
          self: sets[0]!.source === 'self',
          byTrainer: sets.some((x) => x.logged_by != null && x.logged_by !== x.client_id),
          sets: sets.sort((a, b) => a.set_number - b.set_number),
        })),
    };
  });
}

// ---------------------------------------------------------------------------
// Self workouts (saved by the client themselves, logged with source = 'self')
// ---------------------------------------------------------------------------
export type SelfWorkout = Tables<'self_workouts'>;
export type SelfWorkoutExerciseFull = Tables<'self_workout_exercises'> & { exercises: Exercise };
export type SelfWorkoutFull = SelfWorkout & { self_workout_exercises: SelfWorkoutExerciseFull[] };

/** One exercise to do in a workout – a plan exercise or a self workout exercise. */
export type ExerciseSlot = Pick<
  PlanExerciseFull,
  'id' | 'exercise_id' | 'sets' | 'reps' | 'rest_seconds' | 'notes' | 'exercises'
>;

/** Where logged sets belong: a plan day, or the client's own ("self") training. */
export type LogTarget =
  | { source: 'plan'; planDayId: string }
  | { source: 'self'; selfWorkoutId: string | null }
  | { source: 'trainer' }; // logged by the trainer for the client, outside the plan

export function sortSelfWorkout(w: SelfWorkoutFull): SelfWorkoutFull {
  return {
    ...w,
    self_workout_exercises: [...w.self_workout_exercises].sort(
      (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at),
    ),
  };
}
