import { useState, type ReactElement } from 'react';

import { plural, useT } from '../../i18n/i18n';
import {
  formatSets,
  MUSCLE_LABELS,
  overallProgress,
  relativeIntensity,
  type MuscleKey,
  type MuscleRow,
} from './muscles';
import './muscleMap.css';

/**
 * Front and back body drawing; each muscle is filled more strongly the more it has been worked
 * (intensity 0..1). Shapes are drawn for the left side and mirrored. Own simple drawing – not an
 * anatomy chart.
 */
type Shape = ReactElement;

// Muscles on the front, left side (mirrored for the right). Centre shapes are drawn once.
const FRONT: Partial<Record<MuscleKey, { side?: Shape[]; centre?: Shape[] }>> = {
  traps: { side: [<path key="t" d="M55 33 L46 40 L54 40 Z" />] },
  front_delts: { side: [<ellipse key="f" cx="41" cy="47" rx="6.5" ry="7.5" />] },
  side_delts: {
    side: [<ellipse key="s" cx="34.5" cy="51" rx="4.5" ry="8" transform="rotate(10 34.5 51)" />],
  },
  chest: { side: [<path key="c" d="M59 42 L46 43 Q40 50 43 60 Q50 67 59 63 Z" />] },
  biceps: {
    side: [<ellipse key="b" cx="33.5" cy="72" rx="5.5" ry="11" transform="rotate(5 33.5 72)" />],
  },
  forearms: {
    side: [<ellipse key="fa" cx="29.5" cy="104" rx="5" ry="14" transform="rotate(7 29.5 104)" />],
  },
  abs: { centre: [<rect key="a" x="53" y="66" width="14" height="44" rx="4" />] },
  obliques: { side: [<path key="o" d="M51 68 L45 66 Q42 88 47 112 L51 110 Z" />] },
  abductors: { side: [<ellipse key="ab" cx="43" cy="125" rx="4" ry="8" />] },
  quads: {
    side: [
      <path key="q" d="M48 124 Q41 128 41 150 Q42 172 48 180 Q53 172 54 150 Q55 132 52 124 Z" />,
    ],
  },
  adductors: {
    side: [<path key="ad" d="M56 124 L53 126 Q52 140 55 156 L58 150 Q59 135 58 124 Z" />],
  },
  calves: { side: [<ellipse key="ca" cx="44" cy="205" rx="4.5" ry="15" />] },
};

const BACK: Partial<Record<MuscleKey, { side?: Shape[]; centre?: Shape[] }>> = {
  traps: { centre: [<path key="t" d="M60 30 L47 41 L53 46 L60 58 L67 46 L73 41 Z" />] },
  rear_delts: { side: [<ellipse key="r" cx="41" cy="47" rx="6.5" ry="7.5" />] },
  side_delts: {
    side: [<ellipse key="s" cx="34.5" cy="51" rx="4.5" ry="8" transform="rotate(10 34.5 51)" />],
  },
  upper_back: { side: [<path key="u" d="M58 59 L52 48 L46 52 Q46 64 52 72 L58 71 Z" />] },
  lats: {
    side: [<path key="l" d="M45 58 Q40 76 46 94 L54 101 L55 92 Q50 82 51 74 Q46 66 45 58 Z" />],
  },
  lower_back: { centre: [<rect key="lb" x="53.5" y="80" width="13" height="28" rx="4" />] },
  triceps: {
    side: [<ellipse key="tr" cx="33.5" cy="72" rx="5.5" ry="11" transform="rotate(5 33.5 72)" />],
  },
  forearms: {
    side: [<ellipse key="fa" cx="29.5" cy="104" rx="5" ry="14" transform="rotate(7 29.5 104)" />],
  },
  glutes: { side: [<ellipse key="g" cx="51" cy="124" rx="9" ry="10" />] },
  hamstrings: { side: [<ellipse key="h" cx="48" cy="158" rx="7.5" ry="20" />] },
  calves: { side: [<ellipse key="ca" cx="46" cy="204" rx="6.5" ry="16" />] },
};

const MIRROR = 'matrix(-1 0 0 1 120 0)';

function Body() {
  const half = (
    <>
      <line x1="35" y1="48" x2="31" y2="92" strokeWidth="12" />
      <line x1="31" y1="92" x2="27" y2="124" strokeWidth="10" />
      <circle cx="26" cy="131" r="5" />
      <line x1="50" y1="118" x2="47" y2="184" strokeWidth="19" />
      <line x1="47" y1="186" x2="46" y2="238" strokeWidth="12" />
      <ellipse cx="45" cy="246" rx="7" ry="4" />
    </>
  );
  return (
    <g className="mm-body">
      <ellipse cx="60" cy="17" rx="10.5" ry="12.5" />
      <rect x="54.5" y="27" width="11" height="10" rx="3" />
      <path d="M42 38 Q60 33 78 38 L83 50 L79 92 Q80 108 77 120 Q60 128 43 120 Q40 108 41 92 L37 50 Z" />
      <g>{half}</g>
      <g transform={MIRROR}>{half}</g>
    </g>
  );
}

