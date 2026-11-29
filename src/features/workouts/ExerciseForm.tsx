import {
  IonButton,
  IonInput,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTextarea,
} from '@ionic/react';
import { useState, type FormEvent } from 'react';

import type { Exercise, LogType, Place } from './model';
import { MUSCLE_GROUPS, MUSCLE_LABELS } from './muscles';
import { useT } from '../../i18n/i18n';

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
}

/** Add or edit an exercise. */
export function ExerciseForm({
  exercise,
  busy,
  onSubmit,
}: {
  exercise?: Exercise;
  busy: boolean;
  onSubmit: (input: ExerciseInput) => void;
}) {
  const t = useT();
  const [name, setName] = useState(exercise?.name ?? '');
  const [muscle, setMuscle] = useState(exercise?.muscle_group ?? '');
  const [equipment, setEquipment] = useState(exercise?.equipment ?? '');
  const [logType, setLogType] = useState<LogType>((exercise?.log_type as LogType) ?? 'weights');
  const [demo, setDemo] = useState(exercise?.demo_url ?? '');
  const [cues, setCues] = useState(exercise?.cues ?? '');
  const [primary, setPrimary] = useState<string[]>(exercise?.primary_muscles ?? []);
  const [secondary, setSecondary] = useState<string[]>(exercise?.secondary_muscles ?? []);
  const [place, setPlace] = useState<Place>((exercise?.place as Place) ?? 'both');
  const [error, setError] = useState<string | null>(null);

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
      <MuscleSelect
        label={t('Main muscles')}
        value={primary}
        onChange={setPrimary}
      />
      <MuscleSelect
        label={t('Helper muscles (count half)')}
        value={secondary}
        onChange={setSecondary}
      />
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
        {busy ? t('Saving…') : t('Save exercise')}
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
