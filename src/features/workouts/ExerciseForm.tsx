import {
  IonButton,
  IonIcon,
  IonInput,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonText,
  IonTextarea,
} from '@ionic/react';
import { sparklesOutline } from 'ionicons/icons';
import { useState, type FormEvent } from 'react';

import { exerciseKey, fetchExerciseDraft, useExercises } from './api';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  categoryOf,
  type Category,
  type Exercise,
  type LogType,
  type Place,
} from './model';
import { MUSCLE_GROUPS, MUSCLE_LABELS } from './muscles';
import { useT } from '../../i18n/i18n';

type AiState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'filled'; note: string }
  | { kind: 'unknown'; note: string }
  | { kind: 'error'; message: string };

export interface ExerciseInput {
  name: string;
  muscle_group: string | null;
  equipment: string | null;
  log_type: LogType;
  demo_url: string | null;
  cues: string | null;
  primary_muscles: string[];
  secondary_muscles: string[];
  place: Place;
  category: Category;
}

/**
 * Add or edit an exercise. For a new exercise, "Fill details with AI" looks the name up and
 * fills every field; the trainer checks and changes anything before saving.
 */
export function ExerciseForm({
  exercise,
  initialName,
  busy,
  submitLabel,
  onSubmit,
}: {
  exercise?: Exercise;
  /** Name to start with, e.g. what the trainer searched for in the picker. */
  initialName?: string;
  busy: boolean;
  submitLabel?: string;
  onSubmit: (input: ExerciseInput) => void;
}) {
  const t = useT();
  const library = useExercises();
  const [name, setName] = useState(exercise?.name ?? initialName ?? '');
  const [ai, setAi] = useState<AiState>({ kind: 'idle' });
  const [muscle, setMuscle] = useState(exercise?.muscle_group ?? '');
  const [equipment, setEquipment] = useState(exercise?.equipment ?? '');
  const [logType, setLogType] = useState<LogType>((exercise?.log_type as LogType) ?? 'weights');
  const [demo, setDemo] = useState(exercise?.demo_url ?? '');
  const [cues, setCues] = useState(exercise?.cues ?? '');
  const [primary, setPrimary] = useState<string[]>(exercise?.primary_muscles ?? []);
  const [secondary, setSecondary] = useState<string[]>(exercise?.secondary_muscles ?? []);
  const [place, setPlace] = useState<Place>((exercise?.place as Place) ?? 'both');
  const [category, setCategory] = useState<Category>(categoryOf(exercise));
  const [error, setError] = useState<string | null>(null);

  // Same name already in the library (shared or this trainer's)? Warn before adding it twice.
  const key = exerciseKey(name);
  const duplicate =
    !exercise && key.length >= 3
      ? (library.data ?? []).find((ex) => exerciseKey(ex.name) === key)
      : undefined;

  async function fillWithAi() {
    const typed = name.trim();
    if (typed.length < 2) return setError(t('Type the exercise name first.'));
    setError(null);
    setAi({ kind: 'loading' });
    try {
      const d = await fetchExerciseDraft(typed);
      if (!d.recognised) {
        setAi({ kind: 'unknown', note: d.note });
        return;
      }
      setName(d.name);
      setMuscle(d.muscle_group);
      setEquipment(d.equipment);
      setLogType(d.log_type);
      setPlace(d.place);
      setCategory(d.category);
      setCues(d.cues);
      setPrimary(d.primary_muscles);
      setSecondary(d.secondary_muscles);
      setAi({ kind: 'filled', note: d.note });
    } catch (e) {
      setAi({
        kind: 'error',
        message: e instanceof Error ? e.message : t('Could not reach the AI. Please try again.'),
      });
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const url = demo.trim();
    if (!name.trim()) return setError('Please enter a name.');
    if (primary.length > 6 || secondary.length > 8) {
      return setError('Up to 6 main and 8 helper muscles.');
    }
    if (url && !/^https:\/\/\S+$/.test(url)) {
      return setError('The demo link must start with https:// (e.g. a YouTube link).');
    }
    setError(null);
    onSubmit({
      name: name.trim(),
      muscle_group: muscle.trim() || null,
      equipment: equipment.trim() || null,
      log_type: logType,
      demo_url: url || null,
      cues: cues.trim() || null,
      primary_muscles: primary,
      secondary_muscles: secondary.filter((m) => !primary.includes(m)),
      place,
      category,
    });
  }

  return (
    <form className="workout-form" onSubmit={submit} noValidate>
      <IonInput
        fill="outline"
        label={t('Name')}
        labelPlacement="floating"
        maxlength={80}
        value={name}
        onIonInput={(e) => setName(String(e.detail.value ?? ''))}
      />
      {duplicate && (
        <div className="exercise-ai-note" role="status">
          {t('Already in the library as "{name}". You can use that one instead.', {
            name: duplicate.name,
          })}
        </div>
      )}
      {!exercise && (
        <div className="exercise-ai">
          <IonButton
            fill="outline"
            expand="block"
            onClick={() => void fillWithAi()}
            disabled={ai.kind === 'loading' || name.trim().length < 2}
          >
            {ai.kind === 'loading' ? (
              <>
                <IonSpinner name="dots" slot="start" />
                {t('Looking it up…')}
              </>
            ) : (
              <>
                <IonIcon icon={sparklesOutline} slot="start" />
                {ai.kind === 'filled' ? t('Ask AI again') : t('Fill details with AI')}
              </>
            )}
          </IonButton>
          {ai.kind === 'idle' && (
            <p className="workout-note workout-muted">
              {t('Type the name, then let the AI fill in muscles, equipment and form cues.')}
            </p>
          )}
          {ai.kind === 'filled' && (
            <div className="exercise-ai-note" role="status">
              <strong>{t('Filled in by AI – estimate.')}</strong>{' '}
              {t('Check every field and change anything that is not right, then save.')}
              {ai.note && <span> {ai.note}</span>}
            </div>
          )}
          {ai.kind === 'unknown' && (
            <IonText color="danger" role="alert">
              <p className="workout-note">
                {t(
                  'The AI did not recognise this as an exercise. Check the spelling, or fill in the details yourself.',
                )}
              </p>
            </IonText>
          )}
          {ai.kind === 'error' && (
            <IonText color="danger" role="alert">
              <p className="workout-note">{ai.message}</p>
            </IonText>
          )}
        </div>
      )}
      <div className="workout-row">
        <IonInput
          fill="outline"
          label={t('Muscle group')}
          labelPlacement="floating"
          maxlength={40}
          value={muscle}
          onIonInput={(e) => setMuscle(String(e.detail.value ?? ''))}
        />
        <IonInput
          fill="outline"
          label={t('Equipment')}
          labelPlacement="floating"
          maxlength={40}
          value={equipment}
          onIonInput={(e) => setEquipment(String(e.detail.value ?? ''))}
        />
      </div>
      <MuscleSelect label={t('Main muscles')} value={primary} onChange={setPrimary} />
      <MuscleSelect
        label={t('Helper muscles (count half)')}
        value={secondary}
        onChange={setSecondary}
      />
      <div>
        <IonText color="medium">
          <p className="workout-label">{t('Part of the session')}</p>
        </IonText>
        <IonSegment value={category} onIonChange={(e) => setCategory(e.detail.value as Category)}>
          {CATEGORIES.map((c) => (
            <IonSegmentButton key={c} value={c}>
              <IonLabel>{t(CATEGORY_LABELS[c])}</IonLabel>
            </IonSegmentButton>
          ))}
        </IonSegment>
      </div>
      <div>
        <IonText color="medium">
          <p className="workout-label">{t('Where can it be done?')}</p>
        </IonText>
        <IonSegment value={place} onIonChange={(e) => setPlace(e.detail.value as Place)}>
          <IonSegmentButton value="gym">
            <IonLabel>{t('Gym only')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="both">
            <IonLabel>{t('Gym or home')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="home">
            <IonLabel>{t('Home')}</IonLabel>
          </IonSegmentButton>
        </IonSegment>
        <IonText color="medium">
          <p className="workout-note" style={{ marginTop: 4, fontSize: '0.8rem' }}>
            {t('Home = dumbbells, resistance band, stepper or bodyweight.')}
          </p>
        </IonText>
      </div>
      <div>
        <IonText color="medium">
          <p className="workout-label">{t('What the client logs')}</p>
        </IonText>
        <IonSegment value={logType} onIonChange={(e) => setLogType(e.detail.value as LogType)}>
          <IonSegmentButton value="weights">
            <IonLabel>{t('kg × reps')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="bodyweight">
            <IonLabel>{t('Reps')}</IonLabel>
          </IonSegmentButton>
          <IonSegmentButton value="timed">
            <IonLabel>{t('Minutes')}</IonLabel>
          </IonSegmentButton>
        </IonSegment>
      </div>
      <IonInput
        fill="outline"
        label={t('Demo video link (optional)')}
        labelPlacement="floating"
        type="url"
        inputmode="url"
        placeholder={t('https://')}
        value={demo}
        onIonInput={(e) => setDemo(String(e.detail.value ?? ''))}
      />
      <IonTextarea
        fill="outline"
        label={t('Form cues')}
        labelPlacement="floating"
        autoGrow
        maxlength={1000}
        value={cues}
        onIonInput={(e) => setCues(String(e.detail.value ?? ''))}
      />
      {error && (
        <IonText color="danger" role="alert">
          <p className="workout-note">{error}</p>
        </IonText>
      )}
      <IonButton type="submit" expand="block" disabled={busy}>
        {busy ? t('Saving…') : (submitLabel ?? t('Save exercise'))}
      </IonButton>
    </form>
  );
}

function MuscleSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const t = useT();
  return (
    <IonSelect
      fill="outline"
      label={label}
      labelPlacement="stacked"
      multiple
      placeholder={t('None')}
      interfaceOptions={{ header: label }}
      value={value}
      onIonChange={(e) => onChange((e.detail.value as string[] | null) ?? [])}
    >
      {MUSCLE_GROUPS.flatMap((g) => g.keys).map((k) => (
        <IonSelectOption key={k} value={k}>
          {t(MUSCLE_LABELS[k])}
        </IonSelectOption>
      ))}
    </IonSelect>
  );
}
