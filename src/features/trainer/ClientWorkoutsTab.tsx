import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  useIonAlert,
  useIonToast,
} from '@ionic/react';
import { add, createOutline } from 'ionicons/icons';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { useToday } from '../../lib/clock';
import { useT } from '../../i18n/i18n';
import type { Profile } from '../auth/roles';
import { useAuth } from '../auth/useAuth';
import { useActivePlan, useSelfWorkouts, useWorkoutLogs } from '../workouts/api';
import { addDays, isWeeklyPlan, prescription, weekdayOf } from '../workouts/model';
import { WeekMuscles, WeekStrip } from '../workouts/PlanWeek';
import { WorkoutHistoryList } from '../workouts/WorkoutHistoryList';
import { homeFriendly, weekSummary } from '../workouts/library';
import {
  useAssignWeekPlan,
  useEndPlan,
  useSetTrainingSetup,
  useWeekPlans,
  type TrainingMode,
  type TrainingPlace,
} from '../workouts/weeklyApi';

/**
 * Trainer → client detail → Workouts: how they train (in person / online, gym / home), their
 * weekly plan (this week at a glance, edit their copy, give another), muscles this week, and
 * logged sessions.
 */
export function ClientWorkoutsTab({ client }: { client: Profile }) {
  const t = useT();
  const active = useActivePlan(client.id);
  const logs = useWorkoutLogs(client.id);
  const own = useSelfWorkouts(client.id);
  const today = useToday(client.timezone);
  const end = useEndPlan();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();
  const name = client.full_name?.split(' ')[0] || t('them');

  if (active.isPending || logs.isPending) {
    return (
      <div className="ion-text-center">
        <IonSpinner name="crescent" />
      </div>
    );
  }

  const plan = active.data?.plan ?? null;
  const assignment = active.data?.assignment ?? null;
  const weekly = plan ? isWeeklyPlan(plan) : false;
  const ended = assignment?.end_date != null && assignment.end_date < today;

  function stopPlan() {
    void alert({
      header: t('End this plan?'),
      message: t('{name} will have no plan until you give a new one. Their history is kept.', {
        name,
      }),
      buttons: [
        { text: t('Cancel'), role: 'cancel' },
        {
          text: t('End plan'),
          role: 'destructive',
          handler: () =>
            end.mutate(client.id, {
              onError: () =>
                void toast({
                  message: t('Could not change the plan'),
                  duration: 2500,
                  color: 'danger',
                }),
            }),
        },
      ],
    });
  }

  return (
    <>
      <TrainingSetup client={client} />

      <IonCard className="trainer-card">
        <IonCardHeader>
          <IonCardSubtitle>{weekly ? t('Weekly plan') : t('Current plan')}</IonCardSubtitle>
          <IonCardTitle>{plan?.name ?? t('No plan')}</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          {assignment && (
            <p className="trainer-note">
              {t('Since')} {formatDate(assignment.start_date)}
              {assignment.end_date &&
                ` · ${ended ? t('ended') : t('until')} ${formatDate(assignment.end_date)}`}
            </p>
          )}
          {plan && weekly && (
            <WeekStrip plan={plan} window={assignment} logs={logs.data ?? []} today={today} />
          )}
          {plan && !weekly && (
            <IonText color="medium">
              <p className="trainer-note">
                {t(
                  'An older plan: days follow each other in order. Give a weekly plan to use weekdays.',
                )}
              </p>
            </IonText>
          )}
          {plan && (
            <div className="workout-day-actions" style={{ marginTop: 8 }}>
              <IonButton size="small" routerLink={`/trainer/plans/${plan.id}`}>
                <IonIcon slot="start" icon={createOutline} />
                {weekly ? t("Edit {name}'s plan", { name }) : t('Open plan')}
              </IonButton>
              <IonButton size="small" fill="outline" color="medium" onClick={stopPlan}>
                {t('End plan')}
              </IonButton>
            </div>
          )}
          <GiveWeekPlan client={client} today={today} hasPlan={Boolean(plan)} />
        </IonCardContent>
      </IonCard>

      <IonCard className="trainer-card">
        <IonCardHeader>
          <IonCardSubtitle>{t('Muscles worked')}</IonCardSubtitle>
        </IonCardHeader>
        <IonCardContent>
          <WeekMuscles plan={plan} logs={logs.data ?? []} today={today} />
        </IonCardContent>
      </IonCard>

      {(own.data ?? []).length > 0 && (
        <IonCard className="trainer-card">
          <IonCardHeader>
            <IonCardSubtitle>{t('Their own workouts (logged as Self)')}</IonCardSubtitle>
          </IonCardHeader>
          <IonCardContent>
            {own.data!.map((w) => (
              <p key={w.id} style={{ margin: '0 0 8px' }}>
                <strong>{w.name}</strong>
                <br />
                <span className="trainer-note">
                  {w.self_workout_exercises
                    .map((x) => `${x.exercises.name} ${prescription(x)}`)
                    .join(' · ') || t('No exercises yet')}
                </span>
              </p>
            ))}
          </IonCardContent>
        </IonCard>
      )}
      <IonButton expand="block" routerLink={`/trainer/clients/${client.id}/log`}>
        <IonIcon slot="start" icon={add} />
        {t('Log a workout for them')}
      </IonButton>
      <h3>{t('Logged workouts')}</h3>
      <WorkoutHistoryList
        logs={logs.data ?? []}
        emptyText={t('No workouts logged yet.')}
        limitDays={30}
        changeLink={(date) => `/trainer/clients/${client.id}/log?on=${date}`}
      />
    </>
  );
}

