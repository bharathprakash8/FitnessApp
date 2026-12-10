import { IonBadge, IonButton, IonCard, IonCardContent, IonIcon, IonTextarea } from '@ionic/react';
import { chatbubbleEllipsesOutline, flagOutline } from 'ionicons/icons';
import { useState } from 'react';
import { when } from './problemText';
import type { CoachAction, CoachOverview } from './coachAdminApi';
import {
  type Item,
  type Json,
  KIND,
  PLAN_LABEL,
  sum,
  type AiCoachViewProps,
} from './aiCoachShared';

export function ProposalCard({
  a,
  d,
  busy,
  onAction,
}: {
  a: CoachAction;
  d: CoachOverview;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
}) {
  const k = KIND[a.kind] ?? { icon: flagOutline, label: a.kind };
  return (
    <IonCard className={`coach-proposal coach-kind-${a.kind}`}>
      <IonCardContent>
        <div className="coach-proposal-title">
          <IonIcon icon={k.icon} />
          <strong>{k.label}</strong>
          <span className="admin-muted">{when(a.created_at)}</span>
        </div>
        <ActionDetail a={a} d={d} />
        {a.kind === 'flag' ? (
          // A flag is information for you, not a change: just mark it as seen.
          <div className="coach-actions-row">
            <IonButton
              size="small"
              fill="outline"
              disabled={busy}
              onClick={() => void onAction({ action: 'reject', action_id: a.id }, 'Noted')}
            >
              Got it
            </IonButton>
          </div>
        ) : (
          <div className="coach-actions-row">
            <IonButton
              size="small"
              disabled={busy}
              onClick={() => void onAction({ action: 'approve', action_id: a.id }, 'Approved ✓')}
            >
              Approve
            </IonButton>
            <IonButton
              size="small"
              fill="outline"
              color="medium"
              disabled={busy}
              onClick={() => void onAction({ action: 'reject', action_id: a.id }, 'Skipped')}
            >
              Skip
            </IonButton>
          </div>
        )}
      </IonCardContent>
    </IonCard>
  );
}

