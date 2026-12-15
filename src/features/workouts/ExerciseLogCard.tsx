import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonIcon,
  IonInput,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  useIonAlert,
  useIonToast,
} from '@ionic/react';
import { checkmarkCircle, closeCircleOutline, createOutline } from 'ionicons/icons';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { useAuth } from '../auth/useAuth';
import { useDeleteLog, useLogSet, useSetExerciseCategory, useUpdateLog } from './api';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  categoryOf,
  formatSet,
  heldSeconds,
  prescription,
  setKindOf,
  setKindsFor,
  type Category,
  type ExerciseSlot,
  type SetKind,
  type LogTarget,
  type LogType,
  type LogWithExercise,
} from './model';

const KIND_LABELS: Record<SetKind, string> = {
  minutes: 'Minutes',
  reps: 'Reps',
  hold: 'Hold',
  reps_hold: 'Reps + hold',
};
import './workouts.css';
import { useT } from '../../i18n/i18n';

/**
 * One exercise in a workout: what to do, last time's numbers as a guide, today's sets and a
 * set logger. Used for plan days, self workouts and quick logs – by the client, or by their
 * trainer for them (clientId + startedAt).
 */
export function ExerciseLogCard({
  slot: pe,
  target,
  today,
  logs,
  onLogged,
  clientId,
  startedAt,
}: {
  slot: ExerciseSlot;
  target: LogTarget;
  /** The day the sets belong to (the client's local date). */
  today: string;
  /** Whose workout this is (default: the signed-in person). */
  clientId?: string;
  /** When the workout was done, if not now (trainer logging afterwards). */
  startedAt?: Date;
  /** All of this person's logs for this exercise. */
  logs: LogWithExercise[];
  onLogged: () => void;
}) {
  const t = useT();
  // Today's sets count only for this workout; "last time" uses every log of the exercise.
  const mine = (l: LogWithExercise) =>
    target.source === 'self'
      ? l.source === 'self' && l.self_workout_id === target.selfWorkoutId
      : l.source === target.source;
  const { profile } = useAuth();
  const owner = clientId ?? profile?.id;
  const logSet = useLogSet(owner);
  const deleteLog = useDeleteLog(owner);
  const updateLog = useUpdateLog(owner);
  const [alert] = useIonAlert();
  // Each person can remove only the sets they logged (sets waiting offline have no logger yet).
  const canDelete = (l: LogWithExercise) =>
    'offline' in l || (l.logged_by ?? l.client_id) === profile?.id;
  const [toast] = useIonToast();
  const [showCues, setShowCues] = useState(false);
  // Trainers (and the admin) can move an exercise to another part while logging.
  const canChangePart = profile?.role === 'trainer' || profile?.role === 'admin';
  const setCategory = useSetExerciseCategory();
  const part = categoryOf(pe.exercises);

  async function changePart(category: Category) {
    if (category === part) return;
    try {
      await setCategory.mutateAsync({ exerciseId: pe.exercise_id, category });
      void toast({
        message: t('{name} is now under {part} – in every workout that uses it.', {
          name: pe.exercises.name,
          part: t(CATEGORY_LABELS[category]),
        }),
        duration: 2500,
        position: 'top',
      });
    } catch {
      void toast({
        message: t("Couldn't change the part – check your internet and try again."),
        duration: 3000,
        color: 'danger',
        position: 'top',
      });
    }
  }
  const type = pe.exercises.log_type as LogType;

  const todaySets = logs
    .filter((l) => l.performed_on === today && mine(l))
    .sort((a, b) => a.set_number - b.set_number);
  // Newest set on top, so the one just logged is always in view.
  const shownSets = [...todaySets].reverse();
  const lastDate = logs.find((l) => l.performed_on < today)?.performed_on;
  const lastSets = lastDate
    ? logs.filter((l) => l.performed_on === lastDate).sort((a, b) => a.set_number - b.set_number)
    : [];
  const nextSetNumber = (todaySets[todaySets.length - 1]?.set_number ?? 0) + 1;
  const done = todaySets.length >= pe.sets;

  // Suggest the previous set today, or the same set last time.
  const guide = todaySets[todaySets.length - 1] ?? lastSets[nextSetNumber - 1] ?? lastSets[0];
  const [kg, setKg] = useState('');
  const [reps, setReps] = useState('');
  const [mins, setMins] = useState('');
  const [hold, setHold] = useState('');
  const [machineKcal, setMachineKcal] = useState('');
  // Each set can be reps, a hold (seconds in position) or reps with a hold on each rep; timed
  // exercises also minutes. Starts like the previous set.
  const kinds = setKindsFor(type);
  const [kindChoice, setKind] = useState<SetKind>(() =>
    guide ? setKindOf(guide, type) : kinds[0]!,
  );
  const kind = kinds.includes(kindChoice) ? kindChoice : kinds[0]!;
  const timedMinutes = kind === 'minutes';
  const withReps = kind === 'reps' || kind === 'reps_hold';
  const withHold = kind === 'hold' || kind === 'reps_hold';
  // A set being changed (its values are in the boxes above).
  const [editing, setEditing] = useState<LogWithExercise | null>(null);
  const kgValue = editing ? kg : kg || (guide?.weight_kg?.toString() ?? '');
  const repsValue = editing ? reps : reps || (guide?.reps?.toString() ?? '');
  const minsValue = editing ? mins : mins || (guide?.duration_min?.toString() ?? '');
  const holdValue = editing ? hold : hold || (guide?.hold_seconds?.toString() ?? '');

  const n = (v: string) => (v.trim() === '' ? NaN : Number(v.replace(',', '.')));

  function badValues(r: {
    reps: number | null;
    weight_kg: number | null;
    duration_min: number | null;
    machine_kcal: number | null;
    hold_seconds: number | null;
  }) {
    return (
      (withReps && !(r.reps! >= (withHold ? 1 : 0) && r.reps! <= 500)) ||
      (withHold && !(r.hold_seconds! >= 1 && r.hold_seconds! <= 3600)) ||
      (type === 'weights' && !(r.weight_kg! >= 0 && r.weight_kg! <= 1000)) ||
      (timedMinutes && !(r.duration_min! > 0 && r.duration_min! <= 600)) ||
      (r.machine_kcal !== null && !(r.machine_kcal >= 0 && r.machine_kcal <= 3000))
    );
  }

  function warnBad() {
    void toast({
      message: timedMinutes
        ? t('Enter the minutes (and machine kcal 0–3,000 if you add it)')
        : kind === 'hold'
          ? t('Enter how many seconds were held (1–3,600)')
          : kind === 'reps_hold'
            ? t('Enter the reps and the seconds held on each rep')
            : type === 'weights'
              ? t('Enter the reps and kg')
              : t('Enter the reps'),
      duration: 2000,
      color: 'warning',
      position: 'top',
    });
  }

  function clearBoxes() {
    setKg('');
    setReps('');
    setMins('');
    setHold('');
    setMachineKcal('');
  }

  function startEdit(s: LogWithExercise) {
    setEditing(s);
    setKind(setKindOf(s, type));
    setKg(s.weight_kg?.toString() ?? '');
    setReps(s.reps?.toString() ?? '');
    setMins(s.duration_min?.toString() ?? '');
    setHold(s.hold_seconds?.toString() ?? '');
    setMachineKcal(s.machine_kcal?.toString() ?? '');
  }

  function cancelEdit() {
    setEditing(null);
    clearBoxes();
  }

  async function saveEdit() {
    if (!editing) return;
    const kcal = timedMinutes && machineKcal.trim() !== '' ? Math.round(n(machineKcal)) : null;
    const fields = {
      reps: withReps ? Math.round(n(repsValue)) : null,
      weight_kg: type === 'weights' ? n(kgValue) : null,
      duration_min: timedMinutes ? n(minsValue) : null,
      machine_kcal: kcal,
      hold_seconds: withHold ? Math.round(n(holdValue)) : null,
    };
    if (badValues(fields)) return warnBad();
    try {
      await updateLog.mutateAsync({ id: editing.id, fields });
      setEditing(null);
      clearBoxes();
      void toast({ message: t('Set updated'), duration: 1200, position: 'top' });
    } catch {
      void toast({
        message: t("Couldn't change the set – check your internet and try again."),
        duration: 3000,
        color: 'danger',
        position: 'top',
      });
    }
  }

  function confirmDelete(s: LogWithExercise) {
    void alert({
      header: t('Remove set {n}?', { n: s.set_number }),
      message: formatSet(s, type),
      buttons: [
        { text: t('Cancel'), role: 'cancel' },
        {
          text: t('Remove'),
          role: 'destructive',
          handler: () => {
            if (editing?.id === s.id) cancelEdit();
            deleteLog.mutate(s.id);
          },
        },
      ],
    });
  }

  async function log() {
    const repsN = withReps ? Math.round(n(repsValue)) : null;
    const holdN = withHold ? Math.round(n(holdValue)) : null;
    const minutes = timedMinutes
      ? n(minsValue)
      : heldSeconds({ reps: repsN, hold_seconds: holdN }) / 60;
    // Saved as the time the set ended – used to check whether a watch was worn then.
    const performedAt = startedAt
      ? new Date(startedAt.getTime() + (Number.isFinite(minutes) ? minutes : 0) * 60000)
      : new Date();
    const kcal = !timedMinutes || machineKcal.trim() === '' ? null : Math.round(n(machineKcal));
    const row = {
      performed_on: today,
      performed_at: performedAt.toISOString(),
      machine_kcal: kcal,
      ...(target.source === 'plan'
        ? { source: 'plan' as const, plan_day_id: target.planDayId }
        : target.source === 'self'
          ? { source: 'self' as const, self_workout_id: target.selfWorkoutId }
          : { source: 'trainer' as const }),
      exercise_id: pe.exercise_id,
      set_number: nextSetNumber,
      reps: repsN,
      weight_kg: type === 'weights' ? n(kgValue) : null,
      duration_min: timedMinutes ? n(minsValue) : null,
      hold_seconds: holdN,
    };
    if (badValues(row)) return warnBad();
    try {
      const result = await logSet.mutateAsync({ row, exercise: pe.exercises });
      if (result === 'offline') {
        void toast({
          message: t('Saved offline – will sync when you’re back online'),
          duration: 2500,
          position: 'top',
        });
      }
      clearBoxes();
      onLogged();
    } catch {
      void toast({
        message: t("Couldn't save the set – check your internet and try again."),
        duration: 3000,
        color: 'danger',
        position: 'top',
      });
    }
  }

  return (
    <IonCard className="workout-card">
      <IonCardHeader>
        <IonCardTitle>
          {pe.exercises.name}{' '}
          {done && <IonIcon icon={checkmarkCircle} color="success" aria-label={t('Done')} />}
        </IonCardTitle>
        <IonCardSubtitle>{prescription(pe)}</IonCardSubtitle>
      </IonCardHeader>
      <IonCardContent>
        {canChangePart && (
          <IonSelect
            className="workout-part-select"
            label={t('Part')}
            interface="action-sheet"
            interfaceOptions={{ header: t('Move {name} to', { name: pe.exercises.name }) }}
            value={part}
            disabled={setCategory.isPending}
            onIonChange={(e) => void changePart(e.detail.value as Category)}
          >
            {CATEGORIES.map((c) => (
              <IonSelectOption key={c} value={c}>
                {t(CATEGORY_LABELS[c])}
              </IonSelectOption>
            ))}
          </IonSelect>
        )}
        {pe.notes && <p style={{ marginTop: 0 }}>{pe.notes}</p>}
        {(pe.exercises.cues || pe.exercises.demo_url) && (
          <div>
            {pe.exercises.cues && (
              <IonButton size="small" fill="clear" onClick={() => setShowCues((s) => !s)}>
                {showCues ? t('Hide tips') : t('How to do it')}
              </IonButton>
            )}
            {pe.exercises.demo_url && (
              <IonButton
                size="small"
                fill="clear"
                href={pe.exercises.demo_url}
                target="_blank"
                rel="noopener"
              >
                {t('Watch demo')}
              </IonButton>
            )}
            {showCues && <p className="workout-cues">{pe.exercises.cues}</p>}
          </div>
        )}
        {lastDate && (
          <p className="workout-muted">
            {t('Last time (')}
            {formatDate(lastDate)}): {lastSets.map((s) => formatSet(s, type)).join(' · ')}
          </p>
        )}

        <IonSegment
          className="workout-count-by"
          value={kind}
          onIonChange={(e) => setKind(e.detail.value as SetKind)}
        >
          {kinds.map((k) => (
            <IonSegmentButton key={k} value={k}>
              <IonLabel>{t(KIND_LABELS[k])}</IonLabel>
            </IonSegmentButton>
          ))}
        </IonSegment>
        {editing && (
          <p className="workout-editing">{t('Changing set {n}', { n: editing.set_number })}</p>
        )}
        <div className="workout-log-row">
          {type === 'weights' && (
            <IonInput
              fill="outline"
              label={t('kg')}
              labelPlacement="stacked"
              type="number"
              inputmode="decimal"
              value={kgValue}
              onIonInput={(e) => setKg(String(e.detail.value ?? ''))}
            />
          )}
          {withReps && (
            <IonInput
              fill="outline"
              label={t('Reps')}
              labelPlacement="stacked"
              type="number"
              inputmode="numeric"
              value={repsValue}
              onIonInput={(e) => setReps(String(e.detail.value ?? ''))}
            />
          )}
          {kind === 'hold' && (
            <IonInput
              fill="outline"
              label={t('Seconds held')}
              labelPlacement="stacked"
              type="number"
              inputmode="numeric"
              value={holdValue}
              onIonInput={(e) => setHold(String(e.detail.value ?? ''))}
            />
          )}
          {timedMinutes && (
            <IonInput
              fill="outline"
              label={t('Minutes')}
              labelPlacement="stacked"
              type="number"
              inputmode="decimal"
              value={minsValue}
              onIonInput={(e) => setMins(String(e.detail.value ?? ''))}
            />
          )}
          {editing ? (
            <IonButton disabled={updateLog.isPending} onClick={() => void saveEdit()}>
              {t('Save')}
            </IonButton>
          ) : (
            <IonButton disabled={logSet.isPending} onClick={() => void log()}>
              {t('Log set')} {nextSetNumber}
            </IonButton>
          )}
        </div>
        {kind === 'reps_hold' && (
          <IonInput
            className="workout-machine-kcal"
            fill="outline"
            label={t('Seconds held on each rep')}
            labelPlacement="stacked"
            type="number"
            inputmode="numeric"
            placeholder={t('e.g. 5')}
            value={holdValue}
            onIonInput={(e) => setHold(String(e.detail.value ?? ''))}
          />
        )}
        {timedMinutes && (
          <IonInput
            className="workout-machine-kcal"
            fill="outline"
            label={t('Machine kcal (optional)')}
            labelPlacement="stacked"
            type="number"
            inputmode="numeric"
            placeholder={t('From the machine or app')}
            value={machineKcal}
            onIonInput={(e) => setMachineKcal(String(e.detail.value ?? ''))}
          />
        )}
        {editing && (
          <IonButton size="small" fill="clear" color="medium" onClick={cancelEdit}>
            {t('Cancel change')}
          </IonButton>
        )}

        {done && (
          <p className="workout-done">
            {t('All')} {pe.sets} {t('sets done – extra sets are fine too.')}
          </p>
        )}
        {shownSets.length > 0 && (
          <ul className="workout-sets">
            {shownSets.map((s) => (
              <li key={s.id} className={editing?.id === s.id ? 'workout-set-editing' : undefined}>
                <span>
                  {t('Set')} {s.set_number}: <strong>{formatSet(s, type)}</strong>
                  {s.logged_by && s.logged_by !== s.client_id && owner === profile?.id && (
                    <span className="workout-muted"> {t('· by trainer')}</span>
                  )}
                  {'offline' in s && <span className="offline-badge"> {t('waiting to sync')}</span>}
                </span>
                {canDelete(s) && (
                  <span className="workout-set-actions">
                    {!('offline' in s) && (
                      <IonButton
                        fill="clear"
                        size="small"
                        color="medium"
                        aria-label={t('Change set {n}', { n: s.set_number })}
                        onClick={() => startEdit(s)}
                      >
                        <IonIcon icon={createOutline} />
                      </IonButton>
                    )}
                    <IonButton
                      fill="clear"
                      size="small"
                      color="medium"
                      aria-label={t('Remove set {n}', { n: s.set_number })}
                      onClick={() => confirmDelete(s)}
                    >
                      <IonIcon icon={closeCircleOutline} />
                    </IonButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </IonCardContent>
    </IonCard>
  );
}
