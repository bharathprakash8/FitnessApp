import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonIcon,
} from '@ionic/react';
import { barbellOutline, createOutline } from 'ionicons/icons';

import { EmptyState } from '../../components/EmptyState';
import { formatDate } from '../../lib/dates';
import { CATEGORY_LABELS, formatSet, groupByDate, type LogWithExercise } from './model';
import './workouts.css';
import { useT } from '../../i18n/i18n';

/**
 * Logged sessions by date, used by the client (history) and the trainer (client detail).
 * Each day lists Warm-up, Workout, Stretch, then Cardio. `changeLink` adds a "Change" button
 * on days the trainer logged (opens that day to change or remove what they logged).
 */
export function WorkoutHistoryList({
  logs,
  emptyText,
  limitDays,
  changeLink,
}: {
  logs: LogWithExercise[];
  emptyText: string;
  limitDays?: number;
  changeLink?: (date: string) => string;
}) {
  const t = useT();
  const sessions = groupByDate(logs).slice(0, limitDays);
  if (sessions.length === 0) {
    return <EmptyState icon={barbellOutline} title={emptyText} />;
  }
  return (
    <>
      {sessions.map((s) => (
        <IonCard key={s.date} className="workout-card">
          <IonCardHeader className="workout-history-head">
            <IonCardSubtitle>{formatDate(s.date)}</IonCardSubtitle>
            {changeLink && s.exercises.some((ex) => ex.byTrainer) && (
              <IonButton size="small" fill="clear" routerLink={changeLink(s.date)}>
                <IonIcon slot="start" icon={createOutline} />
                {t('Change')}
              </IonButton>
            )}
          </IonCardHeader>
          <IonCardContent>
            {s.exercises.map((ex, i) => (
              <div key={ex.key}>
                {ex.category !== s.exercises[i - 1]?.category && (
                  <p className="workout-part workout-part-small">
                    {t(CATEGORY_LABELS[ex.category])}
                  </p>
                )}
                <p style={{ margin: '0 0 6px' }}>
                  <strong>{ex.name}</strong>
                  {ex.self && <span className="workout-self-tag">{t('Self')}</span>}
                  {ex.byTrainer && (
                    <span className="workout-self-tag">{t('Logged by trainer')}</span>
                  )}
                  <br />
                  <span className="workout-muted">
                    {ex.sets.map((set) => formatSet(set, ex.type)).join(' · ')}
                  </span>
                </p>
              </div>
            ))}
          </IonCardContent>
        </IonCard>
      ))}
    </>
  );
}
