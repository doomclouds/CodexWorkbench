import type { TimelineEvent } from '../../contracts/card.ts';
import './task-timeline.css';

const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'short',
  timeStyle: 'medium',
});

const compactTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  timeStyle: 'medium',
});

export function TaskTimeline({
  events,
  compact = false,
}: {
  events: readonly TimelineEvent[];
  compact?: boolean;
}) {
  return (
    <ol className="teams-task-timeline" data-compact={compact || undefined} aria-label="执行时间线">
      {events.map((event) => (
        <li key={event.sequence} data-kind={event.kind}>
          <span className="teams-task-timeline-dot" aria-hidden="true" />
          <time dateTime={new Date(event.at).toISOString()} title={timeFormat.format(event.at)}>
            {(compact ? compactTimeFormat : timeFormat).format(event.at)}
          </time>
          <p>{event.message}</p>
        </li>
      ))}
    </ol>
  );
}
