import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTitle,
  IonToolbar,
  useIonToast,
} from '@ionic/react';
import { addCircleOutline } from 'ionicons/icons';
import { useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { useExercises, useSaveExercise } from './api';
import { ExerciseForm, type ExerciseInput } from './ExerciseForm';
import type { Exercise, Place } from './model';
import { homeFriendly } from './library';
import { MUSCLE_GROUPS, MUSCLE_LABELS, muscleNames } from './muscles';
import { useT } from '../../i18n/i18n';

type PlaceFilter = 'all' | 'home' | 'gym';
const ANY = 'any';

/** Modal list of exercises to add to a workout, filtered by place and muscle. */
export function ExercisePicker({
  isOpen,
  trainerId,
  place,
  onPick,
  onClose,
}: {
  isOpen: boolean;
  /**
   * Only shared exercises and this trainer's own can go into their plans. Leave it out for
   * a client: they only see the shared library and their trainer's exercises anyway.
   */
  trainerId?: string;
  /** Where the workout is done: 'home' starts with home-friendly exercises only. */
  place?: Place;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      {isOpen && (
        <Picker
          trainerId={trainerId}
          initialPlace={place === 'home' ? 'home' : 'all'}
          onPick={onPick}
          onClose={onClose}
          title={t('Add exercise')}
        />
      )}
    </IonModal>
  );
}

function Picker({
  trainerId,
  initialPlace,
  onPick,
  onClose,
  title,
}: {
  trainerId?: string;
  initialPlace: PlaceFilter;
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
  title: string;
}) {
  const t = useT();
  const { profile } = useAuth();
  const exercises = useExercises();
  const save = useSaveExercise();
  const [toast] = useIonToast();
  const [creating, setCreating] = useState(false);
  // Only a trainer adding to their own workouts can add a new exercise (it becomes theirs).
  const canCreate = profile?.role === 'trainer' && !!trainerId && trainerId === profile.id;
  const [search, setSearch] = useState('');
  const [where, setWhere] = useState<PlaceFilter>(initialPlace);
  const [muscle, setMuscle] = useState<string>(ANY);
  const term = search.trim().toLowerCase();
  const shown = (exercises.data ?? []).filter(
    (ex) =>
      (!trainerId || ex.trainer_id === null || ex.trainer_id === trainerId) &&
      (where === 'all' || (where === 'home' ? homeFriendly(ex) : ex.place !== 'home')) &&
      (muscle === ANY ||
        ex.primary_muscles.includes(muscle) ||
        ex.secondary_muscles.includes(muscle) ||
        (muscle === 'other' && ex.primary_muscles.length === 0)) &&
      (!term ||
        [ex.name, ex.muscle_group, ex.equipment].some((v) => v?.toLowerCase().includes(term))),
  );

  return (
    <>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{title}</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onClose}>{t('Close')}</IonButton>
          </IonButtons>
        </IonToolbar>
        <IonToolbar>
          <IonSearchbar
            value={search}
            onIonInput={(e) => setSearch(String(e.detail.value ?? ''))}
            placeholder={t('Search exercises')}
            debounce={100}
          />
        </IonToolbar>
        <IonToolbar>
          <IonSegment value={where} onIonChange={(e) => setWhere(e.detail.value as PlaceFilter)}>
            <IonSegmentButton value="all">
              <IonLabel>{t('All')}</IonLabel>
            </IonSegmentButton>
            <IonSegmentButton value="home">
              <IonLabel>{t('Home')}</IonLabel>
            </IonSegmentButton>
            <IonSegmentButton value="gym">
              <IonLabel>{t('Gym')}</IonLabel>
            </IonSegmentButton>
          </IonSegment>
        </IonToolbar>
        <IonToolbar>
          <IonSelect
            aria-label={t('Muscle')}
            interface="action-sheet"
            interfaceOptions={{ header: t('Muscle') }}
            value={muscle}
            onIonChange={(e) => setMuscle(String(e.detail.value))}
            style={{ paddingInline: 16 }}
          >
            <IonSelectOption value={ANY}>{t('Any muscle')}</IonSelectOption>
            {MUSCLE_GROUPS.flatMap((g) => g.keys).map((k) => (
              <IonSelectOption key={k} value={k}>
                {t(MUSCLE_LABELS[k])}
              </IonSelectOption>
            ))}
            <IonSelectOption value="other">{t('Cardio, yoga and other')}</IonSelectOption>
          </IonSelect>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList>
          {shown.map((ex) => (
            <IonItem key={ex.id} button onClick={() => onPick(ex)}>
              <IonLabel className="ion-text-wrap">
                <h2>{ex.name}</h2>
                <p>
                  {[muscleNames(ex.primary_muscles, t) || ex.muscle_group, ex.equipment]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </IonLabel>
              {ex.place === 'gym' && (
                <IonBadge slot="end" color="medium">
                  {t('Gym')}
                </IonBadge>
              )}
            </IonItem>
          ))}
          {shown.length === 0 && (
            <p className="ion-padding ion-text-center workout-muted">{t('No exercises match.')}</p>
          )}
        </IonList>
        {canCreate && (
          <div className="picker-add-new">
            <IonText color="medium">
              <p className="workout-note">{t('Not in the list?')}</p>
            </IonText>
            <IonButton fill="outline" onClick={() => setCreating(true)}>
              <IonIcon icon={addCircleOutline} slot="start" />
              {search.trim()
                ? t('Add "{name}" as a new exercise', { name: search.trim() })
                : t('Add a new exercise')}
            </IonButton>
          </div>
        )}
        <IonModal isOpen={creating} onDidDismiss={() => setCreating(false)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle>{t('New exercise')}</IonTitle>
              <IonButtons slot="end">
                <IonButton onClick={() => setCreating(false)}>{t('Close')}</IonButton>
              </IonButtons>
            </IonToolbar>
          </IonHeader>
          <IonContent className="ion-padding">
            {creating && (
              <ExerciseForm
                initialName={search.trim()}
                busy={save.isPending}
                submitLabel={t('Save to my library and add')}
                onSubmit={(input) => void createAndPick(input)}
              />
            )}
          </IonContent>
        </IonModal>
      </IonContent>
    </>
  );

  async function createAndPick(input: ExerciseInput) {
    if (!canCreate) return;
    try {
      const saved = await save.mutateAsync({ ...input, trainer_id: trainerId });
      setCreating(false);
      void toast({ message: t('Added to your library'), duration: 1500, position: 'top' });
      onPick(saved);
    } catch {
      void toast({
        message: t('Could not save'),
        duration: 2500,
        color: 'danger',
        position: 'top',
      });
    }
  }
}
