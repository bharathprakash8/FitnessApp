import { describe, expect, test } from 'vitest';
import {
  DEFAULT_WEEKLY_SETS,
  addSets,
  emptyLoad,
  formatSets,
  muscleNames,
  muscleProgress,
  overallProgress,
  plannedLoad,
  relativeIntensity,
} from './muscles';

const bench = { primary_muscles: ['chest'], secondary_muscles: ['triceps', 'front_delts'] };

describe('muscle load', () => {
  test('main muscles count full sets, helpers half', () => {
    const load = emptyLoad();
    addSets(load, bench, 4);
    expect(load.chest).toBe(4);
    expect(load.triceps).toBe(2);
  });

  test('unknown muscle names are ignored', () => {
    const load = emptyLoad();
    addSets(load, { primary_muscles: ['elbows', 'chest'] }, 3);
    expect(load.chest).toBe(3);
    expect(Object.keys(load)).not.toContain('elbows');
  });

  test('planned load adds every planned exercise', () => {
    const load = plannedLoad([
      { sets: 3, exercises: bench },
      { sets: 2, exercises: { primary_muscles: ['triceps'] } },
    ]);
    expect(load.chest).toBe(3);
    expect(load.triceps).toBe(3.5);
  });
});

describe('muscle progress', () => {
  test('with a plan: 100% is what the plan asks, unplanned muscles have no target', () => {
    const planned = plannedLoad([{ sets: 4, exercises: bench }]);
    const done = emptyLoad();
    addSets(done, bench, 2);
    const rows = muscleProgress(done, planned);
    const chest = rows.find((r) => r.key === 'chest')!;
    expect(chest).toMatchObject({ done: 2, target: 4, pct: 0.5 });
    const quads = rows.find((r) => r.key === 'quads')!;
    expect(quads).toMatchObject({ target: null, pct: null });
  });

  test('without a plan: 100% is the standard weekly sets, capped at 100%', () => {
    const done = emptyLoad();
    done.chest = 25;
    const chest = muscleProgress(done, null).find((r) => r.key === 'chest')!;
    expect(chest.target).toBe(DEFAULT_WEEKLY_SETS);
    expect(chest.pct).toBe(1);
  });

  test('overall progress counts extra sets only up to each target', () => {
    const planned = plannedLoad([{ sets: 4, exercises: { primary_muscles: ['chest', 'lats'] } }]);
    const done = emptyLoad();
    done.chest = 10; // more than planned – counts as 4
    done.lats = 0;
    expect(overallProgress(muscleProgress(done, planned))).toBe(0.5);
    expect(overallProgress(muscleProgress(emptyLoad(), emptyLoad()))).toBeNull();
  });

  test('relative intensity scales to the busiest muscle', () => {
    const load = emptyLoad();
    load.chest = 6;
    load.triceps = 3;
    const r = relativeIntensity(load);
    expect(r.chest).toBe(1);
    expect(r.triceps).toBe(0.5);
    expect(relativeIntensity(emptyLoad()).chest).toBe(0);
  });

  test('names and set formatting', () => {
    expect(muscleNames(['chest', 'nope', 'triceps'])).toBe('Chest, Triceps');
    expect(formatSets(12)).toBe('12');
    expect(formatSets(1.5)).toBe('1.5');
  });
});
