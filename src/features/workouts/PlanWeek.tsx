import {
  IonButton,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
} from '@ionic/react';
import { chevronBack, chevronForward } from 'ionicons/icons';
import { useState } from 'react';

import { formatDate } from '../../lib/dates';
import { plural, useT } from '../../i18n/i18n';
import {
  addDays,
  isWeeklyPlan,
  weekdayOf,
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
import {
  addSets,
  DEFAULT_WEEKLY_SETS,
  emptyLoad,
  muscleProgress,
  plannedLoad,
  type MuscleKey,
} from './muscles';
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
        <p className="workout-muted">
          {t('Plan starts {date}', { date: formatDate(window.start_date) })}
        </p>
      )}
      {window?.end_date && window.end_date >= monday && window.end_date <= addDays(monday, 6) && (
        <p className="workout-muted">
          {t('Plan ends {date}', { date: formatDate(window.end_date) })}
        </p>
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

type Period = 'today' | 'this' | 'last' | 'custom';

/** Days between two 'YYYY-MM-DD' dates, both counted. */
const daysIn = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

const MAX_DAYS = 92;

/**
 * Muscles worked over a period the trainer or client picks: today, this week, last week or
 * their own dates. Sets done (from logs, any kind) against what the weekly plan asks for on
 * those days; without a weekly plan, 100% is the standard weekly target spread over the days.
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
  const [period, setPeriod] = useState<Period>('this');
  const monday = weekStart(today);
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);

  const customOk = from <= to && to <= today && daysIn(from, to) <= MAX_DAYS;
  const range: [string, string] | null =
    period === 'today'
      ? [today, today]
      : period === 'this'
        ? [monday, today]
        : period === 'last'
          ? [addDays(monday, -7), addDays(monday, -1)]
          : customOk
            ? [from, to]
            : null;

  const done = emptyLoad();
  let planned: Record<MuscleKey, number> | null = null;
  if (range) {
    const [a, b] = range;
    for (const l of logs) {
      if (l.performed_on >= a && l.performed_on <= b) addSets(done, l.exercises, 1);
    }
    // This week counts the whole week's plan, so the % shows how far through the week they are.
    const [pa, pb] = period === 'this' ? [monday, addDays(monday, 6)] : range;
    if (plan && isWeeklyPlan(plan)) {
      planned = emptyLoad();
      for (let d = pa; d <= pb; d = addDays(d, 1)) {
        const wd = weekdayOf(d);
        const items = plan.plan_days
          .filter((x) => x.weekday === wd)
          .flatMap((x) => x.plan_exercises);
        const load = plannedLoad(items);
        for (const k of Object.keys(load) as MuscleKey[]) planned[k] += load[k];
      }
    } else {
      const share = daysIn(pa, pb) / 7;
      planned = emptyLoad();
      for (const k of Object.keys(planned) as MuscleKey[]) planned[k] = DEFAULT_WEEKLY_SETS * share;
    }
  }

  const label =
    period === 'today'
      ? t('today')
      : period === 'this'
        ? t('this week')
        : period === 'last'
          ? t('last week')
          : t('these dates');

  return (
    <div>
      <IonSelect
        fill="outline"
        label={t('Show')}
        labelPlacement="stacked"
        interface="action-sheet"
        interfaceOptions={{ header: t('Muscles worked') }}
        value={period}
        onIonChange={(e) => setPeriod(e.detail.value as Period)}
      >
        <IonSelectOption value="today">
          {t('Today')} ({formatDate(today)})
        </IonSelectOption>
        <IonSelectOption value="this">
          {t('This week')} ({formatDate(monday)} – {formatDate(addDays(monday, 6))})
        </IonSelectOption>
        <IonSelectOption value="last">
          {t('Last week')} ({formatDate(addDays(monday, -7))} – {formatDate(addDays(monday, -1))})
        </IonSelectOption>
        <IonSelectOption value="custom">{t('Choose dates…')}</IonSelectOption>
      </IonSelect>
      {period === 'custom' && (
        <div className="workout-row mm-dates">
          <IonInput
            fill="outline"
            type="date"
            label={t('From')}
            labelPlacement="stacked"
            value={from}
            max={today}
            onIonChange={(e) => e.detail.value && setFrom(String(e.detail.value))}
          />
          <IonInput
            fill="outline"
            type="date"
            label={t('To')}
            labelPlacement="stacked"
            value={to}
            max={today}
            onIonChange={(e) => e.detail.value && setTo(String(e.detail.value))}
          />
        </div>
      )}
      {period === 'custom' && !customOk ? (
        <p className="workout-muted">
          {from > to
            ? t('“From” must be on or before “To”.')
            : to > today
              ? t('Pick dates up to today.')
              : t('Pick up to {n} days.', { n: MAX_DAYS })}
        </p>
      ) : (
        <MuscleProgress
          rows={muscleProgress(done, planned)}
          periodLabel={label}
          emptyText={t('No sets logged {period}.', { period: label })}
        />
      )}
    </div>
  );
}
