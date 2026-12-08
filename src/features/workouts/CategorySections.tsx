import { Fragment, type ReactNode } from 'react';

import { useT } from '../../i18n/i18n';
import { byCategory, CATEGORY_LABELS } from './model';
import './workouts.css';

/** A workout's exercises under Warm-up, Workout, Stretch and Cardio headings (empty parts left out). */
export function CategorySections<T>({
  items,
  exerciseOf,
  render,
}: {
  items: T[];
  exerciseOf: (item: T) => { category?: string | null };
  render: (item: T) => ReactNode;
}) {
  const t = useT();
  return (
    <>
      {byCategory(items, exerciseOf).map((g) => (
        <Fragment key={g.category}>
          <h3 className="workout-part">{t(CATEGORY_LABELS[g.category])}</h3>
          {g.items.map(render)}
        </Fragment>
      ))}
    </>
  );
}
