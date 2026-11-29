import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonPage,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonText,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonToast,
} from '@ionic/react';
import { add } from 'ionicons/icons';
import { useState } from 'react';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { useAuth } from '../auth/useAuth';
import { useArchiveExercise, useExercises, useSaveExercise } from './api';
import { ExerciseForm, type ExerciseInput } from './ExerciseForm';
import type { Exercise } from './model';
import { muscleNames } from './muscles';
import './workouts.css';
import { useT } from '../../i18n/i18n';

type Filter = 'all' | 'mine' | 'shared';

/**
 * Exercise library. Trainers see shared + their own and edit only their own.
 * Admins see everything and edit the shared library.
 */
export function ExerciseLibraryPage() {
  const t = useT();
  const { profile } = useAuth();
  const exercises = useExercises();
  const save = useSaveExercise();
  const archive = useArchiveExercise();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Exercise | 'new' | null>(null);

  const isAdmin = profile?.role === 'admin';
  const canEdit = (ex: Exercise) =>
    isAdmin ? ex.trainer_id === null : ex.trainer_id === profile?.id;

  const term = search.trim().toLowerCase();
  const shown = (exercises.data ?? []).filter(
    (ex) =>
      (filter === 'all' ||
        (filter === 'shared' ? ex.trainer_id === null : ex.trainer_id === profile?.id)) &&
      (!term ||
        [ex.name, ex.muscle_group, ex.equipment, muscleNames(ex.primary_muscles)].some((v) =>
          v?.toLowerCase().includes(term),
        )),
  );

  async function submit(input: ExerciseInput) {
    if (!profile) return;
    try {
      if (editing === 'new') {
        // Admins add to the shared library; trainers add their own.
        await save.mutateAsync({ ...input, trainer_id: isAdmin ? null : profile.id });
      } else if (editing) {
        await save.mutateAsync({ ...input, id: editing.id });
      }
      setEditing(null);
      void toast({ message: t('Exercise saved'), duration: 1500, position: 'top' });
    } catch {
      void toast({
        message: t('Could not save'),
        duration: 2500,
        color: 'danger',
        position: 'top',
      });
    }
  }

  function remove(ex: Exercise) {
    void alert({
      header: t('Remove exercise?'),
      message: `${ex.name} will be hidden from the library. Plans and logs that already use it keep it.`,
      buttons: [
        { text: t('Cancel'), role: 'cancel' },
        {
          text: t('Remove'),
          role: 'destructive',
          handler: () => {
            archive.mutate(ex.id, {
              onSuccess: () => setEditing(null),
            });
          },
        },
      ],
    });
  }

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref={isAdmin ? '/admin' : '/trainer/plans'} />
          </IonButtons>
          <IonTitle>{t('Exercise library')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <IonToolbar>
          <IonSearchbar
            value={search}
            onIonInput={(e) => setSearch(String(e.detail.value ?? ''))}
            placeholder={t('Search exercises')}
            debounce={150}
          />
        </IonToolbar>
        {!isAdmin && (
          <IonToolbar>
            <IonSegment value={filter} onIonChange={(e) => setFilter(e.detail.value as Filter)}>
              <IonSegmentButton value="all">
                <IonLabel>{t('All')}</IonLabel>
              </IonSegmentButton>
              <IonSegmentButton value="mine">
                <IonLabel>{t('Mine')}</IonLabel>
              </IonSegmentButton>
              <IonSegmentButton value="shared">
                <IonLabel>{t('Shared')}</IonLabel>
              </IonSegmentButton>
            </IonSegment>
          </IonToolbar>
        )}
        <SyncStatusBar />
      </IonHeader>
      <IonContent>
        {exercises.isPending ? (
          <div className="ion-padding ion-text-center">
            <IonSpinner name="crescent" />
          </div>
        ) : shown.length === 0 ? (
          <IonText color="medium">
            <p className="ion-padding ion-text-center">{t('No exercises match.')}</p>
          </IonText>
        ) : (
          <IonList>
            {shown.map((ex) => (
              <IonItem key={ex.id} button detail onClick={() => setEditing(ex)}>
                <IonLabel className="ion-text-wrap">
                  <h2>{ex.name}</h2>
                  <p>
                    {[muscleNames(ex.primary_muscles, t) || ex.muscle_group, ex.equipment]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </IonLabel>
                {ex.place === 'gym' && (
                  <IonBadge slot="end" color="light">
                    {t('Gym')}
                  </IonBadge>
                )}
                {ex.trainer_id !== null && (
                  <IonBadge slot="end" color={ex.trainer_id === profile?.id ? 'primary' : 'medium'}>
                    {ex.trainer_id === profile?.id ? t('Mine') : t('Trainer')}
                  </IonBadge>
                )}
              </IonItem>
            ))}
          </IonList>
        )}
        <IonFab slot="fixed" vertical="bottom" horizontal="end">
          <IonFabButton onClick={() => setEditing('new')} aria-label={t('Add exercise')}>
            <IonIcon icon={add} />
          </IonFabButton>
        </IonFab>

        <IonModal isOpen={editing !== null} onDidDismiss={() => setEditing(null)}>
          <IonHeader>
            <IonToolbar>
              <IonTitle>
                {editing === 'new' ? t('New exercise') : editing ? editing.name : ''}
              </IonTitle>
              <IonButtons slot="end">
                <IonButton onClick={() => setEditing(null)}>{t('Close')}</IonButton>
              </IonButtons>
            </IonToolbar>
          </IonHeader>
          <IonContent className="ion-padding">
            {editing === 'new' || (editing && canEdit(editing)) ? (
              <>
                <ExerciseForm
                  key={editing === 'new' ? 'new' : editing.id}
                  exercise={editing === 'new' ? undefined : editing}
                  busy={save.isPending}
                  onSubmit={(input) => void submit(input)}
                />
                {editing !== 'new' && (
                  <IonButton
                    expand="block"
                    fill="clear"
                    color="danger"
                    style={{ marginTop: 12 }}
                    onClick={() => remove(editing)}
                  >
                    {t('Remove from library')}
                  </IonButton>
                )}
              </>
            ) : editing ? (
              <ExerciseDetails exercise={editing} />
            ) : null}
          </IonContent>
        </IonModal>
      </IonContent>
    </IonPage>
  );
}

/** Read-only view (shared exercises for trainers). */
export function ExerciseDetails({ exercise }: { exercise: Exercise }) {
  const t = useT();
  return (
    <div className="workout-page">
      <p className="workout-muted">
        {[exercise.muscle_group, exercise.equipment].filter(Boolean).join(' · ')}
      </p>
      {exercise.primary_muscles.length > 0 && (
        <p className="workout-muted">
          {t('Main muscles')}: {muscleNames(exercise.primary_muscles, t)}
          {exercise.secondary_muscles.length > 0 &&
            ` · ${t('helpers')}: ${muscleNames(exercise.secondary_muscles, t)}`}
        </p>
      )}
      <p className="workout-muted">
        {exercise.place === 'gym'
          ? t('Gym only')
          : exercise.place === 'home'
            ? t('Home')
            : t('Gym or home')}
      </p>
      {exercise.cues && <p className="workout-cues">{exercise.cues}</p>}
      {exercise.demo_url && (
        <IonButton fill="outline" href={exercise.demo_url} target="_blank" rel="noopener">
          {t('Watch demo')}
        </IonButton>
      )}
      {exercise.trainer_id === null && (
        <p className="workout-muted">{t('Shared library exercise – the admin can edit it.')}</p>
      )}
    </div>
  );
}
