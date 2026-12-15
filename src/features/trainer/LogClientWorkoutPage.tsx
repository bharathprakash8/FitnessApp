import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonLabel,
  IonPage,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonRouter,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { add } from 'ionicons/icons';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { formatDate } from '../../lib/dates';
import { useAuth } from '../auth/useAuth';
import { useProfileById } from '../profile/api';
import { useActivePlan, useExercises, useSetCategory, useWorkoutLogs } from '../workouts/api';
import { CategorySections } from '../workouts/CategorySections';
import { ExerciseLogCard } from '../workouts/ExerciseLogCard';
import { ExercisePicker } from '../workouts/ExercisePicker';
import {
  lastChosenCategory,
  type Category,
  type Exercise,
  type ExerciseSlot,
  type LogWithExercise,
} from '../workouts/model';
import { cachedClient } from './api';
import './trainer.css';
import { useT } from '../../i18n/i18n';

const OTHER = 'other';

/** "2026-10-21T18:30" in the browser's own time, for <input type="datetime-local">. */
function localInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const isFuture = (d: Date) => d.getTime() > Date.now() + 5 * 60000;

/**
 * Start time when opening a day: now for today; for an earlier day the time the trainer
 * logged that day (so changes keep the same time), else 7 am.
 */
function startFor(on: string | null, logs: LogWithExercise[], trainerId: string | undefined) {
  const now = new Date();
  if (!on || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return localInputValue(now);
  const first = logs
    .filter((l) => l.performed_on === on && l.logged_by === trainerId && l.performed_at)
    .map((l) => new Date(l.performed_at!))
    .sort((a, b) => a.getTime() - b.getTime())[0];
  const value = first ? localInputValue(first) : `${on}T07:00`;
  return value.slice(0, 10) === on && new Date(value) <= now ? value : localInputValue(now);
}

/** The plan day the trainer logged on that date, if they used the plan. */
function planDayFor(on: string, logs: LogWithExercise[], trainerId: string | undefined) {
  const l = logs.find(
    (x) =>
      x.performed_on === on && x.logged_by === trainerId && x.source === 'plan' && x.plan_day_id,
  );
  return l ? l.plan_day_id! : OTHER;
}

const quickSlot = (ex: Exercise): ExerciseSlot => ({
  id: ex.id,
  exercise_id: ex.id,
  sets: 3,
  reps: null,
  rest_seconds: 60,
  notes: null,
  exercises: ex,
});

/**
 * Trainer → client → Workouts → "Log a workout": the trainer logs sets for the client
 * (e.g. an in-person session, or a client without a watch). Sets show as "Logged by trainer";
 * only the trainer can change or delete them. The time is used to avoid double counting
 * with the client's watch.
 */
export function LogClientWorkoutPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { profile: me } = useAuth();
  const qc = useQueryClient();
  const router = useIonRouter();
  const client = useProfileById(id, cachedClient(qc, me?.id, id));
  const active = useActivePlan(id);
  const logs = useWorkoutLogs(id);
  const exercises = useExercises();
  // "?on=2026-12-07" opens an earlier day to change or remove what was logged.
  const on = new URLSearchParams(useLocation().search).get('on');
  // Worked out once the logs are in (the page shows a spinner until then).
  const [whenInput, setWhen] = useState<string | null>(null);
  const [dayInput, setDayId] = useState<string>();
  const when = whenInput ?? startFor(on, logs.data ?? [], me?.id);
  const dayId = dayInput ?? (on && logs.data ? planDayFor(on, logs.data, me?.id) : undefined);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // Types the trainer changed on this page; otherwise the type he chose last time for that
  // exercise, else the exercise's own.
  const [chosen, setChosen] = useState<Record<string, Category>>({});
  const setCategory = useSetCategory(id);
  const categoryFor = (ex: Exercise): Category =>
    chosen[ex.id] ?? lastChosenCategory(logs.data ?? [], ex, me?.id);

  const tz = client.data?.timezone ?? 'Asia/Kolkata';
  const startedAt = new Date(when);
  const validTime = !Number.isNaN(startedAt.getTime());
  const day = validTime ? new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(startedAt) : '';
  const planDays = active.data?.plan.plan_days ?? [];
  const choice = dayId ?? planDays[0]?.id ?? OTHER;
  const planDay = planDays.find((d) => d.id === choice);

  const slots = planDay ? planDay.plan_exercises : otherSlots();

  // Newest on top: exercises just picked (not logged yet), then the ones logged outside the
  // plan that day, the most recently logged first.
  function otherSlots(): ExerciseSlot[] {
    const ids = [
      ...new Set([
        ...[...picked].reverse(),
        ...(logs.data ?? [])
          .filter((l) => l.performed_on === day && l.source === 'trainer')
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((l) => l.exercise_id),
      ]),
    ];
    const byId = new Map((exercises.data ?? []).map((ex) => [ex.id, ex]));
    return ids.flatMap((exId) => {
      const ex = byId.get(exId);
      return ex ? [quickSlot(ex)] : [];
    });
  }

  const loading = client.isPending || active.isPending || logs.isPending || exercises.isPending;
  const name = client.data?.full_name || client.data?.email || 'client';
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref={`/trainer/clients/${id}`} />
          </IonButtons>
          <IonTitle>{t('Log workout')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        {loading ? (
          <div className="ion-text-center">
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <>
            <IonCard className="trainer-card">
              <IonCardContent>
                <p className="trainer-note" style={{ marginTop: 0 }}>
                  {t('For')} <strong>{name}</strong>
                  {t('. Shown to them as “Logged by trainer”.')}
                </p>
                <IonInput
                  fill="outline"
                  type="datetime-local"
                  label={t('When did the workout start?')}
                  labelPlacement="stacked"
                  value={when}
                  max={localInputValue(new Date())}
                  onIonInput={(e) => setWhen(String(e.detail.value ?? ''))}
                />
                {validTime && (
                  <p className="trainer-note">
                    {t('Counts for')} {formatDate(day, tz)}
                    {browserTz !== tz ? ` (their time zone, ${tz})` : ''}
                    {t(
                      '. If they wore a watch then, the watch’s calories are used and this isn’t counted twice.',
                    )}
                  </p>
                )}
                <IonSegment
                  value={choice === OTHER ? OTHER : 'plan'}
                  onIonChange={(e) => setDayId(e.detail.value === OTHER ? OTHER : planDays[0]?.id)}
                  style={{ marginTop: 8 }}
                >
                  <IonSegmentButton value="plan" disabled={planDays.length === 0}>
                    <IonLabel>{t('Their plan')}</IonLabel>
                  </IonSegmentButton>
                  <IonSegmentButton value={OTHER}>
                    <IonLabel>{t('Other')}</IonLabel>
                  </IonSegmentButton>
                </IonSegment>
                {planDay && (
                  <IonSelect
                    fill="outline"
                    label={t('Plan day')}
                    labelPlacement="stacked"
                    interface="action-sheet"
                    value={choice}
                    onIonChange={(e) => setDayId(String(e.detail.value))}
                    style={{ marginTop: 12 }}
                  >
                    {planDays.map((d) => (
                      <IonSelectOption key={d.id} value={d.id}>
                        {t('Day')} {d.day_index}: {d.title}
                      </IonSelectOption>
                    ))}
                  </IonSelect>
                )}
              </IonCardContent>
            </IonCard>

            {!validTime || isFuture(startedAt) ? (
              <IonText color="warning">
                <p>{t('Pick a time that isn’t in the future.')}</p>
              </IonText>
            ) : (
              <>
                {!planDay && slots.length === 0 && (
                  <IonText color="medium">
                    <p>{t('Add the exercises they did and log the sets.')}</p>
                  </IonText>
                )}
                {!planDay && (
                  <IonButton expand="block" fill="outline" onClick={() => setPicking(true)}>
                    <IonIcon slot="start" icon={add} />
                    {t('Add exercise')}
                  </IonButton>
                )}
                <CategorySections
                  items={slots}
                  exerciseOf={(slot) => ({ category: categoryFor(slot.exercises) })}
                  render={(slot) => (
                    <ExerciseLogCard
                      key={`${day}:${slot.id}`}
                      slot={slot}
                      target={
                        planDay ? { source: 'plan', planDayId: planDay.id } : { source: 'trainer' }
                      }
                      today={day}
                      clientId={id}
                      startedAt={startedAt}
                      logs={(logs.data ?? []).filter((l) => l.exercise_id === slot.exercise_id)}
                      onLogged={() => undefined}
                      category={categoryFor(slot.exercises)}
                      onCategoryChange={(category, setIds) => {
                        setChosen((c) => ({ ...c, [slot.exercise_id]: category }));
                        // Sets already logged for this exercise on this day move with it.
                        if (setIds.length > 0) {
                          setCategory.mutate({
                            ids: setIds,
                            category:
                              category === (slot.exercises.category ?? 'workout') ? null : category,
                          });
                        }
                      }}
                    />
                  )}
                />
                <IonButton expand="block" onClick={() => router.goBack()}>
                  {t('Done')}
                </IonButton>
              </>
            )}
          </>
        )}
        <ExercisePicker
          isOpen={picking}
          trainerId={me?.id}
          onClose={() => setPicking(false)}
          onPick={(ex) => {
            setPicked((p) => (p.includes(ex.id) ? p : [...p, ex.id]));
            setPicking(false);
          }}
        />
      </IonContent>
    </IonPage>
  );
}
