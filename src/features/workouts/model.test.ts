import { describe, expect, test } from 'vitest';
import {
  addDays,
  byCategory,
  formatRest,
  formatSet,
  heldSeconds,
  groupByDate,
  nextDay,
  personalBests,
  prescription,
  setKindOf,
  setKindsFor,
  todaysWorkout,
  weekStart,
  weekView,
  weekdayOf,
  type LogWithExercise,
  type PlanDayFull,
  type PlanFull,
} from './model';

const day = (id: string, weekday: number | null, title = id, template_id: string | null = null) =>
  ({ id, weekday, title, template_id, day_index: 0, plan_exercises: [] }) as unknown as PlanDayFull;

const log = (
  plan_day_id: string,
  performed_on: string,
  created_at = `${performed_on}T10:00:00Z`,
) => ({
  plan_day_id,
  performed_on,
  created_at,
});

// 2026-12-07 is a Monday.
const MON = '2026-12-07';
const WED = '2026-12-09';

describe('dates', () => {
  test('weekday and week start', () => {
    expect(weekdayOf(MON)).toBe(1);
    expect(weekdayOf('2026-12-13')).toBe(7);
    expect(weekStart(WED)).toBe(MON);
    expect(weekStart('2026-12-13')).toBe(MON);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('rotating plan', () => {
  const days = [day('A', null), day('B', null), day('C', null)];

  test('first time: day 1', () => {
    expect(nextDay(days, [], WED)).toMatchObject({ day: { id: 'A' }, inProgress: false });
  });

  test('day after the last logged one, wrapping round', () => {
    expect(nextDay(days, [log('A', MON)], WED)!.day.id).toBe('B');
    expect(nextDay(days, [log('A', MON), log('C', '2026-12-08')], WED)!.day.id).toBe('A');
  });

  test('logged today = still today, in progress', () => {
    expect(nextDay(days, [log('B', WED)], WED)).toMatchObject({
      day: { id: 'B' },
      inProgress: true,
    });
  });

  test('logs of other plans are ignored', () => {
    expect(nextDay(days, [log('X', MON)], WED)!.day.id).toBe('A');
  });

  test('empty plan', () => expect(nextDay([], [], WED)).toBeNull());
});

describe('weekly plan', () => {
  const days = [
    day('mon', 1, 'Push', 't1'),
    day('wed', 3, 'Pull', 't2'),
    day('fri', 5, 'Legs', 't3'),
  ];
  const plan = { plan_days: days } as unknown as PlanFull;

  test("today's weekday workout, with a missed one to catch up", () => {
    const pick = todaysWorkout(days, [], WED);
    expect(pick.next).toMatchObject({ day: { id: 'wed' }, inProgress: false });
    expect(pick.catchUp.map((d) => d.id)).toEqual(['mon']);
    expect(pick.restDay).toBe(false);
  });

  test('done earlier in the week = no catch-up', () => {
    expect(todaysWorkout(days, [log('mon', MON)], WED).catchUp).toEqual([]);
  });

  test('no workout on Thursday = rest day', () => {
    const pick = todaysWorkout(days, [], '2026-12-10');
    expect(pick.restDay).toBe(true);
    expect(pick.next).toBeNull();
  });

  test('the coach can choose another day or make it rest', () => {
    const chosen = todaysWorkout(days, [], WED, { kind: 'workout', plan_day_id: 'fri' });
    expect(chosen).toMatchObject({ byCoach: true, next: { day: { id: 'fri' } } });
    const rest = todaysWorkout(days, [], WED, { kind: 'rest', plan_day_id: null });
    expect(rest).toMatchObject({ rest: true, byCoach: true });
  });

  test('outside the plan dates nothing is due', () => {
    const pick = todaysWorkout(days, [], WED, null, { start_date: '2026-12-10', end_date: null });
    expect(pick.next).toBeNull();
    expect(pick.catchUp).toEqual([]);
  });

  test('week view: done, missed, today, upcoming, rest', () => {
    const view = weekView(plan, [log('mon', MON)], MON, '2026-12-10');
    expect(view.map((d) => d.status)).toEqual([
      'done',
      'rest',
      'missed',
      'rest',
      'upcoming',
      'rest',
      'rest',
    ]);
    const today = weekView(plan, [], MON, WED);
    expect(today[2]!.status).toBe('today');
  });
});

describe('formatting', () => {
  test('rest and prescription', () => {
    expect(formatRest(45)).toBe('45 s');
    expect(formatRest(90)).toBe('1 min 30 s');
    expect(formatRest(120)).toBe('2 min');
    expect(prescription({ sets: 3, reps: '8-10', rest_seconds: 90 })).toBe(
      '3 × 8-10 · rest 1 min 30 s',
    );
    expect(prescription({ sets: 2, reps: '', rest_seconds: 0 })).toBe('2 × —');
  });

  test('sets by log type', () => {
    expect(formatSet({ reps: 8, weight_kg: 40, duration_min: null }, 'weights')).toBe('40 kg × 8');
    expect(formatSet({ reps: 15, weight_kg: null, duration_min: null }, 'bodyweight')).toBe(
      '15 reps',
    );
    expect(formatSet({ reps: null, weight_kg: null, duration_min: 1.5 }, 'timed')).toBe('1.5 min');
    expect(formatSet({ reps: 20, weight_kg: null, duration_min: null }, 'timed')).toBe('20 reps');
    expect(
      formatSet({ reps: null, weight_kg: null, duration_min: 20, machine_kcal: 180 }, 'timed'),
    ).toBe('20 min (180 kcal)');
  });

  test('sets can be reps, a hold, or reps with a hold on each rep', () => {
    const set = (o: { reps?: number; hold?: number; kg?: number; min?: number }) => ({
      reps: o.reps ?? null,
      weight_kg: o.kg ?? null,
      duration_min: o.min ?? null,
      hold_seconds: o.hold ?? null,
    });
    expect(formatSet(set({ hold: 45 }), 'bodyweight')).toBe('Hold 45 s');
    expect(formatSet(set({ hold: 90 }), 'timed')).toBe('Hold 1 min 30 s');
    expect(formatSet(set({ reps: 10, hold: 5 }), 'bodyweight')).toBe('10 reps · 5 s hold each');
    expect(formatSet(set({ reps: 8, hold: 3, kg: 20 }), 'weights')).toBe(
      '20 kg × 8 · 3 s hold each',
    );
    expect(formatSet(set({ hold: 30, kg: 16 }), 'weights')).toBe('16 kg · Hold 30 s');
    expect(setKindOf(set({ hold: 30 }), 'bodyweight')).toBe('hold');
    expect(setKindOf(set({ reps: 6, hold: 2 }), 'timed')).toBe('reps_hold');
    expect(setKindOf(set({ reps: 6 }), 'timed')).toBe('reps');
    expect(setKindOf(set({ min: 2 }), 'timed')).toBe('minutes');
    expect(setKindOf(set({}), 'timed')).toBe('minutes');
    expect(setKindOf(set({}), 'weights')).toBe('reps');
    expect(heldSeconds(set({ reps: 10, hold: 5 }))).toBe(50);
    expect(heldSeconds(set({ hold: 40 }))).toBe(40);
    expect(heldSeconds(set({ reps: 10 }))).toBe(0);
    expect(setKindsFor('timed')).toEqual(['minutes', 'reps', 'hold', 'reps_hold']);
    expect(setKindsFor('bodyweight')).toEqual(['reps', 'hold', 'reps_hold']);
  });

  test('parts in order: warm-up, workout, stretch, cardio; empty parts left out', () => {
    const items = [{ c: 'stretch' }, { c: null }, { c: 'warm_up' }, { c: 'weird' }];
    const groups = byCategory(items, (i) => ({ category: i.c }));
    expect(groups.map((g) => g.category)).toEqual(['warm_up', 'workout', 'stretch']);
    expect(groups[1]!.items.length).toBe(2);
  });
});

const wlog = (o: Partial<LogWithExercise> & { ex: string; type: string; cat?: string }) =>
  ({
    id: Math.random().toString(),
    client_id: 'c',
    exercise_id: o.ex,
    performed_on: o.performed_on ?? WED,
    created_at: o.created_at ?? `${o.performed_on ?? WED}T10:00:00Z`,
    set_number: o.set_number ?? 1,
    reps: o.reps ?? null,
    weight_kg: o.weight_kg ?? null,
    duration_min: o.duration_min ?? null,
    hold_seconds: o.hold_seconds ?? null,
    source: o.source ?? 'plan',
    logged_by: o.logged_by ?? null,
    exercises: { name: o.ex, log_type: o.type, category: o.cat ?? 'workout' },
  }) as unknown as LogWithExercise;

describe('history', () => {
  test('personal bests: heaviest weight, then most reps at that weight', () => {
    const bests = personalBests([
      wlog({ ex: 'Bench', type: 'weights', weight_kg: 40, reps: 10 }),
      wlog({ ex: 'Bench', type: 'weights', weight_kg: 50, reps: 5 }),
      wlog({ ex: 'Bench', type: 'weights', weight_kg: 50, reps: 6, performed_on: MON }),
      wlog({ ex: 'Plank', type: 'timed', duration_min: 2 }),
      wlog({ ex: 'Plank', type: 'timed', duration_min: 0 }),
    ]);
    expect(bests.map((b) => `${b.name}: ${b.text} ${b.date}`)).toEqual([
      `Bench: 50 kg × 6 ${MON}`,
      `Plank: 2 min ${WED}`,
    ]);
  });

  test('personal bests: holds count when an exercise has only hold sets; reps beat holds', () => {
    const bests = personalBests([
      wlog({ ex: 'Wall sit', type: 'bodyweight', hold_seconds: 45 }),
      wlog({ ex: 'Wall sit', type: 'bodyweight', hold_seconds: 60, performed_on: MON }),
      wlog({ ex: 'Glute bridge', type: 'bodyweight', hold_seconds: 90 }),
      wlog({ ex: 'Glute bridge', type: 'bodyweight', reps: 12, performed_on: MON }),
      wlog({ ex: 'Glute bridge', type: 'bodyweight', reps: 12, hold_seconds: 3 }),
    ]);
    expect(bests.map((b) => `${b.name}: ${b.text} ${b.date}`)).toEqual([
      `Glute bridge: 12 reps · 3 s hold each ${WED}`,
      `Wall sit: Hold 1 min ${MON}`,
    ]);
  });

  test('grouped by date (newest first), warm-up first, trainer-logged marked', () => {
    const groups = groupByDate([
      wlog({ ex: 'Squat', type: 'weights', weight_kg: 60, reps: 5, performed_on: MON }),
      wlog({ ex: 'Squat', type: 'weights', weight_kg: 60, reps: 5, set_number: 2 }),
      wlog({
        ex: 'Squat',
        type: 'weights',
        weight_kg: 60,
        reps: 5,
        set_number: 1,
        logged_by: 'trainer',
      }),
      wlog({ ex: 'Arm circles', type: 'timed', duration_min: 1, cat: 'warm_up' }),
    ]);
    expect(groups.map((g) => g.date)).toEqual([WED, MON]);
    expect(groups[0]!.exercises.map((e) => e.name)).toEqual(['Arm circles', 'Squat']);
    const squat = groups[0]!.exercises[1]!;
    expect(squat.sets.map((s) => s.set_number)).toEqual([1, 2]);
    expect(squat.byTrainer).toBe(true);
  });
});
