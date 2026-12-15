/**
 * Muscles an exercise works (exercises.primary_muscles / secondary_muscles) and how much of a
 * week's planned work each muscle has had. The keys match public.muscle_keys() in the database.
 */
export const MUSCLE_KEYS = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'traps',
  'upper_back',
  'lats',
  'lower_back',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'obliques',
  'glutes',
  'quads',
  'hamstrings',
  'adductors',
  'abductors',
  'calves',
] as const;

export type MuscleKey = (typeof MUSCLE_KEYS)[number];

export const MUSCLE_LABELS: Record<MuscleKey, string> = {
  chest: 'Chest',
  front_delts: 'Front shoulders',
  side_delts: 'Side shoulders',
  rear_delts: 'Rear shoulders',
  traps: 'Traps',
  upper_back: 'Upper back',
  lats: 'Lats',
  lower_back: 'Lower back',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Thighs (front)',
  hamstrings: 'Hamstrings',
  adductors: 'Inner thighs',
  abductors: 'Outer hips',
  calves: 'Calves',
};

/** Order for pickers and lists: upper body, core, lower body. */
export const MUSCLE_GROUPS: { title: string; keys: MuscleKey[] }[] = [
  {
    title: 'Upper body',
    keys: [
      'chest',
      'front_delts',
      'side_delts',
      'rear_delts',
      'traps',
      'upper_back',
      'lats',
      'lower_back',
      'biceps',
      'triceps',
      'forearms',
    ],
  },
  { title: 'Core', keys: ['abs', 'obliques'] },
  {
    title: 'Lower body',
    keys: ['glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves'],
  },
];

/** A helper muscle counts half a set. */
export const HELPER_SHARE = 0.5;
/** Weekly sets per muscle used as 100% when the person has no weekly plan. */
export const DEFAULT_WEEKLY_SETS = 10;

export interface MuscleTagged {
  primary_muscles?: string[] | null;
  secondary_muscles?: string[] | null;
}

const isKey = (m: string): m is MuscleKey => (MUSCLE_KEYS as readonly string[]).includes(m);

export function emptyLoad(): Record<MuscleKey, number> {
  return Object.fromEntries(MUSCLE_KEYS.map((k) => [k, 0])) as Record<MuscleKey, number>;
}

/** Add `sets` of an exercise to each muscle it works (helpers count half). */
export function addSets(load: Record<MuscleKey, number>, ex: MuscleTagged, sets: number) {
  for (const m of ex.primary_muscles ?? []) if (isKey(m)) load[m] += sets;
  for (const m of ex.secondary_muscles ?? []) if (isKey(m)) load[m] += sets * HELPER_SHARE;
}

/** Sets per muscle for a list of planned exercises. */
export function plannedLoad(items: { sets: number; exercises: MuscleTagged }[]) {
  const load = emptyLoad();
  for (const it of items) addSets(load, it.exercises, it.sets);
  return load;
}

export interface MuscleRow {
  key: MuscleKey;
  /** Sets done (helpers half). */
  done: number;
  /** Sets that make 100%: the week's plan, or the standard target without a plan. */
  target: number | null;
  /** 0..1, capped; null when the plan doesn't work this muscle and nothing was done. */
  pct: number | null;
}

/**
 * How much of the week's work each muscle has had. With a weekly plan, 100% is what the plan
 * asks for; muscles the plan doesn't work have no target. Without a plan, 100% is
 * DEFAULT_WEEKLY_SETS sets.
 */
export function muscleProgress(
  done: Record<MuscleKey, number>,
  planned: Record<MuscleKey, number> | null,
): MuscleRow[] {
  return MUSCLE_KEYS.map((key) => {
    const target = planned ? (planned[key] > 0 ? planned[key] : null) : DEFAULT_WEEKLY_SETS;
    const d = done[key];
    const pct = target ? Math.min(1, d / target) : d > 0 ? 1 : null;
    return { key, done: d, target, pct };
  });
}

/** Overall share of the week's planned muscle work done (0..1), or null without targets. */
export function overallProgress(rows: MuscleRow[]): number | null {
  const withTarget = rows.filter((r) => r.target);
  if (!withTarget.length) return null;
  const target = withTarget.reduce((s, r) => s + r.target!, 0);
  const done = withTarget.reduce((s, r) => s + Math.min(r.done, r.target!), 0);
  return target ? done / target : null;
}

/** Intensity 0..1 per muscle relative to the busiest one (for plan previews). */
export function relativeIntensity(load: Record<MuscleKey, number>): Record<MuscleKey, number> {
  const max = Math.max(0, ...Object.values(load));
  const out = emptyLoad();
  if (max > 0) for (const k of MUSCLE_KEYS) out[k] = load[k] / max;
  return out;
}

/** "Chest, Triceps" from an exercise's main muscles. */
export function muscleNames(
  keys: string[] | null | undefined,
  t: (s: string) => string = (s) => s,
) {
  return (keys ?? [])
    .filter(isKey)
    .map((k) => t(MUSCLE_LABELS[k]))
    .join(', ');
}

/** "1.5" / "12" */
export const formatSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
