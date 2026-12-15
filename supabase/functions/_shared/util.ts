// Small helpers shared by several Edge Functions (one copy instead of one per function).

/** Constant-time comparison for shared secrets (cron, coach and test keys). Empty never matches. */
export function sameSecret(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
}

/** A YYYY-MM-DD date moved by n days. */
export function addDays(day: string, n: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** ISO weekday of a YYYY-MM-DD date: Monday = 1 … Sunday = 7. */
export function isoWeekday(day: string) {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** One logged set in words: "40 kg × 8", "12 reps + 30 s hold", "45 s hold", "20 min". */
export function setText(l: {
  reps: number | null;
  weight_kg: number | string | null;
  duration_min: number | string | null;
  hold_seconds?: number | null;
  machine_kcal?: number | null;
}): string {
  const kg = Number(l.weight_kg ?? 0);
  const min = Number(l.duration_min ?? 0);
  if (min) return `${min} min${l.machine_kcal ? ` (${l.machine_kcal} kcal on machine)` : ''}`;
  const hold = l.hold_seconds ? `${l.hold_seconds} s hold` : null;
  if (l.reps == null && hold) return kg ? `${kg} kg · ${hold}` : hold;
  const reps = kg ? `${kg} kg × ${l.reps ?? '?'}` : `${l.reps ?? '?'} reps`;
  return hold ? `${reps} + ${hold}` : reps;
}
