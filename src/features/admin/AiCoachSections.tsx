import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTextarea,
} from '@ionic/react';
import { checkmarkCircle, flagOutline } from 'ionicons/icons';
import { useState } from 'react';
import { when } from './problemText';
import type { CoachAction, CoachOverview } from './coachAdminApi';
import { KIND, type AiCoachViewProps } from './aiCoachShared';
import { ActionDetail, ProposalCard, QuestionCard } from './AiCoachCards';

export function TrainerSettingBar({
  mode,
  busy,
  onAction,
}: {
  mode: string;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
}) {
  return (
    <div className="coach-mode coach-mode-dry_run">
      <div className="coach-mode-text">
        {mode === 'auto'
          ? 'Small changes (meal fixes, today’s plan, notes, answers) apply at once – you can undo them. New targets still need you.'
          : 'You approve every suggestion before your clients see it.'}
      </div>
      <IonSegment
        value={mode}
        disabled={busy}
        onIonChange={(e) => {
          if (e.detail.value !== mode) {
            void onAction(
              { action: 'set_auto_apply', on: e.detail.value === 'auto' },
              'Setting saved',
            );
          }
        }}
      >
        <IonSegmentButton value="review">
          <IonLabel>I approve all</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="auto">
          <IonLabel>Auto small changes</IonLabel>
        </IonSegmentButton>
      </IonSegment>
    </div>
  );
}

export function ModeBar({
  mode,
  busy,
  onAction,
}: {
  mode: string;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
}) {
  const text =
    mode === 'dry_run'
      ? 'Dry run – the head coach only proposes. Nothing changes for anyone until you approve it.'
      : mode === 'live'
        ? 'Live – small changes apply at once (you can undo them). Targets and plans still need you.'
        : 'Off – no head coach, no notes. People keep their normal plans.';
  return (
    <div className={`coach-mode coach-mode-${mode}`}>
      <div className="coach-mode-text">{text}</div>
      <IonSegment
        value={mode}
        disabled={busy}
        onIonChange={(e) => {
          if (e.detail.value !== mode)
            void onAction({ action: 'set_mode', mode: e.detail.value }, 'Mode changed');
        }}
      >
        <IonSegmentButton value="off">
          <IonLabel>Off</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="dry_run">
          <IonLabel>Dry run</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="live">
          <IonLabel>Live</IonLabel>
        </IonSegmentButton>
      </IonSegment>
    </div>
  );
}

// ---------------------------------------------------------------------------
// To do: proposals grouped by person, then questions
// ---------------------------------------------------------------------------
export function TodoSection({
  d,
  todo,
  checks,
  busy,
  onAction,
  nameOf,
}: {
  d: CoachOverview;
  todo: CoachAction[];
  checks: CoachAction[];
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
  nameOf: (id: string | null) => string;
}) {
  const groups = new Map<string, CoachAction[]>();
  for (const a of todo) {
    const k = a.client_id ?? 'everyone';
    groups.set(k, [...(groups.get(k) ?? []), a]);
  }
  const approveAll = (list: CoachAction[], label: string) =>
    onAction({ action: 'approve_many', action_ids: list.map((a) => a.id) }, label);

  if (!todo.length && !d.questions.length) {
    return (
      <div className="coach-empty">
        <IonIcon icon={checkmarkCircle} color="success" />
        <p>All done – nothing waiting for you.</p>
        {checks.length > 0 && (
          <p className="admin-muted">{checks.length} meals were checked and looked right.</p>
        )}
      </div>
    );
  }

  return (
    <>
      {d.questions.length > 0 && (
        <h3 className="coach-h">Questions people asked ({d.questions.length})</h3>
      )}
      {d.questions.map((q) => (
        <QuestionCard
          key={q.id}
          q={q}
          person={nameOf(q.client_id)}
          busy={busy}
          onAction={onAction}
        />
      ))}

      {[...groups.entries()].map(([who, list]) => {
        // Flags are information, not changes – "Approve all" leaves them for "Got it".
        const changes = list.filter((a) => a.kind !== 'flag');
        return (
          <div key={who} className="coach-group">
            <div className="coach-group-head">
              <h3>{who === 'everyone' ? 'Everyone' : nameOf(who)}</h3>
              {changes.length > 1 && (
                <IonButton
                  size="small"
                  disabled={busy}
                  onClick={() => void approveAll(changes, `Approved ${changes.length} changes`)}
                >
                  Approve all {changes.length}
                </IonButton>
              )}
            </div>
            {list.map((a) => (
              <ProposalCard key={a.id} a={a} d={d} busy={busy} onAction={onAction} />
            ))}
          </div>
        );
      })}
      {checks.length > 0 && (
        <p className="admin-muted coach-checks">
          Also: {checks.length} meals looked right.{' '}
          <IonButton
            size="small"
            fill="clear"
            disabled={busy}
            onClick={() => void approveAll(checks, 'Marked as checked')}
          >
            Mark them checked
          </IonButton>
        </p>
      )}
    </>
  );
}

export function ReportsSection({ d }: { d: CoachOverview }) {
  const [open, setOpen] = useState<string | null>(d.runs[0]?.id ?? null);
  if (!d.runs.length)
    return (
      <p className="coach-empty admin-muted">
        No reports yet. The head coach runs every morning at about 7:40.
      </p>
    );
  return (
    <>
      {d.runs.map((r) => (
        <IonCard key={r.id} className="coach-proposal">
          <IonCardContent>
            <button
              type="button"
              className="coach-run-head"
              onClick={() => setOpen(open === r.id ? null : r.id)}
            >
              <strong>{when(r.started_at)}</strong>
              <span className="admin-muted">
                {r.mode === 'dry_run' ? 'dry run' : 'live'} · {r.people} people · {r.photos} photos
                · {r.actions} changes
              </span>
              {!r.finished_at && <IonBadge color="warning">running</IonBadge>}
              {r.error && <IonBadge color="danger">error</IonBadge>}
            </button>
            {open === r.id && (
              <pre className="admin-coach-report">{r.report || r.error || 'No report.'}</pre>
            )}
          </IonCardContent>
        </IonCard>
      ))}
    </>
  );
}