function Figure({
  shapes,
  intensity,
  selected,
  onSelect,
  x,
  label,
}: {
  shapes: typeof FRONT;
  intensity: Partial<Record<MuscleKey, number | null>>;
  selected: MuscleKey | null;
  onSelect?: (k: MuscleKey) => void;
  x: number;
  label: string;
}) {
  const t = useT();
  return (
    <g transform={`translate(${x} 0)`}>
      <Body />
      {(Object.keys(shapes) as MuscleKey[]).map((key) => {
        const s = shapes[key]!;
        const value = intensity[key];
        const parts = (
          <>
            {s.centre}
            {s.side}
            {s.side && <g transform={MIRROR}>{s.side}</g>}
          </>
        );
        return (
          <g
            key={key}
            className={`mm-muscle${selected === key ? ' mm-selected' : ''}`}
            onClick={onSelect ? () => onSelect(key) : undefined}
            role={onSelect ? 'button' : undefined}
            aria-label={t(MUSCLE_LABELS[key])}
          >
            <title>{t(MUSCLE_LABELS[key])}</title>
            <g className="mm-base">{parts}</g>
            {value != null && value > 0 && (
              <g className="mm-fill" style={{ opacity: 0.18 + 0.82 * Math.min(1, value) }}>
                {parts}
              </g>
            )}
          </g>
        );
      })}
      <text x="60" y="264" textAnchor="middle" className="mm-label">
        {label}
      </text>
    </g>
  );
}

export function MuscleMap({
  intensity,
  selected = null,
  onSelect,
}: {
  intensity: Partial<Record<MuscleKey, number | null>>;
  selected?: MuscleKey | null;
  onSelect?: (k: MuscleKey) => void;
}) {
  const t = useT();
  return (
    <svg className="mm-svg" viewBox="0 0 250 270" role="img" aria-label={t('Muscle map')}>
      <Figure
        shapes={FRONT}
        intensity={intensity}
        selected={selected}
        onSelect={onSelect}
        x={0}
        label={t('Front')}
      />
      <Figure
        shapes={BACK}
        intensity={intensity}
        selected={selected}
        onSelect={onSelect}
        x={130}
        label={t('Back')}
      />
    </svg>
  );
}

/** Week progress: body map + one bar per muscle (done of target sets). */
export function MuscleProgress({
  rows,
  emptyText,
  periodLabel,
}: {
  rows: MuscleRow[];
  emptyText?: string;
  /** "this week", "today", "these dates" … */
  periodLabel?: string;
}) {
  const t = useT();
  const [selected, setSelected] = useState<MuscleKey | null>(null);
  const shown = rows
    .filter((r) => r.target || r.done > 0)
    .sort((a, b) => (b.target ?? 0) - (a.target ?? 0) || b.done - a.done);
  const overall = overallProgress(rows);
  const intensity = Object.fromEntries(rows.map((r) => [r.key, r.pct])) as Record<
    MuscleKey,
    number | null
  >;

  return (
    <div className="mm-wrap">
      {overall != null && (
        <p className="mm-overall">
          <strong>{Math.round(overall * 100)}%</strong>{' '}
          {t('of the planned muscle work for {period} done', {
            period: periodLabel ?? t('this week'),
          })}
        </p>
      )}
      <MuscleMap intensity={intensity} selected={selected} onSelect={setSelected} />
      {shown.length === 0 ? (
        emptyText ? (
          <p className="workout-muted ion-text-center">{emptyText}</p>
        ) : null
      ) : (
        <ul className="mm-list">
          {shown.map((r) => (
            <li
              key={r.key}
              className={selected === r.key ? 'mm-row mm-row-selected' : 'mm-row'}
              onClick={() => setSelected(r.key)}
            >
              <span className="mm-row-name">{t(MUSCLE_LABELS[r.key])}</span>
              <span className="mm-bar">
                <span style={{ width: `${Math.round((r.pct ?? 0) * 100)}%` }} />
              </span>
              <span className="mm-row-value">
                {r.target
                  ? `${Math.round((r.pct ?? 0) * 100)}%`
                  : plural(r.done, '{n} set', '{n} sets', { n: formatSets(r.done) })}
              </span>
              {selected === r.key && (
                <span className="mm-row-detail">
                  {r.target
                    ? t('{done} of {target} sets', {
                        done: formatSets(r.done),
                        target: formatSets(r.target),
                      })
                    : t('Not in the plan for {period}', { period: periodLabel ?? t('this week') })}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mm-foot">{t('Helper muscles count half a set.')}</p>
    </div>
  );
}

/** For builders: which muscles a workout or weekly plan works, darker = more sets. */
export function MusclePreview({ load }: { load: Record<MuscleKey, number> }) {
  const t = useT();
  const top = (Object.entries(load) as [MuscleKey, number][])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  if (top.length === 0) return null;
  return (
    <div className="mm-wrap mm-preview">
      <MuscleMap intensity={relativeIntensity(load)} />
      <p className="mm-foot">
        {top.map(([k, v]) => `${t(MUSCLE_LABELS[k])} ${formatSets(v)}`).join(' · ')}{' '}
        {t('(sets, helpers count half)')}
      </p>
    </div>
  );
}
