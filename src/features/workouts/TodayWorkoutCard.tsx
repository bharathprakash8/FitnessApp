import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
} from '@ionic/react';

import type { Profile } from '../auth/roles';
import { useCoachDay } from '../coach/api';
import { useActivePlan, useWorkoutLogs } from './api';
import { todaysWorkout } from './model';
import './workouts.css';
import { useT } from '../../i18n/i18n';
import { useToday } from '../../lib/clock';

/**
 * Today page: the next workout from the client's plan. The AI coach can choose today's day
 * from the plan, or make today a rest day (coach_day_plans).
 */
export function TodayWorkoutCard({ profile }: { profile: Profile }) {
  const t = useT();
  const today = useToday(profile.timezone);
  const active = useActivePlan(profile.id);
  const logs = useWorkoutLogs(profile.id);
  const coach = useCoachDay(profile.id, today, profile.role === 'client');
  if (active.isPending || logs.isPending || !active.data) return null;
  const { assignment, plan } = active.data;
  if (assignment.end_date && assignment.end_date < today) return null;
  const { rest, next, catchUp } = todaysWorkout(
    plan.plan_days,
    logs.data ?? [],
    today,
    coach.data?.plan,
    assignment,
  );
  if (rest) return null;
  // Nothing planned today (weekly plan): offer a workout missed earlier this week.
  if (!next && catchUp.length) {
    const day = catchUp[0]!;
    return (
      <IonCard className="workout-card">
        <IonCardHeader>
          <IonCardSubtitle>{t('Missed this week – do it today?')}</IonCardSubtitle>
          <IonCardTitle>{day.title}</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <IonButton expand="block" fill="outline" routerLink={`/workouts/day/${day.id}`}>
            {t('Start workout')}
          </IonButton>
        </IonCardContent>
      </IonCard>
    );
  }
  if (!next || next.day.plan_exercises.length === 0) return null;

  return (
    <IonCard className="workout-card">
      <IonCardHeader>
        <IonCardSubtitle>
          {next.inProgress ? t("Today's workout – in progress") : t("Today's workout")}
        </IonCardSubtitle>
        <IonCardTitle>{next.day.title}</IonCardTitle>
      </IonCardHeader>
      <IonCardContent>
        <p className="workout-muted">
          {next.day.plan_exercises.map((pe) => pe.exercises.name).join(' · ')}
        </p>
        <IonButton
          expand="block"
          style={{ marginTop: 12 }}
          routerLink={`/workouts/day/${next.day.id}`}
        >
          {next.inProgress ? t('Continue workout') : t('Start workout')}
        </IonButton>
      </IonCardContent>
    </IonCard>
  );
}
