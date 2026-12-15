import { describe, expect, test } from 'vitest';
import { setMinutes } from './model';

describe('minutes per logged set (for the burn estimate)', () => {
  test('timed sets use their own minutes', () => {
    expect(setMinutes({ duration_min: 12 })).toBe(12);
  });
  test('reps, short holds and reps + hold count as a normal set (2.5 min with rest)', () => {
    expect(setMinutes({ duration_min: null })).toBe(2.5);
    expect(setMinutes({ duration_min: null, hold_seconds: 45 })).toBe(2.5);
  });
  test('a long hold counts the hold plus about a minute of rest', () => {
    expect(setMinutes({ duration_min: null, hold_seconds: 180 })).toBe(4);
  });
});
