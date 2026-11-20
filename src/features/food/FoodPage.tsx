import {
  IonButtons,
  IonButton,
  IonCard,
  IonCardContent,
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
import { camera, chevronBack, chevronForward, create, text } from 'ionicons/icons';

import { RefreshButton, SyncStatusBar } from '../../components/RefreshButton';
import { AppTabBar } from '../../components/AppTabBar';
import { CLIENT_TABS } from '../../components/tabs';
import { DEFAULT_TIMEZONE, formatDate } from '../../lib/dates';
import { useAuth } from '../auth/useAuth';
import { currentTarget, useTargets } from '../targets/api';
import { useMealsOn } from './api';
import { useMealPlans } from '../mealIdeas/api';
import { DayProgress } from './DayProgress';
import { MealList } from './MealList';
import { mealTotals, shiftDate } from './model';
import './food.css';
import { useT } from '../../i18n/i18n';
import { useFollowingDay, useToday } from '../../lib/clock';

/** Client: a day's meals, totals vs target, and the three ways to log food. */
export function FoodPage() {
  const t = useT();
  const { profile } = useAuth();
  const ideas = useMealPlans(profile?.role === 'client' ? profile.id : undefined);
  const sharedIdeas = ideas.data?.find((p) => p.status === 'shared');
  const tz = profile?.timezone ?? DEFAULT_TIMEZONE;
  const today = useToday(tz);
  const [day, setDay] = useFollowingDay(today);
  const meals = useMealsOn(profile?.id, day);
  const targets = useTargets(profile?.id);

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar color="primary">
          <IonTitle>{t('Food')}</IonTitle>
          <IonButtons slot="end">
            <RefreshButton />
          </IonButtons>
        </IonToolbar>
        <SyncStatusBar />
      </IonHeader>
      <IonContent className="ion-padding">
        <IonRefresher
          slot="fixed"
          onIonRefresh={(e) => void meals.refetch().finally(() => e.detail.complete())}
        >
          <IonRefresherContent />
        </IonRefresher>
        <div className="food-page">
          {sharedIdeas && (
            <IonButton expand="block" fill="outline" routerLink="/food/ideas">
              {t('🥗 Food ideas for your week from your trainer')}
            </IonButton>
          )}
          <div className="food-day-switch">
            <IonButton
              fill="clear"
              aria-label={t('Previous day')}
              onClick={() => setDay(shiftDate(day, -1))}
            >
              <IonIcon icon={chevronBack} />
            </IonButton>
            <strong>{day === today ? t('Today') : formatDate(day)}</strong>
            <IonButton
              fill="clear"
              aria-label={t('Next day')}
              disabled={day >= today}
              onClick={() => setDay(shiftDate(day, 1))}
            >
              <IonIcon icon={chevronForward} />
            </IonButton>
          </div>

          <IonCard style={{ margin: '0 0 8px' }}>
            <IonCardContent>
              <DayProgress
                totals={mealTotals(meals.data ?? [])}
                target={currentTarget(targets.data, tz)}
              />
            </IonCardContent>
          </IonCard>

          <div className="food-add">
            <IonButton routerLink={`/food/new/photo?day=${day}`}>
              <IonIcon slot="start" icon={camera} />
              {t('Photo')}
            </IonButton>
            <IonButton fill="outline" routerLink={`/food/new/text?day=${day}`}>
              <IonIcon slot="start" icon={text} />
              {t('Type')}
            </IonButton>
            <IonButton fill="outline" routerLink={`/food/new/manual?day=${day}`}>
              <IonIcon slot="start" icon={create} />
              {t('Manual')}
            </IonButton>
          </div>

          {meals.isPending ? (
            <div className="ion-text-center">
              <IonSpinner name="crescent" />
            </div>
          ) : (
            <MealList
              meals={meals.data ?? []}
              timeZone={tz}
              linkTo={(m) => `/food/meal/${m.id}`}
              emptyText={t('Nothing logged for this day yet.')}
            />
          )}
        </div>
      </IonContent>
      <IonFooter>
        <AppTabBar tabs={CLIENT_TABS} selected="food" />
      </IonFooter>
    </IonPage>
  );
}
