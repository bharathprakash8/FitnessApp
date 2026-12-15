// One person's own FitCoach data, read with THEIR token (RLS decides what is visible), for the
// AI connector (`mcp`) and the "Copy for AI" text. Nothing here uses the service role.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { CONDITION_LABELS } from './coach.ts';
import { addDays, todayIn } from './util.ts';

export interface Me {
  id: string;
  full_name: string | null;
  role: string;
  timezone: string;
  date_of_birth: string | null;
  sex: string | null;
  height_cm: number | null;
  goal: string | null;
  goal_other: string | null;
  diet_preference: string | null;
  foods_to_avoid: string | null;
  injuries: string | null;
  health_conditions: string[] | null;
  conditions_note: string | null;
}

const ME_COLS =
  'id, full_name, role, timezone, date_of_birth, sex, height_cm, goal, goal_other, diet_preference, foods_to_avoid, injuries, health_conditions, conditions_note';

export async function loadMe(db: SupabaseClient, id: string): Promise<Me | null> {
  const { data, error } = await db.from('profiles').select(ME_COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Me | null;
}

export const today = (me: Me) => todayIn(me.timezone || 'Asia/Kolkata');

function ageOn(dob: string | null, day: string) {
  if (!dob) return null;
  const [y, m, d] = dob.split('-').map(Number);
  const [ty, tm, td] = day.split('-').map(Number);
  return ty! - y! - (tm! < m! || (tm === m && td! < d!) ? 1 : 0);
}

const r1 = (n: unknown) => Math.round(Number(n ?? 0) * 10) / 10;

export const hhmm = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));

/** UTC instant for a local date + "HH:MM" in a time zone. */
export function zonedToUtc(day: string, time: string, timeZone: string): Date {
  const [y, mo, d] = day.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y!, mo! - 1, d!, h!, mi!);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value]),
  );
  const asLocal = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return new Date(guess - (asLocal - guess));
}

export interface Target {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  water_ml: number | null;
  effective_from: string;
}

