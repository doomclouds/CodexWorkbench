import { useState } from 'react';
import type { HistoryDetail } from '../../contracts/admin.ts';
import type { TaskMessage } from '../../contracts/communication.ts';
import type { TimelineEvent } from '../../contracts/card.ts';
import { Button, Checkbox, StatusText, type StatusTextProps } from '../ui/index.ts';
import './task-progress.css';

const filters = [
  { id: 'all', label: '全部' },
  { id: 'report', label: '汇报' },
  { id: 'conversation', label: '问答' },
] as const;

type Filter = (typeof filters)[number]['id'];
type Category = 'report' | 'conversation' | 'event' | 'tool';
type Receipt = { text: string; tone?: StatusTextProps['tone'] };

interface ProgressEntry {
  key: string;
  category: Category;
  kind: string;
  sequence: number;
  at: number;
  author: string;
  label: string;
  text: string;
  receipt?: Receipt;
  stage?: string;
  next?: string;
}

const messageLabels: Record<TaskMessage['kind'], string> = {
  report: '汇报',
  question: '提问',
  answer: '回复',
  instruction: '追加要求',
  information: '补充信息',
  decision: '需要你决定',
};

const dayFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short' });
const timeFormat = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium' });
const fullTimeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'short',
  timeStyle: 'medium',
});

function messageReceipt(message: TaskMessage): Receipt | undefined {
  const pendingOutcome =
    message.kind === 'question' || message.kind === 'decision' ? '未回复' : '未投递';

  switch (message.status) {
    case 'queued':
      return { text: '待投递', tone: 'warning' };
    case 'offered':
      return { text: '已取回待确认', tone: 'warning' };
    case 'acknowledged':
      if (message.sender === 'member') {
        return message.kind === 'question' ? { text: '等主代理回复', tone: 'warning' } : undefined;
      }

      return message.kind === 'decision'
        ? { text: '等你确认', tone: 'warning' }
        : { text: '成员已确认' };
    case 'replied':
      return { text: '已回复' };
    case 'expired':
      return {
        text: '已过期 · ' + pendingOutcome,
        tone: 'warning',
      };
    case 'cancelled':
      return {
        text: '已取消 · ' + pendingOutcome,
        tone: 'warning',
      };
    case 'unknown':
      return { text: '投递状态未知', tone: 'warning' };
  }
}

function messageEntry(message: TaskMessage, memberName: string): ProgressEntry {
  return {
    key: 'message-' + message.sequence,
    category: message.kind === 'report' ? 'report' : 'conversation',
    kind: message.kind,
    sequence: message.sequence,
    at: message.at,
    author: message.sender === 'leader' ? '主代理' : memberName,
    label: messageLabels[message.kind],
    text: message.text,
    stage: message.stage,
    next: message.next,
    receipt: messageReceipt(message),
  };
}

function eventEntry(event: TimelineEvent, memberName: string): ProgressEntry {
  const tool = event.kind.startsWith('tool_');
  const activity = ['analysis', 'reply', 'heartbeat'].includes(event.kind);
  const eventLabel = activity ? '活动' : '状态';
  return {
    key: 'event-' + event.sequence,
    category: tool ? 'tool' : 'event',
    kind: event.kind,
    sequence: event.sequence,
    at: event.at,
    author: tool || activity ? memberName : '任务',
    label: tool ? '工具' : eventLabel,
    text: event.message,
  };
}

function progressEntries(detail: HistoryDetail, memberName: string) {
  const messages = (detail.messages ?? []).map((message) => messageEntry(message, memberName));
  const events = detail.events.map((event) => eventEntry(event, memberName));
  return [...messages, ...events].sort(
    (left, right) => right.at - left.at || right.sequence - left.sequence,
  );
}

function ProgressItem({ entry, showDate }: { entry: ProgressEntry; showDate: boolean }) {
  return (
    <li data-kind={entry.kind} data-category={entry.category}>
      <span className="admin-progress-dot" aria-hidden="true" />
      <div className="admin-progress-entry-header">
        <strong>{entry.author}</strong>
        <span className="admin-progress-label">{entry.label}</span>
        {entry.receipt && <StatusText tone={entry.receipt.tone}>{entry.receipt.text}</StatusText>}
      </div>
      <time dateTime={new Date(entry.at).toISOString()} title={fullTimeFormat.format(entry.at)}>
        {(showDate ? fullTimeFormat : timeFormat).format(entry.at)}
      </time>
      <div className="admin-progress-content">
        <p>{entry.text}</p>
        {entry.stage && <p className="admin-progress-context">阶段 · {entry.stage}</p>}
        {entry.next && <p className="admin-progress-context">下一步 · {entry.next}</p>}
      </div>
    </li>
  );
}

export function TaskProgress({
  detail,
  memberName,
}: {
  detail: HistoryDetail;
  memberName: string;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [showTools, setShowTools] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const entries = progressEntries(detail, memberName);
  const filtered = entries.filter((entry) =>
    entry.category === 'tool' ? showTools : filter === 'all' || entry.category === filter,
  );
  const olderCount = Math.max(0, filtered.length - 6);
  const visible = expanded ? filtered : filtered.slice(0, 6);
  const newest = entries.at(0);
  const oldest = entries.at(-1);
  const showDate =
    newest !== undefined &&
    oldest !== undefined &&
    dayFormat.format(newest.at) !== dayFormat.format(oldest.at);

  return (
    <section className="admin-task-progress">
      <div className="admin-progress-toolbar">
        <div role="group" aria-label="进展筛选" className="admin-progress-filters">
          {filters.map(({ id, label }) => (
            <Button
              key={id}
              label={label}
              pressed={filter === id}
              onActivate={() => {
                setFilter(id);
                setExpanded(false);
              }}
            />
          ))}
        </div>
        <Checkbox label="显示工具活动" checked={showTools} onCheckedChange={setShowTools} />
      </div>
      {visible.length > 0 ? (
        <ol className="admin-progress-list" aria-label="任务进展">
          {visible.map((entry) => (
            <ProgressItem key={entry.key} entry={entry} showDate={showDate} />
          ))}
        </ol>
      ) : (
        <StatusText>{filter === 'all' ? '暂无进展记录' : '暂无匹配的记录'}</StatusText>
      )}
      {olderCount > 0 && (
        <Button
          label={expanded ? '收起较早记录' : `查看较早的 ${olderCount} 条记录`}
          className="admin-progress-more"
          variant="ghost"
          expanded={expanded}
          onActivate={() => setExpanded(!expanded)}
        />
      )}
    </section>
  );
}
