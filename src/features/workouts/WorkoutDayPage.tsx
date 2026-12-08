import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonPage,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { formatDate } from '../../lib/dates';
import { useAuth } from '../auth/useAuth';
import { useActivePlan, useWorkoutLogs } from './api';
import { CategorySections } from './CategorySections';
import { ExerciseLogCard } from './ExerciseLogCard';
import { RestTimer } from './RestTimer';
import './workouts.css';
import { useT } from '../../i18n/i18n';
import { useToday } from '../../lib/clock';

/** Client: do one plan day – log each set, with last time's numbers as a guide. */
export function WorkoutDayPage() {
  const t = useT();
  const { dayId } = useParams<{ dayId: string }>();
  const { profile } = useAuth();
  const active = useActivePlan(profile?.id);
  const logs = useWorkoutLogs(profile?.id);
  const router = useIonRouter();
  const [rest, setRest] = useState<{ seconds: number; at: number } | null>(null);

  const day = active.data?.plan.plan_days.find((d) => d.id === dayId);
  const today = useToday(profile?.timezone);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/workouts" />
          </IonButtons>
          <IonTitle>{day?.title ?? t('Workout')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="workout-page">
          {active.isPending || logs.isPending ? (
            <div className="ion-text-center">
              <IonSpinner name="crescent" />
            </div>
          ) : !day ? (
            <IonText color="medium">
              <p className="ion-text-center">{t("This workout isn't in your current plan.")}</p>
            </IonText>
          ) : (
            <>
              <p className="workout-muted" style={{ marginTop: 0 }}>
                {formatDate(today)} {t('· sets are saved as you log them')}
              </p>
              <CategorySections
                items={day.plan_exercises}
                exerciseOf={(x) => x.exercises}
                render={(pe) => (
                  <ExerciseLogCard
                    key={pe.id}
                    slot={pe}
                    target={{ source: 'plan', planDayId: day.id }}
                    today={today}
                    logs={(logs.data ?? []).filter((l) => l.exercise_id === pe.exercise_id)}
                    onLogged={() =>
                      pe.rest_seconds && setRest({ seconds: pe.rest_seconds, at: Date.now() })
                    }
                  />
                )}
              />
              <IonButton expand="block" onClick={() => router.push('/workouts', 'back')}>
                {t('Finish workout')}
              </IonButton>
            </>
          )}
        </div>
      </IonContent>
      {rest && (
        <IonFooter>
          <RestTimer seconds={rest.seconds} startedAt={rest.at} onClose={() => setRest(null)} />
        </IonFooter>
      )}
    </IonPage>
  );
}
