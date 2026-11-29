import {
  IonButtons,
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonPage,
  IonSelect,
  IonSelectOption,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { add, flash } from 'ionicons/icons';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { AppTabBar } from '../../components/AppTabBar';
import { CLIENT_TABS } from '../../components/tabs';
import { formatDate } from '../../lib/dates';
import { useAuth } from '../auth/useAuth';
import {
  selfWorkoutApi,
  useActivePlan,
  useMyPlans,
  useSetPlanClients,
  useSelfWorkoutMutation,
  useSelfWorkouts,
  useWorkoutLogs,
} from './api';
import { useCoachDay, useGuide } from '../coach/api';
import { isWeeklyPlan, todaysWorkout, WEEKDAY_LONG, type PlanFull } from './model';
import { WeekMuscles, WeekStrip } from './PlanWeek';
import { useAssignWeekPlan, useEndPlan, useWeekPlans } from './weeklyApi';
import './workouts.css';
import { plural, useT } from '../../i18n/i18n';
import { useToday } from '../../lib/clock';

/**
 * Client (and trainers for themselves): this week of their weekly plan, today's workout,
 * workouts missed earlier this week, muscles worked, own workouts and history.
 */
export function WorkoutsPage() {
  const t = useT();
  const { profile } = useAuth();
  const active = useActivePlan(profile?.id);
  const logs = useWorkoutLogs(profile?.id);
  const mine = useSelfWorkouts(profile?.id);
  const today = useToday(profile?.timezone);

  // Same pick as the Today screen: the coach's day for today if there is one, else the plan's.
  const coach = useCoachDay(profile?.id, today, profile?.role === 'client');
  const guide = useGuide(profile);

  const assignment = active.data?.assignment ?? null;
  const ended = assignment?.end_date != null && assignment.end_date < today;
  const plan = ended ? undefined : active.data?.plan;
  const weekly = plan ? isWeeklyPlan(plan) : false;
  const pick = plan
    ? todaysWorkout(plan.plan_days, logs.data ?? [], today, coach.data?.plan, assignment)
    : null;
  const next = pick?.next ?? null;
  const notStarted = assignment != null && assignment.start_date > today;
  const loading = active.isPending || logs.isPending;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonTitle>{t('Workouts')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) =>
            void Promise.all([
              active.refetch(),
              logs.refetch(),
              mine.refetch(),
              coach.refetch(),
            ]).finally(() => e.detail.complete())
          }
        >
          <IonRefresherContent />
        </IonRefresher>
        <div className="workout-page">
          {loading ? (
            <div className="ion-text-center">
              <IonSpinner name="crescent" />
            </div>
          ) : !plan ? (
            <>
              {ended && (
                <p className="workout-rest">
                  {t('Your plan ended on {date}.', { date: formatDate(assignment!.end_date!) })}
                </p>
              )}
              {profile?.role === 'trainer' ? (
                <MyPlanPicker />
              ) : (
                <IonText color="medium">
                  <p className="ion-text-center">
                    {guide === 'coach'
                      ? t("Your coach hasn't given you a workout plan yet.")
                      : t("Your trainer hasn't given you a workout plan yet.")}
                  </p>
                </IonText>
              )}
            </>
          ) : (
            <>
              <h2 style={{ marginTop: 0 }}>{plan.name}</h2>
              {profile?.role === 'trainer' && <MyPlanPicker current={plan} />}
              {plan.description && <p className="workout-muted">{plan.description}</p>}
              {notStarted && (
                <p className="workout-rest">
                  {t('Your plan starts on {date}.', { date: formatDate(assignment!.start_date) })}
                </p>
              )}
              {pick?.rest && (
                <p className="workout-rest">
                  {t('Rest day today 🌿 – your coach planned a rest. Your next workout is below.')}
                </p>
              )}
              {weekly && !pick?.rest && pick?.restDay && !next && !notStarted && (
                <p className="workout-rest">{t('Rest day today 🌿 Enjoy it.')}</p>
              )}
              {next && (
                <IonCard className="workout-card">
                  <IonCardHeader>
                    <IonCardSubtitle>
                      {next.inProgress
                        ? t('In progress today')
                        : weekly || (pick?.byCoach && !pick.rest)
                          ? t("Today's workout")
                          : t('Next workout')}
                    </IonCardSubtitle>
                    <IonCardTitle>{next.day.title}</IonCardTitle>
                  </IonCardHeader>
                  <IonCardContent>
                    <p className="workout-muted">
                      {next.day.plan_exercises.map((pe) => pe.exercises.name).join(' · ') ||
                        t('No exercises yet')}
                    </p>
                    <IonButton
                      expand="block"
                      style={{ marginTop: 12 }}
                      routerLink={`/workouts/day/${next.day.id}`}
                      disabled={next.day.plan_exercises.length === 0}
                    >
                      {next.inProgress ? t('Continue workout') : t('Start workout')}
                    </IonButton>
                  </IonCardContent>
                </IonCard>
              )}
              {weekly && (pick?.catchUp.length ?? 0) > 0 && (
                <IonList inset style={{ margin: '12px 0' }}>
                  <IonListHeader>
                    <IonLabel>{t('Missed this week – do one today?')}</IonLabel>
                  </IonListHeader>
                  {pick!.catchUp.map((d) => (
                    <IonItem key={d.id} routerLink={`/workouts/day/${d.id}`} detail>
                      <IonLabel>
                        <h3>{d.title}</h3>
                        <p>{t(WEEKDAY_LONG[d.weekday!]!)}</p>
                      </IonLabel>
                    </IonItem>
                  ))}
                </IonList>
              )}
              {weekly ? (
                <WeekStrip
                  plan={plan}
                  window={assignment}
                  logs={logs.data ?? []}
                  today={today}
                  dayLink={(d) => `/workouts/day/${d.id}`}
                />
              ) : (
                <IonList inset style={{ margin: '16px 0' }}>
                  <IonListHeader>
                    <IonLabel>{t('All days – pick any')}</IonLabel>
                  </IonListHeader>
                  {plan.plan_days.map((d) => (
                    <IonItem key={d.id} routerLink={`/workouts/day/${d.id}`} detail>
                      <IonLabel>
                        <h3>{d.title}</h3>
                        <p>{plural(d.plan_exercises.length, '{n} exercise', '{n} exercises')}</p>
                      </IonLabel>
                    </IonItem>
                  ))}
                </IonList>
              )}
            </>
          )}
          {!loading && (
            <IonCard className="workout-card">
              <IonCardHeader>
                <IonCardSubtitle>{t('My muscles')}</IonCardSubtitle>
              </IonCardHeader>
              <IonCardContent>
                <WeekMuscles plan={plan ?? null} logs={logs.data ?? []} today={today} />
              </IonCardContent>
            </IonCard>
          )}
          <MyWorkouts />
          <IonButton expand="block" fill="outline" routerLink="/workouts/history">
            {t('History and personal bests')}
          </IonButton>
        </div>
      </IonContent>
      <IonFooter>
        <AppTabBar tabs={CLIENT_TABS} selected="workouts" />
      </IonFooter>
    </IonPage>
  );
}

