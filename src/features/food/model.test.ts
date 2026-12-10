import { describe, expect, test } from 'vitest';
import {
  localToIso,
  mealTotals,
  mealTypeForHour,
  scaleItem,
  shiftDate,
  timeIn,
  totalsOf,
  type MealItem,
  type MealLog,
} from './model';

const item = (calories: number, p: number, c: number, f: number): MealItem => ({
  name: 'x',
  portion: '1',
  calories,
  protein_g: p,
  carbs_g: c,
  fat_g: f,
  confidence: 'high',
});

describe('meal totals', () => {
  test('adds items and rounds grams to one decimal', () => {
    expect(totalsOf([item(120.4, 3.33, 20.05, 1.11), item(80.6, 2.22, 10, 4.44)])).toEqual({
      calories: 201,
      protein_g: 5.6,
      carbs_g: 30.1,
      fat_g: 5.6,
    });
  });

  test('blank or broken numbers count as zero, not NaN', () => {
    const bad = { ...item(0, 0, 0, 0), calories: '' as unknown as number, protein_g: NaN };
    expect(totalsOf([bad, item(100, 5, 10, 2)])).toEqual({
      calories: 100,
      protein_g: 5,
      carbs_g: 10,
      fat_g: 2,
    });
  });

  test('no items = all zero', () => {
    expect(totalsOf([])).toEqual({ calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  });

  test('day total adds saved meals (numeric columns arrive as strings)', () => {
    const meals = [
      { total_calories: 450, protein_g: '20.5', carbs_g: '60', fat_g: '12.25' },
      { total_calories: 300, protein_g: 10, carbs_g: 40.1, fat_g: 8 },
    ] as unknown as MealLog[];
    expect(mealTotals(meals)).toEqual({
      calories: 750,
      protein_g: 30.5,
      carbs_g: 100.1,
      fat_g: 20.3,
    });
  });

  test('portion stepper scales every number', () => {
    expect(scaleItem(item(250, 7, 30, 11), 1.5)).toMatchObject({
      calories: 375,
      protein_g: 10.5,
      carbs_g: 45,
      fat_g: 16.5,
    });
    expect(scaleItem(item(250, 7, 30, 11), 0.5).calories).toBe(125);
  });
});

describe('meal type from the clock', () => {
  test.each([
    [6, 'breakfast'],
    [10, 'breakfast'],
    [11, 'lunch'],
    [15, 'lunch'],
    [16, 'snack'],
    [18, 'snack'],
    [19, 'dinner'],
    [23, 'dinner'],
  ])('%i:00 → %s', (hour, meal) => expect(mealTypeForHour(hour)).toBe(meal));
});

describe('time zones', () => {
  test('8:30 am in India is 3:00 UTC', () => {
    expect(localToIso('2026-12-11', '08:30', 'Asia/Kolkata')).toBe('2026-12-11T03:00:00.000Z');
  });

  test('12:15 am in India is the previous day in UTC', () => {
    expect(localToIso('2026-12-11', '00:15', 'Asia/Kolkata')).toBe('2026-12-10T18:45:00.000Z');
  });

  test('round trip back to the local clock', () => {
    const iso = localToIso('2026-07-01', '21:40', 'America/New_York');
    expect(timeIn(iso, 'America/New_York')).toBe('21:40');
  });

  test('shiftDate crosses months and years', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
});
