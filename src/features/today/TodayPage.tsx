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
  IonPage,
  IonRefresher,
  IonRefresherContent,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/react';
import { barbell, camera, chevronForward, flag, restaurant } from 'ionicons/icons';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { AppTabBar } from '../../components/AppTabBar';
import { CLIENT_TABS } from '../../components/tabs';
import { DEFAULT_TIMEZONE } from '../../lib/dates';
import { BurnCard } from '../activity/BurnCard';
import { useAuth } from '../auth/useAuth';
import { useMealsOn } from '../food/api';
import { DayProgress } from '../food/DayProgress';
import { mealTotals, mealTypeForHour, type MealType } from '../food/model';
import { useMyTrainer } from '../profile/api';
import { currentTarget, upcomingTarget, useTargets } from '../targets/api';
import { TargetsCard } from '../targets/TargetsCard';
import { TodayWorkoutCard } from '../workouts/TodayWorkoutCard';
import { WaterCard } from '../progress/WaterCard';
import { NextSessionCard } from '../sessions/NextSessionCard';
import { LatestSummaryCard } from '../summaries/MySummariesPage';
import { InstallCard } from './InstallCard';
import { CoachCard } from '../coach/CoachCard';
import './today.css';
import { dateLocale, tr, useT } from '../../i18n/i18n';
import { useToday } from '../../lib/clock';

function greeting(timeZone = DEFAULT_TIMEZONE): string {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(
      new Date(),
    ),
  );
  return h < 12 ? tr('Good morning') : h < 17 ? tr('Good afternoon') : tr('Good evening');
}

/** The meal that's due now, in the person's own time zone. */
function mealNow(timeZone = DEFAULT_TIMEZONE): MealType {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(
      new Date(),
    ),
  );
  return mealTypeForHour(h);
}

const MEAL_NOW: Record<MealType, string> = {
  breakfast: 'Breakfast time',
  lunch: 'Lunch time',
  snack: 'Snack time',
  dinner: 'Dinner time',
};

/**
 * Client home: food vs targets, calories burnt and net balance, today's workout.
 * Trainers see the same page as "My fitness" for their own training.
 * One IonPage whose content changes – swapping whole pages leaves Ionic pages invisible.
 */
export function TodayPage() {
  const { profile } = useAuth();
  const isTrainer = profile?.role === 'trainer';
  const needsSetup = isTrainer && !profile?.onboarded_at;
  const t = useT();

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonTitle>{isTrainer ? t('My fitness') : t('Today')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        {needsSetup ? <TrainerSetupCard /> : <TodayContent />}
      </IonContent>
      <IonFooter>
        <AppTabBar tabs={CLIENT_TABS} selected="today" />
      </IonFooter>
    </IonPage>
  );
}

function TodayContent() {
  const { profile } = useAuth();
  const isTrainer = profile?.role === 'trainer';
  const tz = profile?.timezone ?? DEFAULT_TIMEZONE;
  const today = useToday(tz);
  const targets = useTargets(profile?.id);
  const meals = useMealsOn(profile?.id, today);
  const trainer = useMyTrainer(isTrainer ? undefined : profile?.id);
  const firstName = (profile?.full_name || '').split(' ')[0];
  const t = useT();
  const trainerName = trainer.data?.full_name || t('Your trainer');
  const target = currentTarget(targets.data, tz);

  return (
    <>
      <IonRefresher
        slot="fixed"
        onIonRefresh={(e) =>
          void Promise.all([targets.refetch(), meals.refetch()]).finally(() => e.detail.complete())
        }
      >
        <IonRefresherContent />
      </IonRefresher>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <p className="today-date">
          {new Intl.DateTimeFormat(dateLocale(), {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: tz,
          }).format(new Date())}
        </p>
        <h2 className="today-greeting">
          {greeting(tz)}
          {firstName ? `, ${firstName}` : ''}
        </h2>
        {isTrainer && (
          <div className="today-links">
            <IonButton fill="outline" size="small" routerLink="/food">
              <IonIcon slot="start" icon={restaurant} />
              {t('Food log')}
            </IonButton>
            <IonButton fill="outline" size="small" routerLink="/workouts">
              <IonIcon slot="start" icon={barbell} />
              {t('Workouts')}
            </IonButton>
            <IonButton fill="outline" size="small" routerLink="/trainer/my-targets">
              <IonIcon slot="start" icon={flag} />
              {t('My targets')}
            </IonButton>
          </div>
        )}
        <InstallCard />
        {profile && !isTrainer && <CoachCard profile={profile} />}
        {targets.isPending || meals.isPending ? (
          <div className="ion-text-center">
            <IonSpinner name="crescent" />
          </div>
        ) : (
          <>
            <IonCard style={{ marginInline: 0 }}>
              <IonCardHeader>
                <IonCardSubtitle>{t('Food today')}</IonCardSubtitle>
              </IonCardHeader>
              <IonCardContent>
                <DayProgress totals={mealTotals(meals.data ?? [])} target={target} />
              </IonCardContent>
            </IonCard>
            <IonButton
              expand="block"
              className="today-cta"
              routerLink="/food/new/photo"
              aria-label={t('How much should I eat?')}
            >
              <span className="today-cta-inner">
                <IonIcon icon={camera} className="today-cta-icon" aria-hidden="true" />
                <span className="today-cta-text">
                  <span className="today-cta-small">{t(MEAL_NOW[mealNow(tz)])}</span>
                  <span className="today-cta-big">{t('How much should I eat?')}</span>
                </span>
                <IonIcon icon={chevronForward} aria-hidden="true" />
              </span>
            </IonButton>
            <IonButton
              expand="block"
              fill="clear"
              size="small"
              className="today-type"
              routerLink="/food/new/text"
            >
              {t('Or type what you ate')}
            </IonButton>
            {profile && (
              <BurnCard
                client={profile}
                day={today}
                eatenKcal={mealTotals(meals.data ?? []).calories}
                editable
              />
            )}
            {!target && (
              <TargetsCard
                target={null}
                upcoming={upcomingTarget(targets.data, tz)}
                emptyText={
                  isTrainer
                    ? t('Set your targets with “My targets” above.')
                    : t("{name} hasn't set your targets yet.", { name: trainerName })
                }
              />
            )}
          </>
        )}
        {profile && !isTrainer && <LatestSummaryCard profile={profile} />}
        {profile && !isTrainer && <NextSessionCard profile={profile} />}
        {profile && <TodayWorkoutCard profile={profile} />}
        {profile && <WaterCard profile={profile} />}
      </div>
    </>
  );
}

/** A trainer who hasn't set up "My fitness" yet. */
function TrainerSetupCard() {
  const t = useT();
  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <IonCard style={{ marginInline: 0 }}>
        <IonCardHeader>
          <IonCardTitle>{t('Track your own fitness')}</IonCardTitle>
        </IonCardHeader>
        <IonCardContent>
          <p>
            {t(
              'Log your meals (photo or text), workouts and calories burnt – just like your clients. Only you and the admin can see it.',
            )}
          </p>
          <IonButton expand="block" style={{ marginTop: 12 }} routerLink="/onboarding">
            {t('Set up My fitness (2 minutes)')}
          </IonButton>
        </IonCardContent>
      </IonCard>
    </div>
  );
}
