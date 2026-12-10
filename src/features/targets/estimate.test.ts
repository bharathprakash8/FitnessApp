import { describe, expect, test } from 'vitest';
import { estimateTargets, macroCalories, macrosMismatch } from './estimate';

describe('estimated starting target (Mifflin-St Jeor)', () => {
  test('man, 80 kg, 175 cm, 40, light exercise, maintain', () => {
    // BMR 1,698.75 × 1.375 = 2,336 → 2,350 (50s); protein 1.4 g/kg; fat 25% of kcal.
    expect(
      estimateTargets({
        weightKg: 80,
        heightCm: 175,
        age: 40,
        sex: 'male',
        goal: 'maintain',
        activity: 'light',
      }),
    ).toEqual({ calories: 2350, protein_g: 110, carbs_g: 330, fat_g: 65 });
  });

  test('losing weight takes 500 off and raises protein to 1.8 g/kg', () => {
    const m = estimateTargets({
      weightKg: 70,
      heightCm: 165,
      age: 30,
      sex: 'female',
      goal: 'lose_weight',
      activity: 'moderate',
    })!;
    // BMR 1,420.25 × 1.55 = 2,201 − 500 = 1,701 → 1,700
    expect(m.calories).toBe(1700);
    expect(m.protein_g).toBe(125);
  });

  test('never below 1,200 kcal', () => {
    const m = estimateTargets({
      weightKg: 50,
      heightCm: 150,
      age: 60,
      sex: 'female',
      goal: 'lose_weight',
      activity: 'sedentary',
    })!;
    expect(m.calories).toBe(1200);
    expect(m.carbs_g).toBeGreaterThanOrEqual(0);
  });

  test('missing weight, height or age = no estimate', () => {
    const base = { sex: 'male' as const, goal: 'maintain' as const, activity: 'light' as const };
    expect(estimateTargets({ ...base, weightKg: null, heightCm: 175, age: 40 })).toBeNull();
    expect(estimateTargets({ ...base, weightKg: 80, heightCm: null, age: 40 })).toBeNull();
    expect(estimateTargets({ ...base, weightKg: 80, heightCm: 175, age: null })).toBeNull();
  });

  test('macros of every estimate add up to the calories (within 10%)', () => {
    for (const goal of ['lose_weight', 'build_muscle', 'maintain'] as const)
      for (const activity of ['sedentary', 'light', 'moderate', 'very'] as const) {
        const m = estimateTargets({
          weightKg: 72,
          heightCm: 170,
          age: 35,
          sex: 'male',
          goal,
          activity,
        })!;
        expect(macrosMismatch(m)).toBe(false);
      }
  });
});

describe('macro check', () => {
  test('4/4/9 kcal per gram', () => {
    expect(macroCalories({ protein_g: 100, carbs_g: 200, fat_g: 50 })).toBe(1650);
  });

  test('flags macros more than 10% away from the calories', () => {
    expect(macrosMismatch({ calories: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 })).toBe(false);
    expect(macrosMismatch({ calories: 2000, protein_g: 50, carbs_g: 150, fat_g: 40 })).toBe(true);
    expect(macrosMismatch({ calories: 0, protein_g: 50, carbs_g: 150, fat_g: 40 })).toBe(false);
  });
});
