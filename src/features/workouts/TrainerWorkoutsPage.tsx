import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { add, barbellOutline } from 'ionicons/icons';
import { useState } from 'react';

import { AppTabBar } from '../../components/AppTabBar';
import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { TRAINER_TABS } from '../../components/tabs';
import { plural, useT } from '../../i18n/i18n';
import { useAuth } from '../auth/useAuth';
import { useMyPlans } from './api';
import { type Place, type WeekPlanFull, type WorkoutTemplateFull } from './model';
import { PLACE_LABEL, topMuscles, weekSummary } from './library';
import { templateApi, useTemplates, useWeekPlans, weekPlanApi } from './weeklyApi';
import './workouts.css';

type Segment = 'weeks' | 'workouts';

/** Trainer → Workouts tab: weekly plans and the workouts they are made of. */
export function TrainerWorkoutsPage() {
  const t = useT();
  const { profile } = useAuth();
  const weeks = useWeekPlans(profile?.id);
  const templates = useTemplates(profile?.id);
  const older = useMyPlans(profile?.id);
  const [segment, setSegment] = useState<Segment>('weeks');
  const router = useIonRouter();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();

  function create() {
    if (!profile) return;
    const isWeek = segment === 'weeks';
    void alert({
      header: isWeek ? t('New weekly plan') : t('New workout'),
      message: isWeek
        ? t('Give it a name, then choose a workout for each day.')
        : t('Give it a name, then add exercises.'),
      inputs: [
        {
          name: 'v',
          placeholder: isWeek ? t('e.g. 4-day gym – beginner') : t('e.g. Chest & triceps'),
          attributes: { maxlength: isWeek ? 80 : 60 },
        },
      ],
      buttons: [
        { text: t('Cancel'), role: 'cancel' },
        {
          text: t('Create'),
          handler: (data: { v?: string }) => {
            const name = (data.v ?? '').trim();
            if (!name) return false;
            (isWeek
              ? weekPlanApi.create(profile.id, name)
              : templateApi.create(profile.id, name, 'gym')
            )
              .then((id) => {
                void (isWeek ? weeks.refetch() : templates.refetch());
                router.push(isWeek ? `/trainer/weeks/${id}` : `/trainer/workouts/${id}`);
              })
              .catch(() =>
                toast({
                  message: t('Could not create it. Try again.'),
                  duration: 2500,
                  color: 'danger',
                }),
              );
            return true;
          },
        },
      ],
    });
  }

  const loading = segment === 'weeks' ? weeks.isPending : templates.isPending;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonTitle>{t('Workouts')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
            <IonButton routerLink="/trainer/exercises">
              <IonIcon slot="start" icon={barbellOutline} />
              {t('Exercises')}
            </IonButton>
          </IonButtons>
        </IonToolbar>
        <IonToolbar>
          <IonSegment value={segment} onIonChange={(e) => setSegment(e.detail.value as Segment)}>
            <IonSegmentButton value="weeks">
              <IonLabel>{t('Weekly plans')}</IonLabel>
            </IonSegmentButton>
            <IonSegmentButton value="workouts">
              <IonLabel>{t('Workouts')}</IonLabel>
            </IonSegmentButton>
          </IonSegment>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent>
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) =>
            void Promise.all([weeks.refetch(), templates.refetch(), older.refetch()]).finally(() =>
              e.detail.complete(),
            )
          }
        >
          <IonRefresherContent />
        </IonRefresher>
        {loading ? (
          <div className="ion-padding ion-text-center">
            <IonSpinner name="crescent" />
          </div>
        ) : segment === 'weeks' ? (
          <>
            <IonText color="medium">
              <p className="ion-padding-horizontal workout-note" style={{ marginTop: 12 }}>
                {t(
                  'A weekly plan sets a workout for each day. Assigning it gives each client their own copy, which you can change for them.',
                )}
              </p>
            </IonText>
            {(weeks.data ?? []).length === 0 ? (
              <IonText color="medium">
                <p className="ion-padding ion-text-center">
                  {(templates.data ?? []).length === 0
                    ? t('Start with the Workouts tab: build a few workouts, then tap + here.')
                    : t('No weekly plans yet. Tap + to build one.')}
                </p>
              </IonText>
            ) : (
              <IonList>
                {weeks.data!.map((w) => (
                  <WeekItem key={w.id} week={w} />
                ))}
              </IonList>
            )}
            {(older.data ?? []).length > 0 && (
              <IonList>
                <IonListHeader>
                  <IonLabel>{t('Older plans (days in order, no weekdays)')}</IonLabel>
                </IonListHeader>
                {older.data!.map((p) => (
                  <IonItem key={p.id} routerLink={`/trainer/plans/${p.id}`} detail>
                    <IonLabel>
                      <h3>{p.name}</h3>
                      <p>
                        {plural(p.dayCount, '{n} day', '{n} days')} ·{' '}
                        {plural(p.activeClients, '{n} client', '{n} clients')}
                      </p>
                    </IonLabel>
                  </IonItem>
                ))}
              </IonList>
            )}
          </>
        ) : (templates.data ?? []).length === 0 ? (
          <IonText color="medium">
            <p className="ion-padding ion-text-center">
              {t(
                'No workouts yet. Tap + to group exercises into a workout, e.g. "Chest & triceps".',
              )}
            </p>
          </IonText>
        ) : (
          <IonList>
            {templates.data!.map((w) => (
              <TemplateItem key={w.id} template={w} />
            ))}
          </IonList>
        )}
        <div style={{ height: 80 }} />
        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton
            onClick={create}
            aria-label={segment === 'weeks' ? t('New weekly plan') : t('New workout')}
          >
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>
      </IonContent>
      <IonFooter>
        <AppTabBar tabs={TRAINER_TABS} selected="plans" />
      </IonFooter>
    </IonPage>
  );
}

function WeekItem({ week }: { week: WeekPlanFull }) {
  const t = useT();
  const days = new Set(week.week_plan_days.map((d) => d.weekday)).size;
  return (
    <IonItem routerLink={`/trainer/weeks/${week.id}`} detail>
      <IonLabel className="ion-text-wrap">
        <h2>{week.name}</h2>
        <p>{t('{n} workout days a week', { n: days })}</p>
        <p>{weekSummary(week, t)}</p>
      </IonLabel>
    </IonItem>
  );
}

function TemplateItem({ template }: { template: WorkoutTemplateFull }) {
  const t = useT();
  const count = template.workout_template_exercises.length;
  const muscles = topMuscles(template, t);
  return (
    <IonItem routerLink={`/trainer/workouts/${template.id}`} detail>
      <IonLabel className="ion-text-wrap">
        <h2>{template.name}</h2>
        <p>
          {plural(count, '{n} exercise', '{n} exercises')}
          {muscles && ` · ${muscles}`}
        </p>
      </IonLabel>
      <IonBadge slot="end" color={template.place === 'home' ? 'tertiary' : 'medium'}>
        {t(PLACE_LABEL[template.place as Place])}
      </IonBadge>
    </IonItem>
  );
}
