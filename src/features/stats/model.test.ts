import { describe, expect, test } from 'vitest';
import { computeStats, insightInput } from './model';
import type { Profile } from '../auth/roles';

const TODAY = '2026-12-11'; // Friday
const profile = { timezone: 'Asia/Kolkata', sex: 'male', height_cm: 175 } as unknown as Profile;

// Times are UTC; India is +5:30.
const meal = (
  eaten_on: string,
  meal_type: string,
  utcTime: string,
  kcal: number,
  protein = 10,
  items = [{ name: 'Idli', calories: kcal }],
) => ({
  eaten_on,
  eaten_at: `${eaten_on}T${utcTime}:00Z`,
  meal_type,
  items,
  total_calories: kcal,
  protein_g: protein,
  carbs_g: 50,
  fat_g: 10,
});

const run = (over: Partial<Parameters<typeof computeStats>[0]> = {}) =>
  computeStats({
    days: 7,
    today: TODAY,
    meals: [],
    activity: [],
    water: [],
    logs: [],
    weights: [],
    target: { calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 60, water_ml: 2500 } as never,
    profile,
    weightKg: null,
    age: null,
    defaultWaterMl: 2500,
    ...over,
  });

describe('stats', () => {
  test('the period is the last 7 complete days; today is left out', () => {
    const s = run({
      meals: [meal(TODAY, 'lunch', '07:00', 900), meal('2026-12-04', 'lunch', '07:00', 900)],
    });
    expect(s.dates[0]).toBe('2026-12-04');
    expect(s.dates.at(-1)).toBe('2026-12-10');
    expect(s.daysLogged).toBe(1);
  });

  test('averages over days with food, and on/over/under target ±10%', () => {
    const s = run({
      meals: [
        meal('2026-12-08', 'lunch', '07:00', 2000, 120),
        meal('2026-12-09', 'lunch', '07:00', 2300, 80),
        meal('2026-12-10', 'lunch', '07:00', 1700, 100),
      ],
    });
    expect(s.avg).toMatchObject({ kcal: 2000, protein: 100 });
    const status = Object.fromEntries(s.dayStatus.map((d) => [d.date, d.status]));
    expect(status).toMatchObject({
      '2026-12-08': 'on',
      '2026-12-09': 'over',
      '2026-12-10': 'under',
      '2026-12-07': 'none',
    });
    expect(s.daysOnTarget).toBe(1);
    expect(s.proteinDays).toBe(2);
  });

  test('streak counts back from yesterday when nothing is logged yet today', () => {
    const s = run({
      meals: ['2026-12-10', '2026-12-09', '2026-12-08', '2026-12-06'].map((d) =>
        meal(d, 'lunch', '07:00', 500),
      ),
    });
    expect(s.streak).toBe(3);
    const withToday = run({
      meals: [meal(TODAY, 'lunch', '07:00', 500), meal('2026-12-10', 'lunch', '07:00', 500)],
    });
    expect(withToday.streak).toBe(2);
  });

  test('late dinners after 9:30 pm local and skipped breakfasts', () => {
    const s = run({
      meals: [
        meal('2026-12-09', 'dinner', '16:30', 600), // 10:00 pm IST – late
        meal('2026-12-10', 'dinner', '14:30', 600), // 8:00 pm IST
        meal('2026-12-10', 'breakfast', '02:30', 300), // 8:00 am IST
      ],
    });
    expect(s.lateDinners).toBe(1);
    expect(s.skippedBreakfasts).toBe(1);
  });

  test('calorie share per meal and most-eaten foods', () => {
    const s = run({
      meals: [
        meal('2026-12-10', 'breakfast', '02:30', 250, 10, [{ name: 'idli ', calories: 250 }]),
        meal('2026-12-10', 'lunch', '07:00', 750, 10, [
          { name: 'Rice', calories: 500 },
          { name: 'IDLI', calories: 250 },
        ]),
      ],
    });
    expect(s.kcalShare.find((k) => k.meal === 'breakfast')!.pct).toBe(25);
    expect(s.topFoods[0]).toEqual({ name: 'Idli', times: 2 });
    expect(s.topSources[0]).toEqual({ name: 'Idli', kcal: 500 });
  });

  test('no target = every logged day counts as on target, no target numbers', () => {
    const s = run({ target: null, meals: [meal('2026-12-10', 'lunch', '07:00', 3000)] });
    expect(s.target).toBeNull();
    expect(s.daysOnTarget).toBeNull();
    expect(s.dayStatus.at(-1)!.status).toBe('on');
  });

  test('water and weight change', () => {
    const s = run({
      water: [
        { habit_date: '2026-12-09', water_ml: 3000 },
        { habit_date: '2026-12-10', water_ml: 2000 },
        { habit_date: '2026-12-08', water_ml: 0 },
      ],
      weights: [
        { measured_on: '2026-12-10', weight_kg: 79.4 },
        { measured_on: '2026-12-05', weight_kg: 80.1 },
        { measured_on: '2026-11-01', weight_kg: 85 },
      ],
    });
    expect(s.water).toEqual({ avg: 2500, daysReached: 1, daysLogged: 2 });
    expect(s.weight).toEqual({ start: 80.1, end: 79.4, change: -0.7 });
  });

  test('nothing logged = empty, not broken', () => {
    const s = run();
    expect(s.avg).toBeNull();
    expect(s.streak).toBe(0);
    expect(s.weight).toBeNull();
    expect(insightInput(s).days_logged).toBe(0);
  });
});
