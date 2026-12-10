import type { CoachOverview } from './coachAdminApi';
import {
  barbellOutline,
  bookOutline,
  chatbubbleEllipsesOutline,
  checkmarkCircle,
  flagOutline,
  restaurantOutline,
  sunnyOutline,
  trendingUpOutline,
} from 'ionicons/icons';

export type Json = Record<string, unknown>;
export type Item = { name: string; portion?: string; calories: number };
export type Section = 'todo' | 'reports' | 'history' | 'people';

export const KIND: Record<string, { icon: string; label: string }> = {
  check_meal: { icon: checkmarkCircle, label: 'Meal looks right' },
  correct_meal: { icon: restaurantOutline, label: 'Fix meal calories' },
  suggest_meal: { icon: restaurantOutline, label: 'Suggest meal change' },
  day_plan: { icon: barbellOutline, label: "Today's plan" },
  note: { icon: sunnyOutline, label: 'Morning note' },
  answer: { icon: chatbubbleEllipsesOutline, label: 'Answer a question' },
  playbook: { icon: bookOutline, label: 'Update playbook' },
  target: { icon: trendingUpOutline, label: 'New calorie target' },
  assign_plan: { icon: barbellOutline, label: 'New workout plan' },
  flag: { icon: flagOutline, label: 'Needs your attention' },
};

export const PLAN_LABEL: Record<string, string> = {
  workout: 'Workout day',
  light: 'Light day',
  rest: 'Rest day',
};
export const sum = (items: Item[]) =>
  Math.round(items.reduce((s, i) => s + Number(i.calories ?? 0), 0));

export interface AiCoachViewProps {
  data: CoachOverview;
  busy: boolean;
  /** Calls the coach function; resolves when done (the view shows its own feedback). */
  onAction: (body: Record<string, unknown>, done: string) => Promise<unknown>;
}
