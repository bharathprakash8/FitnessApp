import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTitle,
  IonToolbar,
  useIonToast,
} from '@ionic/react';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { useT } from '../../i18n/i18n';
import { useToday } from '../../lib/clock';
import type { Profile } from '../auth/roles';
import { useAuth } from '../auth/useAuth';
import { useMyClients } from '../trainer/api';
import { homeFriendly, setupText } from './library';
import { addDays, weekdayOf, type WeekPlanFull } from './model';
import { useAssignWeekPlan, useWeekPlanClients } from './weeklyApi';

/** Give chosen clients their own copy of a weekly plan, from a start date, for N weeks. */
export function AssignWeekModal({
  week,
  isOpen,
  onClose,
}: {
  week: WeekPlanFull;
  isOpen: boolean;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{t('Assign weekly plan')}</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={onClose}>{t('Close')}</IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent className="ion-padding">
        {isOpen && <Picker week={week} onDone={onClose} />}
      </IonContent>
    </IonModal>
  );
}

function Picker({ week, onDone }: { week: WeekPlanFull; onDone: () => void }) {
  const t = useT();
  const { profile } = useAuth();
  const clients = useMyClients(profile?.id);
  const following = useWeekPlanClients(week.id);
  const assign = useAssignWeekPlan();
  const [toast] = useIonToast();
  const today = useToday(profile?.timezone);
  const nextMonday = addDays(today, 8 - weekdayOf(today));
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [start, setStart] = useState(weekdayOf(today) === 1 ? today : nextMonday);
  const [weeks, setWeeks] = useState<string>('none');

  if (clients.isPending || following.isPending || !profile) return null;
  const people: Profile[] = [
    ...(clients.data ?? []).filter((c) => c.profile.is_active).map((c) => c.profile),
  ];
  const needsGym = week.week_plan_days.some((d) =>
    d.workout_templates.workout_template_exercises.some((x) => !homeFriendly(x.exercises)),
  );
  const current = new Set(following.data ?? []);

  function toggle(id: string, on: boolean) {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    setChosen(next);
  }

  async function save() {
    try {
      await assign.mutateAsync({
        weekPlanId: week.id,
        clientIds: [...chosen],
        startDate: start,
        weeks: weeks === 'none' ? null : Number(weeks),
      });
      void toast({ message: t('Weekly plan assigned'), duration: 1800, position: 'top' });
      onDone();
    } catch {
      void toast({
        message: t('Could not assign. Try again.'),
        duration: 2500,
        color: 'danger',
        position: 'top',
      });
    }
  }

  const row = (p: Profile, name: string) => {
    const setup = setupText(p, t);
    const warn = needsGym && p.training_place === 'home';
    return (
      <IonItem key={p.id}>
        <IonCheckbox
          justify="space-between"
          checked={chosen.has(p.id)}
          onIonChange={(e) => toggle(p.id, e.detail.checked)}
        >
          <IonLabel className="ion-text-wrap">
            {name}
            {(setup || current.has(p.id) || warn) && (
              <p>
                {[setup, current.has(p.id) ? t('on this plan now') : null]
                  .filter(Boolean)
                  .join(' · ')}
                {warn && (
                  <IonText color="warning">
                    {' '}
                    · {t('trains at home – this plan has gym exercises')}
                  </IonText>
                )}
              </p>
            )}
          </IonLabel>
        </IonCheckbox>
      </IonItem>
    );
  };

  return (
    <>
      <IonText color="medium">
        <p className="workout-note">
          {t(
            'Each person gets their own copy, which you can change for them later. It replaces their current plan; their history is kept.',
          )}
        </p>
      </IonText>
      <IonList>
        {people.map((p) => row(p, p.full_name || p.email))}
        {row(profile, t('Me (My fitness)'))}
      </IonList>
      <div className="workout-form" style={{ marginTop: 12 }}>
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
          <IonSelectOption value={addDays(nextMonday, 7)}>
            {t('Monday after')} ({formatDate(addDays(nextMonday, 7))})
          </IonSelectOption>
        </IonSelect>
        <IonSelect
          fill="outline"
          label={t('For how long')}
          labelPlacement="stacked"
          interface="action-sheet"
          value={weeks}
          onIonChange={(e) => setWeeks(String(e.detail.value))}
        >
          <IonSelectOption value="none">{t('Until I change it')}</IonSelectOption>
          {[2, 4, 6, 8, 12].map((n) => (
            <IonSelectOption key={n} value={String(n)}>
              {t('{n} weeks', { n })}
            </IonSelectOption>
          ))}
        </IonSelect>
        <IonButton
          expand="block"
          disabled={chosen.size === 0 || assign.isPending}
          onClick={() => void save()}
        >
          {assign.isPending
            ? t('Saving…')
            : chosen.size === 0
              ? t('Pick people above')
              : t('Assign to {n}', { n: chosen.size })}
        </IonButton>
      </div>
    </>
  );
}
