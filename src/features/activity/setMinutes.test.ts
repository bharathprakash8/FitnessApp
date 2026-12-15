import { describe, expect, test } from 'vitest';

import { setMinutes } from './model';

describe('minutes a logged set took (for the burn estimate)', () => {
  const set = (o: { reps?: number; hold?: number; min?: number }) => ({
    reps: o.reps ?? null,
    duration_min: o.min ?? null,
    hold_seconds: o.hold ?? null,
  });

  test('timed sets use their own minutes; reps sets about 2.5 min with rest', () => {
    expect(setMinutes(set({ min: 12 }))).toBe(12);
    expect(setMinutes(set({ reps: 10 }))).toBe(2.5);
  });

  test('short holds count like a normal set; long holds count the time held + a minute', () => {
    expect(setMinutes(set({ hold: 30 }))).toBe(2.5);
    expect(setMinutes(set({ hold: 180 }))).toBe(4);
    // 12 reps × 10 s hold = 2 min held
    expect(setMinutes(set({ reps: 12, hold: 10 }))).toBe(3);
  });
});
