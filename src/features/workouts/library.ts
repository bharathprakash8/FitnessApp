import type { Profile } from '../auth/roles';
import {
  WEEKDAY_SHORT,
  type Exercise,
  type Place,
  type WeekPlanFull,
  type WorkoutTemplateFull,
} from './model';
import { MUSCLE_LABELS, plannedLoad, type MuscleKey } from './muscles';

export const PLACE_LABEL: Record<Place, string> = { gym: 'Gym', home: 'Home', both: 'Gym or home' };

/** Can this exercise be done at home (dumbbells, band, stepper, bodyweight)? */
export const homeFriendly = (ex: Pick<Exercise, 'place'>) => ex.place !== 'gym';

/** "Mon Chest · Wed Back · Fri Legs" */
export function weekSummary(w: WeekPlanFull, t: (s: string) => string) {
  return (
    w.week_plan_days
      .map((d) => `${t(WEEKDAY_SHORT[d.weekday]!)} ${d.workout_templates.name}`)
      .join(' · ') || t('No workouts yet')
  );
}

/** Top muscles a workout works, by planned sets. */
export function topMuscles(template: WorkoutTemplateFull, t: (s: string) => string, n = 3) {
  const load = plannedLoad(template.workout_template_exercises);
  return (Object.entries(load) as [MuscleKey, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => t(MUSCLE_LABELS[k]))
    .join(', ');
}

/** "Home · In person" */
export function setupText(
  p: Pick<Profile, 'training_mode' | 'training_place'>,
  t: (s: string) => string,
) {
  return [
    p.training_place === 'home' ? t('Home') : p.training_place === 'gym' ? t('Gym') : null,
    p.training_mode === 'online'
      ? t('Online')
      : p.training_mode === 'in_person'
        ? t('In person')
        : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
