import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonLabel,
  IonPage,
  IonSpinner,
  IonText,
  IonTextarea,
  IonTitle,
  IonToolbar,
  useIonActionSheet,
  useIonAlert,
  useIonRouter,
  useIonToast,
} from '@ionic/react';
import { add, closeCircle } from 'ionicons/icons';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { useT } from '../../i18n/i18n';
import { useAuth } from '../auth/useAuth';
import { useMyClients } from '../trainer/api';
import { AssignWeekModal } from './AssignWeekModal';
import { WEEKDAYS, WEEKDAY_LONG, type WeekPlanFull } from './model';
import { MusclePreview } from './MuscleMap';
import { emptyLoad, MUSCLE_KEYS, plannedLoad } from './muscles';
import { PLACE_LABEL, topMuscles } from './library';
import {
  templateApi,
  useLibraryMutation,
  useTemplates,
  useWeekPlan,
  useWeekPlanClients,
  weekPlanApi,
} from './weeklyApi';
import './workouts.css';

/** Trainer: Mon..Sun, a workout (or two) for each day; days without one are rest days. */
export function WeekPlanEditorPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const week = useWeekPlan(id);
  const { profile } = useAuth();
  useTemplates(profile?.id);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/trainer/plans" />
          </IonButtons>
          <IonTitle>{week.data?.name ?? t('Weekly plan')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="workout-page">
          {week.isPending ? (
            <div className="ion-text-center">
              <IonSpinner name="crescent" />
            </div>
          ) : !week.data ? (
            <IonText color="medium">
              <p className="ion-text-center">{t('This weekly plan no longer exists.')}</p>
            </IonText>
          ) : (
            <Editor week={week.data} />
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}

function Editor({ week }: { week: WeekPlanFull }) {
  const t = useT();
  const { profile } = useAuth();
  const templates = useTemplates(profile?.id);
  const followers = useWeekPlanClients(week.id);
  const clients = useMyClients(profile?.id);
  const router = useIonRouter();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();
  const [sheet] = useIonActionSheet();
  const [assigning, setAssigning] = useState(false);
  const mutate = useLibraryMutation((fn: () => Promise<void>) => fn());
  const run = (fn: () => Promise<void>, after?: () => void) =>
    mutate.mutate(fn, {
      onSuccess: after,
      onError: (err) =>
        void toast({
          message:
            err instanceof Error && /Up to 3/.test(err.message)
              ? t('Up to 3 workouts per day')
              : t('Could not save. Try again.'),
          duration: 2500,
          color: 'danger',
        }),
    });

  const weekLoad = emptyLoad();
  for (const d of week.week_plan_days) {
    const l = plannedLoad(d.workout_templates.workout_template_exercises);
    for (const k of MUSCLE_KEYS) weekLoad[k] += l[k];
  }
  const restDays = WEEKDAYS.filter((wd) => !week.week_plan_days.some((d) => d.weekday === wd));

  function addWorkout(weekday: number) {
    const list = templates.data ?? [];
    const onDay = week.week_plan_days.filter((d) => d.weekday === weekday);
    const order = onDay.length ? Math.max(...onDay.map((d) => d.sort_order)) + 1 : 0;
    const createNew = () =>
      void alert({
        header: t('New workout'),
        inputs: [
          { name: 'v', placeholder: t('e.g. Chest & triceps'), attributes: { maxlength: 60 } },
        ],
        buttons: [
          { text: t('Cancel'), role: 'cancel' },
          {
            text: t('Create'),
            handler: (data: { v?: string }) => {
              const name = (data.v ?? '').trim();
              if (!name || !profile) return false;
              let newId = '';
              run(
                async () => {
                  newId = await templateApi.create(profile.id, name, 'gym');
                  await weekPlanApi.addDay(week.id, weekday, newId, order);
                },
                () => router.push(`/trainer/workouts/${newId}`),
              );
              return true;
            },
          },
        ],
      });
    void sheet({
      header: t('Workout for {day}', { day: t(WEEKDAY_LONG[weekday]!) }),
      buttons: [
        ...list.map((tpl) => ({
          text: `${tpl.name} · ${t(PLACE_LABEL[tpl.place as keyof typeof PLACE_LABEL])}${
            topMuscles(tpl, t, 2) ? ` (${topMuscles(tpl, t, 2)})` : ''
          }`,
          handler: () => run(() => weekPlanApi.addDay(week.id, weekday, tpl.id, order)),
        })),
        { text: t('+ Create a new workout'), handler: createNew },
        { text: t('Cancel'), role: 'cancel' },
      ],
    });
  }

  function menu() {
    if (!profile) return;
    void sheet({
      header: week.name,
      buttons: [
        {
          text: t('Duplicate weekly plan'),
          handler: () => {
            let newId = '';
            run(
              async () => {
                newId = await weekPlanApi.duplicate(week, profile.id);
              },
              () => router.push(`/trainer/weeks/${newId}`, 'forward', 'replace'),
            );
          },
        },
        {
          text: t('Delete weekly plan'),
          role: 'destructive',
          handler: () =>
            void alert({
              header: t('Delete this weekly plan?'),
              message: t('Clients who follow it keep their own copy and their logged workouts.'),
              buttons: [
                { text: t('Cancel'), role: 'cancel' },
                {
                  text: t('Delete'),
                  role: 'destructive',
                  handler: () =>
                    run(
                      () => weekPlanApi.remove(week.id),
                      () => router.push('/trainer/plans', 'back'),
                    ),
                },
              ],
            }),
        },
        { text: t('Cancel'), role: 'cancel' },
      ],
    });
  }

  const names = new Map(
    (clients.data ?? []).map((c) => [c.profile.id, c.profile.full_name || c.profile.email]),
  );
  const following = (followers.data ?? []).map((id) =>
    id === profile?.id ? t('You') : (names.get(id) ?? t('Someone')),
  );

  return (
    <>
      <Details
        key={`${week.name}|${week.description}`}
        week={week}
        onSave={(f) => run(() => weekPlanApi.update(week.id, f))}
      />

      <div className="week-days">
        {WEEKDAYS.map((wd) => {
          const days = week.week_plan_days.filter((d) => d.weekday === wd);
          return (
            <div key={wd} className="week-day-row">
              <div className="week-day-name">{t(WEEKDAY_LONG[wd]!)}</div>
              <div className="week-day-items">
                {days.length === 0 && <span className="workout-muted">{t('Rest')}</span>}
                {days.map((d) => (
                  <IonChip key={d.id} outline className="week-chip">
                    <IonLabel onClick={() => router.push(`/trainer/workouts/${d.template_id}`)}>
                      {d.workout_templates.name}
                    </IonLabel>
                    <IonIcon
                      icon={closeCircle}
                      aria-label={t('Remove')}
                      onClick={() => run(() => weekPlanApi.removeDay(d.id))}
                    />
                  </IonChip>
                ))}
                {days.length < 3 && (
                  <IonButton
                    size="small"
                    fill="clear"
                    disabled={mutate.isPending || templates.isPending}
                    onClick={() => addWorkout(wd)}
                    aria-label={t('Add a workout on {day}', { day: t(WEEKDAY_LONG[wd]!) })}
                  >
                    <IonIcon slot="icon-only" icon={add} />
                  </IonButton>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="workout-muted">
        {restDays.length === 7
          ? t('Tap + next to a day to add a workout.')
          : t('{n} rest days', { n: restDays.length })}
      </p>

      <IonButton
        expand="block"
        disabled={week.week_plan_days.length === 0}
        onClick={() => setAssigning(true)}
        style={{ marginTop: 12 }}
      >
        {t('Assign to clients')}
      </IonButton>
      {following.length > 0 && (
        <p className="workout-muted">
          {t('Following it now: {names}', { names: following.join(', ') })}
        </p>
      )}

      {week.week_plan_days.length > 0 && (
        <IonCard className="workout-card">
          <IonCardHeader>
            <IonCardSubtitle>{t('Muscles over the week')}</IonCardSubtitle>
          </IonCardHeader>
          <IonCardContent>
            <MusclePreview load={weekLoad} />
            <MissingMuscles load={weekLoad} />
          </IonCardContent>
        </IonCard>
      )}

      <IonButton expand="block" fill="outline" onClick={menu} style={{ marginTop: 12 }}>
        {t('More')}
      </IonButton>

      <AssignWeekModal week={week} isOpen={assigning} onClose={() => setAssigning(false)} />
    </>
  );
}

/** Big muscle groups the week doesn't train at all. */
function MissingMuscles({ load }: { load: Record<string, number> }) {
  const t = useT();
  const groups: [string, string[]][] = [
    ['Chest', ['chest']],
    ['Back', ['lats', 'upper_back']],
    ['Shoulders', ['front_delts', 'side_delts', 'rear_delts']],
    ['Legs', ['quads', 'hamstrings', 'glutes']],
    ['Core', ['abs', 'obliques']],
  ];
  const missing = groups.filter(([, keys]) => keys.every((k) => !load[k])).map(([n]) => t(n));
  if (!missing.length) return null;
  return (
    <p className="workout-rest" style={{ marginBottom: 0 }}>
      {t('Not trained this week: {names}', { names: missing.join(', ') })}
    </p>
  );
}

function Details({
  week,
  onSave,
}: {
  week: WeekPlanFull;
  onSave: (fields: { name: string; description: string | null }) => void;
}) {
  const t = useT();
  const [name, setName] = useState(week.name);
  const [description, setDescription] = useState(week.description ?? '');
  const dirty = name.trim() !== week.name || description.trim() !== (week.description ?? '');
  return (
    <div className="workout-form" style={{ marginBottom: 12 }}>
      <IonInput
        fill="outline"
        label={t('Plan name')}
        labelPlacement="floating"
        maxlength={80}
        value={name}
        onIonInput={(e) => setName(String(e.detail.value ?? ''))}
      />
      <IonTextarea
        fill="outline"
        label={t('Description (optional)')}
        labelPlacement="floating"
        autoGrow
        maxlength={1000}
        value={description}
        onIonInput={(e) => setDescription(String(e.detail.value ?? ''))}
      />
      {dirty && name.trim() && (
        <IonButton
          size="small"
          onClick={() => onSave({ name: name.trim(), description: description.trim() || null })}
        >
          {t('Save name and description')}
        </IonButton>
      )}
    </div>
  );
}