/** Workouts the person saved for themselves, plus a quick log. Logged as "Self". */
function MyWorkouts() {
  const t = useT();
  const { profile } = useAuth();
  const workouts = useSelfWorkouts(profile?.id);
  const router = useIonRouter();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();
  const create = useSelfWorkoutMutation(profile?.id, (name: string) =>
    selfWorkoutApi.create(name).then((id) => router.push(`/workouts/mine/${id}`)),
  );

  function newWorkout() {
    void alert({
      header: t('New workout'),
      message: t('Give it a name, then add exercises from the library.'),
      inputs: [{ name: 'v', placeholder: t('e.g. Home legs'), attributes: { maxlength: 60 } }],
      buttons: [
        { text: t('Cancel'), role: 'cancel' },
        {
          text: t('Create'),
          handler: (data: { v?: string }) => {
            const v = (data.v ?? '').trim();
            if (!v) return false;
            create.mutate(v, {
              onError: (err) =>
                void toast({
                  message:
                    err instanceof Error && err.message.includes('up to 10')
                      ? err.message
                      : 'Could not create the workout. Try again.',
                  duration: 3000,
                  color: 'danger',
                }),
            });
            return true;
          },
        },
      ],
    });
  }

  return (
    <IonList inset style={{ margin: '16px 0' }}>
      <IonListHeader>
        <IonLabel>{t('My workouts (logged as Self)')}</IonLabel>
      </IonListHeader>
      {(workouts.data ?? []).map((w) => (
        <IonItem
          key={w.id}
          // An empty workout opens the editor; otherwise go straight to logging it.
          routerLink={
            w.self_workout_exercises.length ? `/workouts/self/${w.id}` : `/workouts/mine/${w.id}`
          }
          detail
        >
          <IonLabel>
            <h3>{w.name}</h3>
            <p>{plural(w.self_workout_exercises.length, '{n} exercise', '{n} exercises')}</p>
          </IonLabel>
        </IonItem>
      ))}
      <IonItem button detail={false} onClick={newWorkout} disabled={create.isPending}>
        <IonIcon slot="start" icon={add} />
        <IonLabel>{t('Create a workout')}</IonLabel>
      </IonItem>
      <IonItem routerLink="/workouts/self/quick" detail={false} lines="none">
        <IonIcon slot="start" icon={flash} />
        <IonLabel>
          <h3>{t('Quick log')}</h3>
          <p>{t('Log any exercise without saving a workout')}</p>
        </IonLabel>
      </IonItem>
    </IonList>
  );
}

