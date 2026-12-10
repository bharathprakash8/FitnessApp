import { IonBadge, IonLabel, IonSegment, IonSegmentButton } from '@ionic/react';
import { useState } from 'react';
import type { AiCoachViewProps, Section } from './aiCoachShared';

export type { AiCoachViewProps } from './aiCoachShared';
import {
  HistorySection,
  ModeBar,
  PeopleSection,
  ReportsSection,
  TodoSection,
  TrainerSettingBar,
} from './AiCoachSections';
import './admin.css';

/** Admin → AI Coach: what needs your OK, reports, history with undo, people and playbook. */
export function AiCoachView({ data: d, busy, onAction }: AiCoachViewProps) {
  const todo = d.proposed.filter((a) => a.kind !== 'check_meal');
  const checks = d.proposed.filter((a) => a.kind === 'check_meal');
  const [section, setSection] = useState<Section>('todo');
  const names = new Map(d.people.map((p) => [p.id, p.full_name || p.email]));
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? 'Someone') : 'Everyone');

  return (
    <div className="admin-coach">
      {d.scope === 'trainer' ? (
        <TrainerSettingBar mode={d.mode} busy={busy} onAction={onAction} />
      ) : (
        <ModeBar mode={d.mode} busy={busy} onAction={onAction} />
      )}
      <IonSegment
        value={section}
        onIonChange={(e) => setSection(e.detail.value as Section)}
        className="coach-sections"
      >
        <IonSegmentButton value="todo">
          <IonLabel>
            To do{' '}
            {todo.length + d.questions.length > 0 && (
              <IonBadge color="danger">{todo.length + d.questions.length}</IonBadge>
            )}
          </IonLabel>
        </IonSegmentButton>
        {d.scope === 'admin' && (
          <IonSegmentButton value="reports">
            <IonLabel>Reports</IonLabel>
          </IonSegmentButton>
        )}
        <IonSegmentButton value="history">
          <IonLabel>History</IonLabel>
        </IonSegmentButton>
        <IonSegmentButton value="people">
          <IonLabel>People</IonLabel>
        </IonSegmentButton>
      </IonSegment>

      {section === 'todo' && (
        <TodoSection
          d={d}
          todo={todo}
          checks={checks}
          busy={busy}
          onAction={onAction}
          nameOf={nameOf}
        />
      )}
      {section === 'reports' && <ReportsSection d={d} />}
      {section === 'history' && (
        <HistorySection d={d} busy={busy} onAction={onAction} nameOf={nameOf} />
      )}
      {section === 'people' && <PeopleSection d={d} busy={busy} onAction={onAction} />}
    </div>
  );
}

/** Trainer: approve every suggestion yourself, or let small changes apply automatically. */
