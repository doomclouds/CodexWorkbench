import type { ReactNode } from 'react';
import './NoteMessageHeader.css';

export interface NoteMessageHeaderProps {
  avatar: ReactNode;
  author: string;
  timestamp: number;
  compact?: boolean;
  children?: ReactNode;
}

const dateOptions = {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
} as const;
const compactTime = new Intl.DateTimeFormat('zh-CN', dateOptions);
const fullTime = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', ...dateOptions });

export function NoteMessageHeader({
  avatar,
  author,
  timestamp,
  compact,
  children,
}: NoteMessageHeaderProps) {
  const Container = compact ? 'span' : 'div';
  return (
    <Container className="note-message-header" data-compact={compact || undefined}>
      {avatar}
      <span className="note-message-header__author">
        <strong>{author}</strong>
        <time dateTime={new Date(timestamp).toISOString()}>
          {(compact ? compactTime : fullTime).format(timestamp)}
        </time>
      </span>
      {children}
    </Container>
  );
}