/** What a change does, in plain words – shared by To do and History. */
export function ActionDetail({ a, d }: { a: CoachAction; d: CoachOverview }) {
  const after = (a.after ?? {}) as Json;
  const before = (a.before ?? {}) as Json;
  switch (a.kind) {
    case 'correct_meal':
    case 'suggest_meal':
    case 'check_meal': {
      const meal = a.target_id ? d.meals.get(a.target_id) : undefined;
      const photo = meal?.photo_path ? d.photoUrls[meal.photo_path] : undefined;
      const oldItems = ((before.items as Item[] | undefined) ?? meal?.items ?? []) as Item[];
      const newItems = (after.items as Item[] | undefined) ?? [];
      return (
        <div className="coach-meal">
          {photo ? (
            <a href={photo} target="_blank" rel="noreferrer" aria-label="Open the photo">
              <img src={photo} alt="Meal" className="coach-meal-photo" />
            </a>
          ) : null}
          <div className="coach-meal-body">
            {meal && (
              <p className="admin-muted">
                {meal.meal_type} · {when(meal.eaten_at)}
              </p>
            )}
            {a.kind === 'check_meal' ? (
              <p>{oldItems.map((i) => i.name).join(', ')} – looks right ✓</p>
            ) : (
              <>
                <p className="coach-kcal">
                  <span className="coach-old">{sum(oldItems)}</span> →{' '}
                  <strong>{sum(newItems)} kcal</strong>
                </p>
                <ul className="coach-items">
                  {newItems.map((i) => (
                    <li key={i.name}>
                      {i.name} <span className="admin-muted">{i.portion}</span> ·{' '}
                      {Math.round(i.calories)}
                    </li>
                  ))}
                </ul>
                {after.reason ? <p className="coach-why">“{String(after.reason)}”</p> : null}
                {a.kind === 'suggest_meal' && (
                  <p className="admin-muted">
                    The person sees this as a suggestion to accept or keep their own.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      );
    }
    case 'day_plan':
      return (
        <p>
          <IonBadge
            color={
              after.plan === 'rest' ? 'medium' : after.plan === 'light' ? 'warning' : 'success'
            }
          >
            {PLAN_LABEL[String(after.plan)] ?? String(after.plan)}
          </IonBadge>{' '}
          {after.note ? String(after.note) : ''}
          {Number(after.kcal_adjust ?? 0) !== 0 && (
            <span className="admin-muted">
              {' '}
              ({Number(after.kcal_adjust) > 0 ? '+' : ''}
              {String(after.kcal_adjust)} kcal today)
            </span>
          )}
        </p>
      );
    case 'note':
      return <blockquote className="coach-quote">{String(after.text ?? '')}</blockquote>;
    case 'answer': {
      const question = d.queryText.get(String(after.query_id ?? ''));
      return (
        <>
          {question && <p className="admin-muted">They asked: “{question}”</p>}
          <blockquote className="coach-quote">{String(after.text ?? '')}</blockquote>
        </>
      );
    }
    case 'playbook':
      return <PlaybookPreview body={String(after.body ?? '')} />;
    case 'target':
      return (
        <p>
          {before.calories ? (
            <>
              <span className="coach-old">{String(before.calories)} kcal</span> →{' '}
            </>
          ) : null}
          <strong>{String(after.calories)} kcal</strong>, {String(after.protein_g)} g protein
          <br />
          <span className="coach-why">“{String(after.reason ?? '')}”</span>
        </p>
      );
    case 'assign_plan': {
      const plan = d.plans.get(String(after.plan_id));
      return (
        <p>
          <strong>{plan?.name ?? 'Coach plan'}</strong>
          {plan && <span className="admin-muted"> · {plan.days.join(' · ')}</span>}
          <br />
          <span className="coach-why">“{String(after.reason ?? '')}”</span>
        </p>
      );
    }
    case 'flag':
      return <p className="coach-flag">{String(after.text ?? '')}</p>;
    default:
      return null;
  }
}

export function PlaybookPreview({ body }: { body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <pre className={`coach-playbook${open ? '' : ' coach-clamp'}`}>{body}</pre>
      {body.length > 180 && (
        <IonButton size="small" fill="clear" onClick={() => setOpen(!open)}>
          {open ? 'Show less' : 'Show all'}
        </IonButton>
      )}
    </>
  );
}

export function QuestionCard({
  q,
  person,
  busy,
  onAction,
}: {
  q: CoachOverview['questions'][number];
  person: string;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
}) {
  const [answer, setAnswer] = useState('');
  return (
    <IonCard className={`coach-proposal${q.red_flag ? ' coach-red-card' : ''}`}>
      <IonCardContent>
        <div className="coach-proposal-title">
          <IonIcon icon={q.red_flag ? flagOutline : chatbubbleEllipsesOutline} />
          <strong>{q.red_flag ? `Red flag – ${person}` : person}</strong>
          <span className="admin-muted">{when(q.created_at)}</span>
        </div>
        <p className="coach-question">“{q.question}”</p>
        <p className="admin-muted">The app answered: {q.answer}</p>
        <IonTextarea
          fill="outline"
          autoGrow
          rows={2}
          placeholder="Your answer – they get it with a notification"
          value={answer}
          onIonInput={(e) => setAnswer(e.detail.value ?? '')}
        />
        <div className="coach-actions-row">
          <IonButton
            size="small"
            disabled={!answer.trim() || busy}
            onClick={() =>
              void onAction({ action: 'answer', query_id: q.id, text: answer }, 'Answer sent')
            }
          >
            Send answer
          </IonButton>
        </div>
      </IonCardContent>
    </IonCard>
  );
}

// ---------------------------------------------------------------------------