export function HistorySection({
  d,
  busy,
  onAction,
  nameOf,
}: {
  d: CoachOverview;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
  nameOf: (id: string | null) => string;
}) {
  if (!d.recent.length) return <p className="coach-empty admin-muted">No changes yet.</p>;
  return (
    <>
      {d.recent.map((a) => {
        const k = KIND[a.kind] ?? { icon: flagOutline, label: a.kind };
        return (
          <IonCard key={a.id} className="coach-proposal">
            <IonCardContent>
              <div className="coach-proposal-title">
                <IonIcon icon={k.icon} />
                <strong>
                  {k.label} · {nameOf(a.client_id)}
                </strong>
                <IonBadge
                  color={
                    a.status === 'applied'
                      ? 'success'
                      : a.status === 'refused'
                        ? 'danger'
                        : 'medium'
                  }
                >
                  {a.status === 'refused'
                    ? 'blocked'
                    : a.status === 'rejected'
                      ? 'skipped'
                      : a.status}
                </IonBadge>
              </div>
              <p className="admin-muted">{when(a.created_at)}</p>
              {a.status === 'refused' ? (
                <p className="coach-flag">Safety rule: {a.refused_reason}</p>
              ) : (
                <ActionDetail a={a} d={d} />
              )}
              {a.status === 'applied' && a.kind !== 'flag' && (
                <IonButton
                  size="small"
                  fill="outline"
                  disabled={busy}
                  onClick={() => void onAction({ action: 'undo', action_id: a.id }, 'Undone')}
                >
                  Undo
                </IonButton>
              )}
            </IonCardContent>
          </IonCard>
        );
      })}
    </>
  );
}

export function PeopleSection({
  d,
  busy,
  onAction,
}: {
  d: CoachOverview;
  busy: boolean;
  onAction: AiCoachViewProps['onAction'];
}) {
  const admin = d.scope === 'admin';
  const [page, setPage] = useState<string>(admin ? 'shared' : (d.people[0]?.id ?? ''));
  const [text, setText] = useState<string | null>(null);
  const row = d.playbook.find((b) =>
    page === 'shared' ? b.client_id === null : b.client_id === page,
  );
  const value = text ?? row?.body ?? '';
  return (
    <>
      <IonCard className="coach-proposal">
        <IonCardContent>
          {d.people.length === 0 && (
            <p className="admin-muted">
              {admin
                ? 'Nobody yet. Either choose “FitCoach AI Coach” as a person’s trainer (AI-only), or a trainer turns on the AI assistant on their client’s page.'
                : 'Nobody yet. Open a client and switch on “AI assistant” on their Overview.'}
            </p>
          )}
          {d.people.map((p) => (
            <div key={p.id} className="coach-person">
              <strong>{p.full_name || p.email}</strong>
              {p.coach_consent_at ? (
                <IonBadge color="success">agreed</IonBadge>
              ) : (
                <IonBadge color="warning">not agreed yet</IonBadge>
              )}
              {admin && (
                <IonBadge color={p.assisted_by ? 'tertiary' : 'primary'}>
                  {p.assisted_by ? `assistant to ${p.assisted_by}` : 'AI-only'}
                </IonBadge>
              )}
              <span className="admin-muted">
                {p.language === 'kn' ? 'ಕನ್ನಡ' : 'English'}
                {p.health_conditions.length ? ` · ${p.health_conditions.join(', ')}` : ''}
              </span>
            </div>
          ))}
        </IonCardContent>
      </IonCard>
      <IonCard className="coach-proposal">
        <IonCardContent>
          <h3 className="coach-h coach-h-card">Playbook – what the day coach follows</h3>
          <IonSelect
            fill="outline"
            label="Page"
            labelPlacement="floating"
            value={page}
            onIonChange={(e) => {
              setPage(String(e.detail.value));
              setText(null);
            }}
          >
            {admin && <IonSelectOption value="shared">Shared rules (everyone)</IonSelectOption>}
            {d.people.map((p) => (
              <IonSelectOption key={p.id} value={p.id}>
                {p.full_name || p.email}
              </IonSelectOption>
            ))}
          </IonSelect>
          <IonTextarea
            fill="outline"
            autoGrow
            rows={6}
            maxlength={20000}
            value={value}
            onIonInput={(e) => setText(e.detail.value ?? '')}
            style={{ marginTop: 8 }}
          />
          {row && (
            <p className="admin-muted">
              Last changed by{' '}
              {row.updated_by === 'claude'
                ? 'the head coach'
                : row.updated_by === 'trainer'
                  ? 'the trainer'
                  : 'an admin'}{' '}
              · {when(row.updated_at)}
            </p>
          )}
          <IonButton
            size="small"
            disabled={text === null || busy}
            onClick={() =>
              void onAction(
                {
                  action: 'save_playbook',
                  client_id: page === 'shared' ? null : page,
                  body: value,
                },
                'Playbook saved',
              ).then(() => setText(null))
            }
          >
            Save playbook
          </IonButton>
        </IonCardContent>
      </IonCard>
    </>
  );
}
