import {
  IonBackButton,
  IonBadge,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonSegment,
  IonSegmentButton,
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
import { add, arrowDown, arrowUp } from 'ionicons/icons';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { useT } from '../../i18n/i18n';
import { useAuth } from '../auth/useAuth';
import { useExercises } from './api';
import { ExercisePicker } from './ExercisePicker';
import { homeFriendly, PLACE_LABEL } from './library';
import {
  prescription,
  type Place,
  type TemplateExerciseFull,
  type WorkoutTemplateFull,
} from './model';
import { MusclePreview } from './MuscleMap';
import { muscleNames, plannedLoad } from './muscles';
import { PlanExerciseEditor, type PlanExerciseFields } from './PlanExerciseEditor';
import { templateApi, useLibraryMutation, useTemplate } from './weeklyApi';
import './workouts.css';

/** Trainer: build one workout (a group of exercises) for the library. */
export function WorkoutTemplateEditorPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const template = useTemplate(id);
  useExercises();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonButtons slot="start">
            <IonBackButton defaultHref="/trainer/plans" />
          </IonButtons>
          <IonTitle>{template.data?.name ?? t('Workout')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        <div className="workout-page">
          {template.isPending ? (
            <div className="ion-text-center">
              <IonSpinner name="crescent" />
            </div>
          ) : !template.data ? (
            <IonText color="medium">
              <p className="ion-text-center">{t('This workout no longer exists.')}</p>
            </IonText>
          ) : (
            <Editor template={template.data} />
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}

function Editor({ template }: { template: WorkoutTemplateFull }) {
  const t = useT();
  const { profile } = useAuth();
  const router = useIonRouter();
  const [alert] = useIonAlert();
  const [toast] = useIonToast();
  const [sheet] = useIonActionSheet();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<TemplateExerciseFull | null>(null);
  const mutate = useLibraryMutation((fn: () => Promise<void>) => fn());
  const run = (fn: () => Promise<void>, after?: () => void) =>
    mutate.mutate(fn, {
      onSuccess: after,
      onError: (err) =>
        void toast({
          message:
            err instanceof Error && /up to 30/.test(err.message)
              ? t('A workout can have up to 30 exercises')
              : t('Could not save. Try again.'),
          duration: 2500,
          color: 'danger',
        }),
    });

  const items = template.workout_template_exercises;
  const place = template.place as Place;
  const gymOnly = place === 'home' ? items.filter((x) => !homeFriendly(x.exercises)) : [];

  function move(i: number, dir: -1 | 1) {
    const a = items[i];
    if (!a || !items[i + dir]) return;
    const order = items.map((x) => x.id);
    order.splice(i, 1);
    order.splice(i + dir, 0, a.id);
    run(async () => {
      for (const [idx, xid] of order.entries())
        await templateApi.updateExercise(xid, { sort_order: idx });
    });
  }

  function menu() {
    if (!profile) return;
    void sheet({
      header: template.name,
      buttons: [
        {
          text: t('Duplicate workout'),
          handler: () => {
            let newId = '';
            run(
              async () => {
                newId = await templateApi.duplicate(template, profile.id);
              },
              () => router.push(`/trainer/workouts/${newId}`, 'forward', 'replace'),
            );
          },
        },
        {
          text: t('Delete workout'),
          role: 'destructive',
          handler: () =>
            void alert({
              header: t('Delete this workout?'),
              message: t(
                'It is also removed from your weekly plans. Clients who already have it in their plan keep their copy.',
              ),
              buttons: [
                { text: t('Cancel'), role: 'cancel' },
                {
                  text: t('Delete'),
                  role: 'destructive',
                  handler: () =>
                    run(
                      () => templateApi.remove(template.id),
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

  return (
    <>
      <Details
        key={`${template.name}|${template.notes}`}
        template={template}
        onSave={(f) => run(() => templateApi.update(template.id, f))}
      />

      <div style={{ margin: '14px 0 6px' }}>
        <IonText color="medium">
          <p className="workout-label">{t('Where is it done?')}</p>
        </IonText>
        <IonSegment
          value={place}
          onIonChange={(e) => {
            const v = e.detail.value as Place;
            if (v !== place) run(() => templateApi.update(template.id, { place: v }));
          }}
        >
          {(['gym', 'home', 'both'] as Place[]).map((p) => (
            <IonSegmentButton key={p} value={p}>
              <IonLabel>{t(PLACE_LABEL[p])}</IonLabel>
            </IonSegmentButton>
          ))}
        </IonSegment>
      </div>

      {gymOnly.length > 0 && (
        <p className="workout-rest">
          {t('Needs gym equipment: {names}', {
            names: gymOnly.map((x) => x.exercises.name).join(', '),
          })}
        </p>
      )}

      <IonCard className="workout-card">
        <IonCardHeader>
          <IonCardSubtitle>{t('Exercises')}</IonCardSubtitle>
        </IonCardHeader>
        <IonCardContent>
          {items.length === 0 && <p className="workout-muted">{t('No exercises yet.')}</p>}
          <IonList lines="full">
            {items.map((x, j) => (
              <IonItem key={x.id} button detail={false} onClick={() => setEditing(x)}>
                <IonLabel className="ion-text-wrap">
                  <h3>
                    {x.exercises.name}{' '}
                    {place === 'home' && !homeFriendly(x.exercises) && (
                      <IonBadge color="warning">{t('Gym')}</IonBadge>
                    )}
                  </h3>
                  <p>{prescription(x)}</p>
                  {x.exercises.primary_muscles.length > 0 && (
                    <p>{muscleNames(x.exercises.primary_muscles, t)}</p>
                  )}
                  {x.notes && <p>{x.notes}</p>}
                </IonLabel>
                <IonButtons slot="end">
                  <IonButton
                    aria-label={t('Move up')}
                    disabled={j === 0 || mutate.isPending}
                    onClick={(e) => {
                      e.stopPropagation();
                      move(j, -1);
                    }}
                  >
                    <IonIcon icon={arrowUp} />
                  </IonButton>
                  <IonButton
                    aria-label={t('Move down')}
                    disabled={j === items.length - 1 || mutate.isPending}
                    onClick={(e) => {
                      e.stopPropagation();
                      move(j, 1);
                    }}
                  >
                    <IonIcon icon={arrowDown} />
                  </IonButton>
                </IonButtons>
              </IonItem>
            ))}
          </IonList>
          <IonButton fill="clear" size="small" onClick={() => setPicking(true)}>
            <IonIcon slot="start" icon={add} />
            {t('Add exercise')}
          </IonButton>
        </IonCardContent>
      </IonCard>

      {items.length > 0 && (
        <IonCard className="workout-card">
          <IonCardHeader>
            <IonCardSubtitle>{t('Muscles this workout works')}</IonCardSubtitle>
          </IonCardHeader>
          <IonCardContent>
            <MusclePreview load={plannedLoad(items)} />
          </IonCardContent>
        </IonCard>
      )}

      <IonButton expand="block" fill="outline" onClick={menu} style={{ marginTop: 12 }}>
        {t('More')}
      </IonButton>

      <ExercisePicker
        isOpen={picking}
        trainerId={template.trainer_id}
        place={place}
        onClose={() => setPicking(false)}
        onPick={(ex) => {
          setPicking(false);
          const nextOrder = items.length ? Math.max(...items.map((p) => p.sort_order)) + 1 : 0;
          run(() =>
            templateApi.addExercise({
              template_id: template.id,
              exercise_id: ex.id,
              sort_order: nextOrder,
              sets: 3,
              reps: ex.log_type === 'timed' ? '30 s' : '12',
              rest_seconds: 60,
            }),
          );
        }}
      />

      <PlanExerciseEditor
        item={editing}
        busy={mutate.isPending}
        removeLabel={t('Remove from this workout')}
        onClose={() => setEditing(null)}
        onSave={(fields: PlanExerciseFields) => {
          const x = editing;
          if (x)
            run(
              () => templateApi.updateExercise(x.id, fields),
              () => setEditing(null),
            );
        }}
        onRemove={() => {
          const x = editing;
          if (x)
            run(
              () => templateApi.removeExercise(x.id),
              () => setEditing(null),
            );
        }}
      />
    </>
  );
}

function Details({
  template,
  onSave,
}: {
  template: WorkoutTemplateFull;
  onSave: (fields: { name: string; notes: string | null }) => void;
}) {
  const t = useT();
  const [name, setName] = useState(template.name);
  const [notes, setNotes] = useState(template.notes ?? '');
  const dirty = name.trim() !== template.name || notes.trim() !== (template.notes ?? '');
  return (
    <div className="workout-form">
      <IonInput
        fill="outline"
        label={t('Workout name')}
        labelPlacement="floating"
        maxlength={60}
        value={name}
        onIonInput={(e) => setName(String(e.detail.value ?? ''))}
      />
      <IonTextarea
        fill="outline"
        label={t('Notes for the client (optional)')}
        labelPlacement="floating"
        autoGrow
        maxlength={500}
        value={notes}
        onIonInput={(e) => setNotes(String(e.detail.value ?? ''))}
      />
      {dirty && name.trim() && (
        <IonButton
          size="small"
          onClick={() => onSave({ name: name.trim(), notes: notes.trim() || null })}
        >
          {t('Save name and notes')}
        </IonButton>
      )}
    </div>
  );
}
