import { useRef, useLayoutEffect, type ReactNode } from 'react';
import { NoteMessageHeader } from '../NoteMessageHeader/NoteMessageHeader.js';
import './NoteList.css';

interface Entry {
  id: string;
  author: string;
  timestamp: number;
  avatar: ReactNode;
  resolved: boolean;
  text: string;
  footer?: ReactNode;
  actions?: ReactNode;
  disabled?: boolean;
  onOpen: () => void;
}
export interface NoteListProps {
  entries: readonly Entry[];
  expandedId?: string | undefined;
  details?: ReactNode;
  scopes?: ReactNode;
  filters?: ReactNode;
  showResolved: boolean;
  onShowResolved: (value: boolean) => void;
  above?: ReactNode;
  empty?: ReactNode;
  pager?: ReactNode;
}

function NoteRow({
  entry,
  expanded,
  details,
}: {
  entry: Entry;
  expanded: boolean;
  details: ReactNode;
}) {
  const row = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(false);
  const name = entry.author;

  useLayoutEffect(() => {
    if (expanded) {
      row.current?.focus({ preventScroll: true });
    } else if (wasExpanded.current) {
      button.current?.focus({ preventScroll: true });
    }

    wasExpanded.current = expanded;
  }, [expanded]);

  return (
    <li
      ref={row}
      className="note-list__item"
      data-expanded={expanded || undefined}
      aria-label={expanded ? '备注讨论 · ' + name : undefined}
      tabIndex={expanded ? -1 : undefined}
    >
      {expanded ? (
        details
      ) : (
        <button
          type="button"
          ref={button}
          className="note-list__row"
          disabled={entry.disabled}
          data-resolved={entry.resolved || undefined}
          aria-label={'展开备注 · ' + entry.text}
          onClick={entry.onOpen}
        >
          <NoteMessageHeader
            compact
            avatar={entry.avatar}
            author={name}
            timestamp={entry.timestamp}
          >
            {entry.resolved && <small>已解决</small>}
          </NoteMessageHeader>
          <span className="note-list__summary">{entry.text}</span>
          {entry.footer}
        </button>
      )}
      {!expanded && entry.actions}
    </li>
  );
}

export function NoteList({
  entries,
  expandedId,
  details,
  scopes,
  filters,
  showResolved,
  onShowResolved,
  above,
  empty,
  pager,
}: NoteListProps) {
  return (
    <>
      <div className="note-list__controls">
        {scopes}
        <div className="note-list__filters">
          {filters}
          <label>
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => onShowResolved(e.currentTarget.checked)}
            />
            显示已解决
          </label>
        </div>
      </div>
      {above}
      {empty && <div className="note-list__empty">{empty}</div>}
      <ul className="note-list__threads" aria-label="备注讨论">
        {entries.map((entry) => (
          <NoteRow
            key={entry.id}
            entry={entry}
            expanded={entry.id === expandedId}
            details={details}
          />
        ))}
      </ul>
      {pager}
    </>
  );
}
