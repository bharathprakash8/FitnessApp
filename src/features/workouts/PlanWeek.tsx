import { IonButton, IonIcon, IonItem, IonLabel, IonList, IonSegment, IonSegmentButton } from '@ionic/react';
import { chevronBack, chevronForward } from 'ionicons/icons';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { plural, useT } from '../../i18n/i18n';
import {
  addDays,
  isWeeklyPlan,
  weekStart,
  weekView,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  type DayStatus,
  type LogWithExercise,
  type PlanDayFull,
  type PlanFull,
  type PlanWindow,
} from './model';
import { MuscleProgress } from './MuscleMap';
import { addSets, emptyLoad, muscleProgress, plannedLoad } from './muscles';
import './muscleMap.css';

const MARK: Record<DayStatus, string> = {
  done: '✓',
  today: '•',
  missed: '!',
  upcoming: '',
  rest: '–',
  off: '',
};

/**
 * Mon..Sun of a weekly plan: tap a day to see its workouts. Arrows move between weeks.
 * `dayLink` opens a workout (client: start/log it).
 */
export function WeekStrip({
  plan,
  window,
  logs,
  today,
  dayLink,
}: {
  plan: PlanFull;
  window: PlanWindow | null;
  logs: LogWithExercise[];
  today: string;
  dayLink?: (day: PlanDayFull) => string;
}) {
  const t = useT();
  const thisMonday = weekStart(today);
  const [monday, setMonday] = useState(thisMonday);
  const [picked, setPicked] = useState(today);
  const days = weekView(plan, logs, monday, today, window);
  const sel = days.find((d) => d.date === picked) ?? null;
  const doneIds = new Set(
    logs
      .filter((l) => l.performed_on >= monday && l.performed_on <= addDays(monday, 6))
      .map((l) => l.plan_day_id),
  );

  const go = (n: number) => {
    const m = addDays(monday, 7 * n);
    setMonday(m);
    setPicked(m === thisMonday ? today : m);
  };

  return (
    <div>
      <div className="wk-head">
        <IonButton fill="clear" size="small" onClick={() => go(-1)} aria-label={t('Previous week')}>
          <IonIcon slot="icon-only" icon={chevronBack} />
        </IonButton>
        <span>
          {monday === thisMonday
            ? t('This week')
            : monday === addDays(thisMonday, 7)
              ? t('Next week')
              : monday === addDays(thisMonday, -7)
                ? t('Last week')
                : `${formatDate(monday)} – ${formatDate(addDays(monday, 6))}`}
        </span>
        <IonButton fill="clear" size="small" onClick={() => go(1)} aria-label={t('Next week')}>
          <IonIcon slot="icon-only" icon={chevronForward} />
        </IonButton>
      </div>
      <div className="wk-strip">
        {days.map((d) => (
          <button
            type="button"
            key={d.date}
            className={`wk-day wk-${d.status}${d.date === today ? ' wk-today' : ''}${
              d.date === picked ? ' wk-picked' : ''
            }`}
            onClick={() => setPicked(d.date)}
            aria-label={`${t(WEEKDAY_LONG[d.weekday]!)} ${formatDate(d.date)}`}
          >
            <span>{t(WEEKDAY_SHORT[d.weekday]!)}</span>
            <strong>{Number(d.date.slice(8))}</strong>
            <span className="wk-dot">{MARK[d.status]}</span>
          </button>
        ))}
      </div>
      <div className="wk-legend">
        <span>✓ {t('done')}</span>
        <span>! {t('missed')}</span>
        <span>– {t('rest')}</span>
      </div>
      {window && window.start_date > monday && window.start_date <= addDays(monday, 6) && (
        <p className="workout-muted">{t('Plan starts {date}', { date: formatDate(window.start_date) })}</p>
      )}
      {window?.end_date && window.end_date >= monday && window.end_date <= addDays(monday, 6) && (
        <p className="workout-muted">{t('Plan ends {date}', { date: formatDate(window.end_date) })}</p>
      )}
      {sel && (
        <IonList inset style={{ margin: '4px 0 12px' }}>
          {sel.days.length === 0 ? (
            <IonItem lines="none">
              <IonLabel>
                <h3>{t(WEEKDAY_LONG[sel.weekday]!)}</h3>
                <p>{t('Rest day 🌿')}</p>
              </IonLabel>
            </IonItem>
          ) : (
            sel.days.map((d) => (
              <IonItem
                key={d.id}
                routerLink={dayLink ? dayLink(d) : undefined}
                detail={Boolean(dayLink)}
              >
                <IonLabel className="ion-text-wrap">
                  <h3>
                    {d.title} {doneIds.has(d.id) && '✓'}
                  </h3>
                  <p>
                    {t(WEEKDAY_LONG[sel.weekday]!)} ·{' '}
                    {plural(d.plan_exercises.length, '{n} exercise', '{n} exercises')}
                  </p>
                  <p>{d.plan_exercises.map((pe) => pe.exercises.name).join(' · ')}</p>
                </IonLabel>
              </IonItem>
            ))
          )}
        </IonList>
      )}
    </div>
  );
}

/**
 * Muscle progress for this or last week: sets done (from logs, any kind) against what the
 * weekly plan asks for. Without a weekly plan, 100% is the standard weekly target.
 */
export function WeekMuscles({
  plan,
  logs,
  today,
}: {
  plan: PlanFull | null;
  logs: LogWithExercise[];
  today: string;
}) {
  const t = useT();
  const [which, setWhich] = useState<'this' | 'last'>('this');
  const monday = addDays(weekStart(today), which === 'this' ? 0 : -7);
  const sunday = addDays(monday, 6);
  const done = emptyLoad();
  for (const l of logs) {
    if (l.performed_on >= monday && l.performed_on <= sunday) addSets(done, l.exercises, 1);
  }
  const planned =
    plan && isWeeklyPlan(plan)
      ? plannedLoad(plan.plan_days.filter((d) => d.weekday != null).flatMap((d) => d.plan_exercises))
      : null;
  return (
    <div>
      <IonSegment
        value={which}
        onIonChange={(e) => setWhich(e.detail.value as 'this' | 'last')}
        style={{ marginBottom: 8 }}
      >
        <IonSegmentButton value="this">
          <IonLabel>{t('This week')}</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="last">
          <IonLabel>{t('Last week')}</IonLabel>
        </IonSegmentButton>
      </IonSegment>
      <MuscleProgress
        rows={muscleProgress(done, planned)}
        emptyText={t('No sets logged this week yet.')}
      />
    </div>
  );
}