/** Targets that applied on each day (latest by effective_from on or before the day). */
async function targetsFor(db: SupabaseClient, id: string) {
  const { data } = await db
    .from('targets')
    .select('calories, protein_g, carbs_g, fat_g, water_ml, effective_from, created_at')
    .eq('client_id', id)
    .order('effective_from', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(30);
  const list = (data ?? []) as Target[];
  return (day: string) => list.find((t) => t.effective_from <= day) ?? null;
}

export async function profileSummary(db: SupabaseClient, me: Me) {
  const day = today(me);
  const target = (await targetsFor(db, me.id))(day);
  const { data: w } = await db
    .from('measurements')
    .select('measured_on, weight_kg')
    .eq('client_id', me.id)
    .not('weight_kg', 'is', null)
    .order('measured_on', { ascending: false })
    .limit(1)
    .maybeSingle();
  return {
    today: day,
    timezone: me.timezone,
    age: ageOn(me.date_of_birth, day),
    sex: me.sex,
    height_cm: me.height_cm,
    latest_weight: w ? `${w.weight_kg} kg on ${w.measured_on}` : null,
    goal: me.goal === 'other' ? me.goal_other || 'other' : me.goal,
    diet_preference: me.diet_preference,
    foods_to_avoid: me.foods_to_avoid || null,
    injuries: me.injuries || null,
    health_notes:
      [
        ...(me.health_conditions ?? []).map((c) => CONDITION_LABELS[c] ?? c),
        me.conditions_note || '',
      ]
        .filter(Boolean)
        .join('; ') || null,
    daily_target: target
      ? {
          calories: target.calories,
          protein_g: target.protein_g,
          carbs_g: target.carbs_g,
          fat_g: target.fat_g,
          water_ml: target.water_ml ?? 2500,
          set_on: target.effective_from,
        }
      : null,
  };
}

interface MealRow {
  id: string;
  eaten_on: string;
  eaten_at: string;
  meal_type: string;
  source: string;
  items: { name?: string; portion?: string; calories?: number; protein_g?: number }[];
  total_calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface FoodDay {
  date: string;
  total: { calories: number; protein_g: number; carbs_g: number; fat_g: number };
  target_calories: number | null;
  target_protein_g: number | null;
  meals: {
    time: string;
    meal: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    items: string[];
  }[];
}

/** Food logged per day between two local dates (inclusive), oldest first. */
export async function foodDays(db: SupabaseClient, me: Me, from: string, to: string) {
  const [{ data, error }, targetOn] = await Promise.all([
    db
      .from('meal_logs')
      .select(
        'id, eaten_on, eaten_at, meal_type, source, items, total_calories, protein_g, carbs_g, fat_g',
      )
      .eq('client_id', me.id)
      .gte('eaten_on', from)
      .lte('eaten_on', to)
      .order('eaten_at'),
    targetsFor(db, me.id),
  ]);
  if (error) throw error;
  const days = new Map<string, FoodDay>();
  for (const m of (data ?? []) as MealRow[]) {
    let d = days.get(m.eaten_on);
    if (!d) {
      const t = targetOn(m.eaten_on);
      d = {
        date: m.eaten_on,
        total: { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
        target_calories: t?.calories ?? null,
        target_protein_g: t?.protein_g ?? null,
        meals: [],
      };
      days.set(m.eaten_on, d);
    }
    d.total.calories += Number(m.total_calories ?? 0);
    d.total.protein_g = r1(d.total.protein_g + Number(m.protein_g ?? 0));
    d.total.carbs_g = r1(d.total.carbs_g + Number(m.carbs_g ?? 0));
    d.total.fat_g = r1(d.total.fat_g + Number(m.fat_g ?? 0));
    d.meals.push({
      time: hhmm(m.eaten_at, me.timezone),
      meal: m.meal_type,
      calories: m.total_calories,
      protein_g: r1(m.protein_g),
      carbs_g: r1(m.carbs_g),
      fat_g: r1(m.fat_g),
      items: (m.items ?? []).map(
        (i) =>
          `${i.name ?? 'item'}${i.portion ? ` (${i.portion})` : ''}: ${Math.round(Number(i.calories ?? 0))} kcal`,
      ),
    });
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

interface LogRow {
  performed_on: string;
  set_number: number | null;
  reps: number | null;
  weight_kg: number | null;
  duration_min: number | null;
  machine_kcal: number | null;
  hold_sec: number | null;
  exercises: { name: string; log_type: string; muscle_group: string | null } | null;
}

/** Workout sets per day, grouped by exercise, oldest first. */
export async function workoutDays(db: SupabaseClient, me: Me, from: string, to: string) {
  const { data, error } = await db
    .from('workout_logs')
    .select(
      'performed_on, set_number, reps, weight_kg, duration_min, machine_kcal, hold_sec, exercises(name, log_type, muscle_group)',
    )
    .eq('client_id', me.id)
    .gte('performed_on', from)
    .lte('performed_on', to)
    .order('performed_on')
    .order('set_number');
  if (error) throw error;
  const days = new Map<string, Map<string, string[]>>();
  for (const l of (data ?? []) as unknown as LogRow[]) {
    const name = l.exercises?.name ?? 'Exercise';
    const byEx = days.get(l.performed_on) ?? new Map<string, string[]>();
    days.set(l.performed_on, byEx);
    const sets = byEx.get(name) ?? [];
    byEx.set(name, sets);
    const kg = Number(l.weight_kg ?? 0);
    const min = Number(l.duration_min ?? 0);
    const hold = l.hold_sec ? `${l.hold_sec} s hold` : '';
    sets.push(
      min
        ? `${min} min${l.machine_kcal ? ` (${l.machine_kcal} kcal on machine)` : ''}`
        : hold && l.reps == null
          ? kg
            ? `${kg} kg · ${hold}`
            : hold
          : (kg ? `${kg} kg × ${l.reps ?? '?'}` : `${l.reps ?? '?'} reps`) +
            (hold ? ` + ${hold}` : ''),
    );
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, byEx]) => ({
      date,
      exercises: [...byEx.entries()].map(([name, sets]) => ({ name, sets })),
    }));
}

type PlanRow = {
  start_date: string;
  end_date: string | null;
  workout_plans: {
    name: string;
    plan_days: {
      day_index: number;
      weekday: number | null;
      title: string;
      plan_exercises: {
        sort_order: number;
        sets: number;
        reps: string;
        exercises: { name: string } | null;
      }[];
    }[];
  } | null;
};

const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The active plan in a few words (days and their exercises). */
export async function currentPlan(db: SupabaseClient, me: Me) {
  const { data } = await db
    .from('plan_assignments')
    .select(
      'start_date, end_date, workout_plans(name, plan_days(day_index, weekday, title, plan_exercises(sort_order, sets, reps, exercises(name))))',
    )
    .eq('client_id', me.id)
    .eq('is_active', true)
    .limit(1)
    .maybeSingle();
  const row = data as unknown as PlanRow | null;
  const plan = row?.workout_plans;
  if (!row || !plan) return null;
  return {
    name: plan.name,
    from: row.start_date,
    until: row.end_date,
    days: [...plan.plan_days]
      .sort((a, b) => (a.weekday ?? a.day_index) - (b.weekday ?? b.day_index))
      .map((d) => ({
        day: d.weekday ? `${WD[d.weekday] ?? ''} – ${d.title}` : d.title,
        exercises: [...d.plan_exercises]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((e) => `${e.exercises?.name ?? 'Exercise'} ${e.sets}×${e.reps}`),
      })),
  };
}

/** Phone/watch activity and water per day, oldest first. */
export async function activityDays(db: SupabaseClient, me: Me, from: string, to: string) {
  const [act, water] = await Promise.all([
    db
      .from('activity_daily')
      .select('activity_date, active_calories, resting_calories, steps, sleep_minutes, source')
      .eq('client_id', me.id)
      .gte('activity_date', from)
      .lte('activity_date', to),
    db
      .from('habits_daily')
      .select('habit_date, water_ml')
      .eq('client_id', me.id)
      .gte('habit_date', from)
      .lte('habit_date', to),
  ]);
  const days = new Map<string, Record<string, unknown>>();
  for (const a of act.data ?? []) {
    days.set(a.activity_date, {
      date: a.activity_date,
      steps: a.steps,
      active_kcal: a.active_calories,
      resting_kcal: a.resting_calories,
      sleep_hours: a.sleep_minutes ? Math.round(a.sleep_minutes / 6) / 10 : null,
      source: a.source,
    });
  }
  for (const w of water.data ?? []) {
    const d: Record<string, unknown> = days.get(w.habit_date) ?? { date: w.habit_date };
    d.water_ml = w.water_ml;
    days.set(w.habit_date, d);
  }
  return [...days.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
}

export async function measurements(db: SupabaseClient, me: Me, from: string) {
  const { data } = await db
    .from('measurements')
    .select('measured_on, weight_kg, waist_cm, notes')
    .eq('client_id', me.id)
    .gte('measured_on', from)
    .order('measured_on');
  return (data ?? []).map((m) => ({
    date: m.measured_on,
    weight_kg: m.weight_kg,
    waist_cm: m.waist_cm,
    notes: m.notes || undefined,
  }));
}

const n = (x: number) => Math.round(x).toLocaleString('en-IN');
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Plain text for "Copy for AI": the person pastes it into ChatGPT, Claude or Gemini.
 * Every day's totals for the whole period; meal-by-meal detail for the last 7 days.
 */
export async function exportText(db: SupabaseClient, me: Me, days: number) {
  const to = today(me);
  const from = addDays(to, -(days - 1));
  const detailFrom = addDays(to, -6);
  const [p, food, workouts, activity, weights, plan] = await Promise.all([
    profileSummary(db, me),
    foodDays(db, me, from, to),
    workoutDays(db, me, from, to),
    activityDays(db, me, from, to),
    measurements(db, me, addDays(to, -180)),
    currentPlan(db, me),
  ]);

  const L: string[] = [];
  L.push(`My data from the FitCoach app, ${from} to ${to} (today, ${me.timezone}).`);
  L.push(
    'Food calories and macros are estimates. Please help me understand my progress and suggest simple, practical changes. Do not give medical advice or recommend supplements – I will check health questions with my trainer or doctor.',
  );
  L.push('', '## About me');
  if (p.age) L.push(`- Age: ${p.age}`);
  if (p.sex) L.push(`- Sex: ${p.sex}`);
  if (p.height_cm) L.push(`- Height: ${p.height_cm} cm`);
  if (p.latest_weight) L.push(`- Latest weight: ${p.latest_weight}`);
  if (p.goal) L.push(`- Goal: ${p.goal.replace(/_/g, ' ')}`);
  if (p.diet_preference) L.push(`- Diet: ${p.diet_preference.replace('_', '-')}`);
  if (p.foods_to_avoid) L.push(`- Foods I avoid: ${p.foods_to_avoid}`);
  if (p.injuries) L.push(`- Injuries: ${p.injuries}`);
  if (p.health_notes) L.push(`- Health notes: ${p.health_notes}`);
  const t = p.daily_target;
  L.push(
    t
      ? `- Daily target (set by my trainer): ${n(t.calories)} kcal, protein ${t.protein_g} g, carbs ${t.carbs_g} g, fat ${t.fat_g} g, water ${t.water_ml} ml`
      : '- Daily target: not set yet',
  );

  L.push('', '## Food per day');
  if (!food.length) L.push('- Nothing logged.');
  for (const d of food) {
    const vs = d.target_calories ? ` (target ${n(d.target_calories)})` : '';
    L.push(
      `- ${d.date}: ${n(d.total.calories)} kcal${vs} · protein ${Math.round(d.total.protein_g)} g · carbs ${Math.round(d.total.carbs_g)} g · fat ${Math.round(d.total.fat_g)} g · ${d.meals.length} meal(s) logged`,
    );
    if (d.date >= detailFrom) {
      for (const m of d.meals) {
        L.push(`  - ${title(m.meal)} ${m.time}: ${m.items.join('; ') || `${m.calories} kcal`}`);
      }
    }
  }
  const logged = new Set(food.map((d) => d.date));
  const missing = days - logged.size;
  if (food.length && missing > 0) L.push(`- Days with no food logged: ${missing}`);
  if (food.some((d) => d.meals.length < 3)) {
    L.push('- Note: on days with only 1–2 meals logged, I probably forgot to log the rest.');
  }

  L.push('', '## Workouts');
  if (plan) {
    L.push(`- Current plan: ${plan.name}`);
    for (const d of plan.days) L.push(`  - ${d.day}: ${d.exercises.join(', ') || 'rest'}`);
  }
  if (!workouts.length) L.push('- No workouts logged.');
  for (const w of workouts) {
    L.push(`- ${w.date}: ${w.exercises.map((e) => `${e.name} ${e.sets.join(', ')}`).join('; ')}`);
  }

  L.push('', '## Activity (from my phone/watch) and water');
  if (!activity.length) L.push('- No data.');
  for (const a of activity) {
    const parts = [
      a.steps != null ? `${n(Number(a.steps))} steps` : null,
      a.active_kcal != null ? `${n(Number(a.active_kcal))} active kcal` : null,
      a.sleep_hours ? `sleep ${a.sleep_hours} h` : null,
      a.water_ml != null ? `water ${a.water_ml} ml` : null,
    ].filter(Boolean);
    L.push(`- ${a.date}: ${parts.join(', ')}`);
  }

  L.push('', '## Weight (last 6 months)');
  if (!weights.length) L.push('- No measurements.');
  for (const m of weights) {
    L.push(
      `- ${m.date}: ${m.weight_kg != null ? `${m.weight_kg} kg` : ''}${m.waist_cm != null ? `, waist ${m.waist_cm} cm` : ''}`,
    );
  }
  return L.join('\n');
}