/** In person / online and gym / home. Saved as soon as it is tapped. */
function TrainingSetup({ client }: { client: Profile }) {
  const t = useT();
  const save = useSetTrainingSetup();
  const [toast] = useIonToast();
  const mode = (client.training_mode as TrainingMode | null) ?? null;
  const place = (client.training_place as TrainingPlace | null) ?? null;

  function set(next: { mode?: TrainingMode; place?: TrainingPlace }) {
    save.mutate(
      { clientId: client.id, mode: next.mode ?? mode, place: next.place ?? place },
      {
        onError: () =>
          void toast({ message: t('Could not save. Try again.'), duration: 2500, color: 'danger' }),
      },
    );
  }

  return (
    <IonCard className="trainer-card">
      <IonCardHeader>
        <IonCardSubtitle>{t('How they train')}</IonCardSubtitle>
      </IonCardHeader>
      <IonCardContent>
        <IonSegment
          value={mode ?? undefined}
          onIonChange={(e) => set({ mode: e.detail.value as TrainingMode })}
          disabled={save.isPending}
        >
          <IonSegmentButton value="in_person">
            <IonLabel>{t('In person')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="online">
            <IonLabel>{t('Online')}</IonLabel>
          </IonSegmentButton>
        </IonSegment>
        <IonSegment
          value={place ?? undefined}
          onIonChange={(e) => set({ place: e.detail.value as TrainingPlace })}
          disabled={save.isPending}
          style={{ marginTop: 8 }}
        >
          <IonSegmentButton value="gym">
            <IonLabel>{t('Gym')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="home">
            <IonLabel>{t('Home')}</IonLabel>
          </IonSegmentButton>
        </IonSegment>
        {(!mode || !place) && (
          <p className="trainer-note" style={{ marginTop: 8 }}>
            {t('Pick both – it helps when choosing workouts for them.')}
          </p>
        )}
      </IonCardContent>
    </IonCard>
  );
}

/** Pick one of your weekly plans and give this client their own copy. */
function GiveWeekPlan({
  client,
  today,
  hasPlan,
}: {
  client: Profile;
  today: string;
  hasPlan: boolean;
}) {
  const t = useT();
  const { profile: me } = useAuth();
  const weeks = useWeekPlans(me?.id);
  const assign = useAssignWeekPlan();
  const [toast] = useIonToast();
  const [weekId, setWeekId] = useState<string | null>(null);
  const nextMonday = addDays(today, 8 - weekdayOf(today));
  const [start, setStart] = useState(weekdayOf(today) === 1 ? today : nextMonday);
  const [open, setOpen] = useState(!hasPlan);

  const list = (weeks.data ?? []).filter((w) => w.week_plan_days.length > 0);
  const chosen = list.find((w) => w.id === weekId);
  const needsGym =
    client.training_place === 'home' &&
    chosen?.week_plan_days.some((d) =>
      d.workout_templates.workout_template_exercises.some((x) => !homeFriendly(x.exercises)),
    );

  if (!open) {
    return (
      <IonButton size="small" fill="clear" onClick={() => setOpen(true)} style={{ marginTop: 4 }}>
        {t('Give a different weekly plan')}
      </IonButton>
    );
  }
  if (weeks.isPending) return null;
  if (list.length === 0) {
    return (
      <IonText color="medium">
        <p className="trainer-note" style={{ marginTop: 8 }}>
          {t('Build a weekly plan in the Workouts tab first.')}
        </p>
      </IonText>
    );
  }

  async function give() {
    if (!weekId) return;
    try {
      await assign.mutateAsync({
        weekPlanId: weekId,
        clientIds: [client.id],
        startDate: start,
        weeks: null,
      });
      void toast({ message: t('Weekly plan given'), duration: 1500, position: 'top' });
      setOpen(false);
      setWeekId(null);
    } catch {
      void toast({ message: t('Could not assign. Try again.'), duration: 2500, color: 'danger' });
    }
  }

  return (
    <div className="workout-form" style={{ marginTop: 12 }}>
      <IonSelect
        fill="outline"
        label={hasPlan ? t('Give a different weekly plan') : t('Give a weekly plan')}
        labelPlacement="stacked"
        interface="action-sheet"
        interfaceOptions={{ header: t('Choose a weekly plan') }}
        placeholder={t('Choose…')}
        value={weekId}
        onIonChange={(e) => setWeekId(String(e.detail.value))}
      >
        {list.map((w) => (
          <IonSelectOption key={w.id} value={w.id}>
            {w.name}
          </IonSelectOption>
        ))}
      </IonSelect>
      {chosen && <p className="trainer-note">{weekSummary(chosen, t)}</p>}
      {needsGym && (
        <p className="workout-rest">{t('They train at home, but this plan has gym exercises.')}</p>
      )}
      <IonSelect
        fill="outline"
        label={t('Starts')}
        labelPlacement="stacked"
        interface="action-sheet"
        value={start}
        onIonChange={(e) => setStart(String(e.detail.value))}
      >
        <IonSelectOption value={today}>
          {t('Today')} ({formatDate(today)})
        </IonSelectOption>
        <IonSelectOption value={nextMonday}>
          {t('Next Monday')} ({formatDate(nextMonday)})
        </IonSelectOption>
      </IonSelect>
      <IonButton expand="block" disabled={!weekId || assign.isPending} onClick={() => void give()}>
        {assign.isPending ? t('Saving…') : t('Give this plan')}
      </IonButton>
    </div>
  );
}