const NO_PLAN = 'none';

/**
 * Trainer → My fitness: follow one of your own weekly plans (you get your own copy) or an
 * older plan – or none.
 */
function MyPlanPicker({ current }: { current?: PlanFull }) {
  const t = useT();
  const { profile } = useAuth();
  const weeks = useWeekPlans(profile?.id);
  const older = useMyPlans(profile?.id);
  const assignWeek = useAssignWeekPlan();
  const end = useEndPlan();
  const setOlder = useSetPlanClients(current?.id ?? '');
  const [toast] = useIonToast();
  const today = useToday(profile?.timezone);
  const value = current
    ? current.week_plan_id
      ? `week:${current.week_plan_id}`
      : `plan:${current.id}`
    : NO_PLAN;

  async function change(v: string) {
    if (!profile || v === value) return;
    try {
      if (v === NO_PLAN) await end.mutateAsync(profile.id);
      else if (v.startsWith('week:'))
        await assignWeek.mutateAsync({
          weekPlanId: v.slice(5),
          clientIds: [profile.id],
          startDate: today,
          weeks: null,
        });
      // Following a plan ends the previous one automatically.
      else await setOlder.mutateAsync({ planId: v.slice(5), add: [profile.id], remove: [] });
    } catch {
      void toast({ message: t('Could not change the plan'), duration: 2500, color: 'danger' });
    }
  }

  if (weeks.isPending || older.isPending) return null;
  const weekList = (weeks.data ?? []).filter((w) => w.week_plan_days.length > 0);
  if (weekList.length === 0 && (older.data ?? []).length === 0) {
    return (
      <IonText color="medium">
        <p className="ion-text-center">
          {t(
            'Build a weekly plan in the Workouts tab, then follow it here – or use My workouts below.',
          )}
        </p>
      </IonText>
    );
  }
  return (
    <IonSelect
      fill="outline"
      label={current ? t('Change my plan') : t('Follow one of my plans')}
      labelPlacement="stacked"
      interface="action-sheet"
      interfaceOptions={{ header: t('Choose a plan') }}
      value={value}
      onIonChange={(e) => void change(String(e.detail.value))}
      style={{ margin: '8px 0 16px' }}
    >
      <IonSelectOption value={NO_PLAN}>{t('No plan')}</IonSelectOption>
      {weekList.map((w) => (
        <IonSelectOption key={w.id} value={`week:${w.id}`}>
          {w.name}
        </IonSelectOption>
      ))}
      {(older.data ?? []).map((p) => (
        <IonSelectOption key={p.id} value={`plan:${p.id}`}>
          {p.name} ({t('older plan')})
        </IonSelectOption>
      ))}
    </IonSelect>
  );
}
