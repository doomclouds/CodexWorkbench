import { pendingCommunication } from '../ui/task-communication.ts';
import { ChevronDown, Circle, CircleDot, Clock, FileText, SquareTerminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CardView, TimelineEvent } from '../../contracts/card.ts';
import { unresolvedCommunication, type TaskMessage } from '../../contracts/communication.ts';
import { isFinal, type CardState } from '../../bridge/mcp/card.ts';
import { Avatar, StatusText } from '../ui/index.ts';
import { dateLabel, taskStatusDisplay, TaskStatusText } from '../ui/task-display.tsx';
import { Markdown } from '../ui/markdown.tsx';
import { TaskTimeline } from '../ui/task-timeline.tsx';
import {
  messageLabel,
  messageStatusLabel,
  reportNumber,
  TaskMessageHistory,
} from './message-display.tsx';

const stepStatus = {
  pending: { label: '尚未开始', tone: 'muted', icon: Circle },
  queued: { label: '等待', tone: 'muted', icon: Clock },
  done: { label: '已完成', tone: 'muted', icon: Circle },
  active: { label: '执行中', tone: 'link', icon: CircleDot },
  awaiting: taskStatusDisplay.submitted,
  rejected: taskStatusDisplay.rejected,
  failed: taskStatusDisplay.failed,
  cancelled: taskStatusDisplay.cancelled,
  interrupted: taskStatusDisplay.interrupted,
} as const;

type StepStatus = keyof typeof stepStatus;
type MilestoneState = readonly [StepStatus, StepStatus, StepStatus];

function milestones(task: CardView): MilestoneState {
  switch (task.status) {
    case 'queued':
      return ['queued', 'pending', 'pending'];
    case 'running':
      return task.dispatched ? ['done', 'active', 'pending'] : ['active', 'pending', 'pending'];
    case 'submitted':
      return ['done', 'done', 'awaiting'];
    case 'accepted':
      return ['done', 'done', 'done'];
    case 'rejected':
      return ['done', 'done', 'rejected'];
    case 'failed':
    case 'cancelled':
    case 'interrupted':
      return task.dispatched
        ? ['done', task.status, 'pending']
        : [task.status, 'pending', 'pending'];
  }
}

function Milestones({ task }: { task: CardView }) {
  const steps = milestones(task);
  const labels = ['委派', '交付', '验收'];

  return (
    <ol className="milestones" aria-label="任务进展">
      {steps.map((step, index) => {
        const { icon: Icon, label, tone } = stepStatus[step];

        return (
          <li key={labels[index]} data-step={step} aria-label={labels[index] + ' ' + label}>
            <StatusText tone={tone} className="milestone">
              <Icon aria-hidden="true" />
              <span>{labels[index]}</span>
            </StatusText>
          </li>
        );
      })}
    </ol>
  );
}

function useCardClock(running: boolean) {
  const cardRef = useRef<HTMLElement>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const ownerDocument = cardRef.current?.ownerDocument;
    if (!running || !ownerDocument) {
      return;
    }

    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => setNow(Date.now());
    const restart = () => {
      clearInterval(timer);
      if (!ownerDocument.hidden) {
        timer = setInterval(update, 1000);
      }
    };
    const onVisibilityChange = () => {
      if (!ownerDocument.hidden) {
        update();
      }
      restart();
    };
    restart();
    ownerDocument.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(timer);
      ownerDocument.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [running]);

  return { cardRef, now };
}

function durationLabel(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const clock = [minutes, seconds % 60].map((part) => String(part).padStart(2, '0')).join(':');
  return hours ? String(hours).padStart(2, '0') + ':' + clock : clock;
}

function TaskElapsed({
  task,
  now,
  showUnavailable = false,
  historical = false,
}: {
  task: CardView;
  now: number;
  showUnavailable?: boolean;
  historical?: boolean;
}) {
  const runningEnd = historical ? task.updatedAt : now;
  const end = task.status === 'running' ? runningEnd : (task.submittedAt ?? task.finishedAt);

  if (task.startedAt === undefined || end === undefined) {
    return showUnavailable ? (
      <span className="task-elapsed" title="暂无执行耗时">
        —
      </span>
    ) : null;
  }

  const seconds = Math.max(0, Math.floor((end - task.startedAt) / 1000));
  return (
    <time className="task-elapsed" dateTime={'PT' + seconds + 'S'} title="执行耗时">
      {durationLabel(seconds)}
    </time>
  );
}

function TaskModel({ task }: { task: CardView }) {
  const model = task.modelName || task.modelId;
  if (!model && task.reasoningEffort === undefined && !task.access) {
    return null;
  }

  return (
    <span className="model">
      {model && <span>{model}</span>}
      {task.reasoningEffort !== undefined && (
        <span className="reasoning-effort" title="推理强度">
          {model && ' · '}
          {task.reasoningEffort || '默认（空字符串）'}
        </span>
      )}
      {task.access && (
        <span>
          {(model || task.reasoningEffort !== undefined) && ' · '}
          {task.access === 'read-only' ? '只读' : '工作区可读写'}
        </span>
      )}
    </span>
  );
}

function latestEvent(task: CardView) {
  return task.events?.reduce<TimelineEvent | undefined>(
    (previous, event) => (!previous || event.sequence > previous.sequence ? event : previous),
    undefined,
  );
}

function latestActivity(task: CardView) {
  const latest = latestEvent(task);
  if (latest && latest.at >= task.updatedAt) {
    return latest;
  }

  return {
    kind: task.status,
    at: task.updatedAt,
    message: task.progressMessage || taskStatusDisplay[task.status].label,
  };
}

function repeatsFailure(task: CardView, activity: Pick<TimelineEvent, 'kind' | 'message'>) {
  return (
    (task.status === 'failed' || task.status === 'interrupted') &&
    activity.kind === task.status &&
    Boolean(task.errorMessage) &&
    activity.message === task.errorMessage
  );
}

function relativeLabel(seconds: number) {
  if (seconds < 10) {
    return '刚刚';
  }
  if (seconds < 60) {
    return seconds + ' 秒前';
  }
  if (seconds < 3600) {
    return Math.floor(seconds / 60) + ' 分钟前';
  }

  return Math.floor(seconds / 3600) + ' 小时前';
}

function TaskSilence({ task, now }: { task: CardView; now: number }) {
  const seconds = Math.max(0, Math.floor((now - latestActivity(task).at) / 1000));
  if (task.status !== 'running' || seconds < 60) {
    return null;
  }

  const stalled = seconds >= 180;
  return (
    <span className="task-silence" data-level={stalled ? 'stalled' : 'quiet'} role="status">
      {stalled ? '持续未收到更新，请留意任务状态 · ' : ''}
      最近活动于 {relativeLabel(seconds)}
    </span>
  );
}

function TaskRecent({
  task,
  now,
  connected,
  failureEvent,
}: {
  task: CardView;
  now: number;
  connected: boolean;
  failureEvent?: TimelineEvent;
}) {
  const recent = latestActivity(task);
  const repeated = repeatsFailure(task, recent);
  if (repeated && recent.at === failureEvent?.at) {
    return null;
  }

  const when =
    task.status === 'running' && connected
      ? relativeLabel(Math.max(0, Math.floor((now - recent.at) / 1000)))
      : dateLabel(recent.at);

  return (
    <div className="task-recent">
      <span className="task-recent-message">
        <FileText aria-hidden="true" />
        <span>
          {!connected && '上次活动 · '}
          {repeated ? taskStatusDisplay[task.status].label : recent.message}
        </span>
      </span>
      <span className="task-recent-time" title={dateLabel(recent.at)}>
        {when}
      </span>
    </div>
  );
}

function previewMessage(task: CardView, connected: boolean) {
  if (task.unresolvedCommunication) {
    return undefined;
  }

  const pending = connected ? pendingCommunication(task) : undefined;
  if (pending) {
    return pending.message;
  }
  if (task.review || task.deliverySummary) {
    return undefined;
  }
  if (task.status !== 'running') {
    return task.messages?.findLast((message) => message.kind === 'report');
  }

  return task.messages?.at(-1);
}

function MessagePreview({
  task,
  message,
  now,
  connected,
}: {
  task: CardView;
  message: TaskMessage;
  now: number;
  connected: boolean;
}) {
  const number = reportNumber(task, message);
  const status = messageStatusLabel(message);
  const awaiting = connected && pendingCommunication(task)?.message.sequence === message.sequence;
  const kind = awaiting && message.kind === 'decision' ? '需要你决定' : messageLabel(message);
  const label = `${connected ? '' : '上次'}${kind}${number === undefined ? '' : ` · 第 ${number} 次`}${status ? ` · ${status}` : ''}`;
  const time =
    connected && task.status === 'running'
      ? relativeLabel(Math.max(0, Math.floor((now - message.at) / 1000)))
      : dateLabel(message.at);

  return (
    <div className="message-preview" data-awaiting={awaiting || undefined}>
      <div className="preview-metadata">
        <span className="preview-label">{label}</span>
        <time dateTime={new Date(message.at).toISOString()} title={dateLabel(message.at)}>
          {time}
        </time>
      </div>
      <p className="preview-message">
        {message.text}
        {awaiting && message.kind === 'decision' && (
          <span className="decision-hint"> 请在当前对话答复。</span>
        )}
      </p>
      {message.stage && <p className="preview-context">阶段 · {message.stage}</p>}
      {message.next && <p className="preview-context">下一步 · {message.next}</p>}
    </div>
  );
}

function ToolActivity({ task, connected }: { task: CardView; connected: boolean }) {
  const latest = task.events?.findLast((event) => event.kind.startsWith('tool_'));
  if (!latest) {
    return <span className="tool-activity">暂无近期工具活动</span>;
  }

  const historical =
    !connected || task.status !== 'running' || latestEvent(task)?.sequence !== latest.sequence;
  const label = historical ? `上次工具活动 · ${latest.message}` : latest.message;
  return (
    <span className="tool-activity" title={`${label} · ${dateLabel(latest.at)}`}>
      <SquareTerminal aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function TaskDetailsContent({
  task,
  preview,
  showReviewCount = false,
  events = task.events,
}: {
  task: CardView;
  preview?: TaskMessage;
  showReviewCount?: boolean;
  events?: readonly TimelineEvent[];
}) {
  return (
    <>
      {task.review && (
        <div>
          <h3>主代理验收</h3>
          {showReviewCount && (
            <StatusText tone={taskStatusDisplay[task.status].tone} className="review-count">
              {task.review.passed} / {task.review.total} 项通过
            </StatusText>
          )}
          <Markdown text={task.review.summary} />
        </div>
      )}
      {!task.review && task.deliverySummary && (
        <div>
          <h3>成员交付</h3>
          <Markdown text={task.deliverySummary} />
        </div>
      )}
      {task.errorMessage && (
        <div>
          <h3>失败原因</h3>
          <p className="review-note" data-tone="danger">
            {task.errorMessage}
          </p>
        </div>
      )}
      {task.status === 'interrupted' && (
        <p className="muted">请先核对工作现场，再决定是否重新执行。</p>
      )}
      <TaskMessageHistory task={task} preview={preview} />
      {task.communication === false && <p className="muted">当前执行不支持双向通信。</p>}
      {events && events.length > 0 && (
        <div className="task-activity">
          <h3>执行时间线</h3>
          <TaskTimeline events={events} compact />
        </div>
      )}
    </>
  );
}

function TaskDetails({ task, preview }: { task: CardView; preview?: TaskMessage }) {
  return (
    <details className="details">
      <summary aria-label="任务详情">
        <span className="detail-control">
          任务详情
          <ChevronDown aria-hidden="true" />
        </span>
      </summary>
      <div className="detail-content">
        <TaskDetailsContent task={task} preview={preview} />
        <dl className="detail-grid">
          <dt>创建时间</dt>
          <dd>{dateLabel(task.createdAt)}</dd>
          <dt>更新时间</dt>
          <dd>{dateLabel(task.updatedAt)}</dd>
        </dl>
      </div>
    </details>
  );
}

function Progress({
  task,
  message,
  now,
  connected,
}: {
  task: CardView;
  message?: TaskMessage;
  now: number;
  connected: boolean;
}) {
  if (task.unresolvedCommunication) {
    return (
      <span className="review-note" data-tone="warning">
        {unresolvedCommunication}
      </span>
    );
  }
  if (task.review) {
    return (
      <div className="review-progress">
        <StatusText tone={taskStatusDisplay[task.status].tone} className="review-count">
          {task.review.passed} / {task.review.total} 项通过
        </StatusText>
        {task.review.summary && (
          <div className="review-summary">
            <Markdown text={task.review.summary} />
          </div>
        )}
      </div>
    );
  }
  if (task.deliverySummary) {
    return (
      <div className="message-preview">
        <div className="preview-metadata">
          <span className="preview-label">成员交付</span>
        </div>
        <p className="preview-message">{task.deliverySummary}</p>
      </div>
    );
  }
  if (message) {
    return <MessagePreview task={task} message={message} now={now} connected={connected} />;
  }

  return <span>{task.progressMessage || taskStatusDisplay[task.status].label}</span>;
}

function ConnectionNotice({ connection }: { connection: CardState['connection'] }) {
  return connection === 'unavailable' ? (
    <p className="connection-error" role="status">
      连接暂不可用，显示上次确认的状态
    </p>
  ) : null;
}

function pendingLabel(connection: CardState['connection']) {
  return connection === 'waiting' ? '正在同步' : '状态暂不可用';
}

function CommunicationStatus({
  task,
  group = false,
  connected,
}: {
  task: CardView;
  group?: boolean;
  connected: boolean;
}) {
  const waiting = connected ? pendingCommunication(task) : undefined;
  if (waiting) {
    return (
      <StatusText tone="warning">
        <Clock aria-hidden="true" />
        {waiting.label}
      </StatusText>
    );
  }

  if (group && task.status === 'accepted') {
    const Icon = taskStatusDisplay.accepted.icon;
    return (
      <StatusText tone="success">
        <Icon aria-hidden="true" />
        已通过
      </StatusText>
    );
  }
  if (!connected && task.status === 'running') {
    const Icon = taskStatusDisplay.running.icon;
    return (
      <StatusText tone="muted">
        <Icon aria-hidden="true" />
        执行中
      </StatusText>
    );
  }
  return <TaskStatusText status={task.status} />;
}

function SingleTaskCard({
  task,
  connection,
}: {
  task: CardView;
  connection: CardState['connection'];
}) {
  const connected = connection !== 'unavailable';
  const { cardRef, now } = useCardClock(task.status === 'running' && connected);
  const name = task.memberName || '团队成员';
  const unconfirmed = connection !== 'connected' && task.status === 'queued';
  const hint = connection === 'waiting' ? '正在核对任务状态' : '请在「任务」中查看最新进度';
  const preview = previewMessage(task, connected);
  const waiting = connected ? pendingCommunication(task) : undefined;
  return (
    <section ref={cardRef} className="card" aria-label="鹿鸣团队协作任务">
      <header className="card-header">
        <h2>{task.title}</h2>
        <div className="card-state">
          <div
            className="status"
            data-status={unconfirmed ? connection : task.status}
            data-waiting={waiting?.label || undefined}
            role="status"
            aria-live="polite"
          >
            {unconfirmed ? (
              pendingLabel(connection)
            ) : (
              <CommunicationStatus task={task} connected={connected} />
            )}
          </div>
          <TaskElapsed task={task} now={now} historical={!connected} />
        </div>
      </header>
      <div className="identity">
        <Avatar avatar={task.avatar} label={name} className="card-avatar" />
        <div className="identity-text">
          <span className="member">{name}</span>
          <TaskModel task={task} />
        </div>
      </div>
      {!unconfirmed && <Milestones task={task} />}
      {!unconfirmed && <ConnectionNotice connection={connection} />}
      {connected && !waiting && <TaskSilence task={task} now={now} />}
      <div className="progress" role="status" aria-live="polite">
        {unconfirmed ? (
          hint
        ) : (
          <Progress task={task} message={preview} now={now} connected={connected} />
        )}
      </div>
      <div className="card-feedback">
        {!unconfirmed && <ToolActivity task={task} connected={connected} />}
        <TaskDetails task={task} preview={preview} />
      </div>
    </section>
  );
}

function GroupPreview({
  task,
  preview,
  now,
  connected,
  failureEvent,
}: {
  task: CardView;
  preview?: TaskMessage;
  now: number;
  connected: boolean;
  failureEvent?: TimelineEvent;
}) {
  if (task.review) {
    return (
      <p className="group-review-preview">
        <span className="preview-label">验收结论 · </span>
        {task.review.summary}
      </p>
    );
  }
  if (task.deliverySummary || preview || task.unresolvedCommunication) {
    return <Progress task={task} message={preview} now={now} connected={connected} />;
  }

  return <TaskRecent task={task} now={now} connected={connected} failureEvent={failureEvent} />;
}

function GroupMember({
  task,
  now,
  connection,
}: {
  task: CardView;
  now: number;
  connection: CardState['connection'];
}) {
  const unconfirmed =
    !isFinal(task) &&
    (connection === 'unavailable' || (connection === 'waiting' && task.status === 'queued'));
  const name = task.memberName || '团队成员';
  const { label } = taskStatusDisplay[task.status];
  const connected = connection !== 'unavailable';
  const preview = previewMessage(task, connected);
  const waiting = connected ? pendingCommunication(task) : undefined;
  const showPreview = !(unconfirmed && task.status === 'queued');
  const latest = latestEvent(task);
  const failureEvent = latest && repeatsFailure(task, latest) ? latest : undefined;
  const events = failureEvent
    ? task.events?.map((event) =>
        event.sequence === failureEvent.sequence ? { ...event, message: label } : event,
      )
    : task.events;

  return (
    <details className="group-member" data-task-id={task.taskId}>
      <summary>
        <Avatar avatar={task.avatar} label={name} size="profile" className="group-avatar" />
        <div className="group-identity">
          <div className="group-member-header">
            <span className="group-name">{name}</span>
            <span className="group-task-title">{task.title}</span>
            <span className="group-state">
              <span
                className="group-status"
                data-status={unconfirmed ? connection : task.status}
                data-waiting={waiting?.label || undefined}
                role="status"
              >
                {unconfirmed ? (
                  pendingLabel(connection)
                ) : (
                  <CommunicationStatus task={task} group connected={connected} />
                )}
              </span>
              {unconfirmed ? (
                <span className="task-elapsed">—</span>
              ) : (
                <TaskElapsed task={task} now={now} showUnavailable />
              )}
            </span>
          </div>
          {showPreview && (
            <div className="group-preview">
              <GroupPreview
                task={task}
                preview={preview}
                now={now}
                connected={connected}
                failureEvent={failureEvent}
              />
            </div>
          )}
          {!unconfirmed && !waiting && <TaskSilence task={task} now={now} />}
        </div>
        <ChevronDown className="group-chevron" aria-hidden="true" />
      </summary>
      <div className="group-member-detail">
        <TaskModel task={task} />
        <TaskDetailsContent task={task} preview={preview} events={events} showReviewCount />
        <div className="group-activity-footer">
          <ToolActivity task={task} connected={connected} />
        </div>
      </div>
    </details>
  );
}

function GroupTaskCard({
  group,
  connection,
}: {
  group: NonNullable<CardState['group']>;
  connection: CardState['connection'];
}) {
  const running = group.tasks.filter((task) => task.status === 'running').length;
  const { cardRef, now } = useCardClock(running > 0 && connection !== 'unavailable');
  const waiting = group.tasks.flatMap((task) => {
    const pending = pendingCommunication(task);
    return pending ? [pending.label] : [];
  });
  const waitingCounts = [...new Set(waiting)].map((label) => {
    const count = waiting.filter((item) => item === label).length;

    return label.startsWith('等') ? `${count} 人${label}` : `${count} 条${label}`;
  });
  const activeLabels = waiting.length ? {} : { running: '执行中' };
  const outcomeLabels = {
    ...(running ? activeLabels : { queued: '排队中', submitted: '待验收', accepted: '通过' }),
    rejected: '未通过',
    failed: '失败',
    cancelled: '取消',
    interrupted: '中断',
  };
  const outcomes = Object.entries(outcomeLabels).flatMap(([status, label]) => {
    const count = group.tasks.filter((task) => task.status === status).length;
    return count ? [count + ' 人' + label] : [];
  });
  const summary =
    connection === 'unavailable' ||
    (connection === 'waiting' && group.tasks.some((task) => task.status === 'queued'))
      ? pendingLabel(connection)
      : [...waitingCounts, ...outcomes].join(' · ');

  return (
    <section ref={cardRef} className="card group-card" aria-label="鹿鸣团队协作任务组">
      <header className="group-summary">
        <h2>{group.title}</h2>
        <span className="group-count" role="status">
          {group.tasks.length} 位成员 · {summary}
        </span>
      </header>
      {connection === 'unavailable' && (
        <p className="connection-error" role="status">
          请在「任务」中查看最新进度
        </p>
      )}
      <div className="group-members">
        {group.tasks.map((task) => (
          <GroupMember key={task.taskId} task={task} now={now} connection={connection} />
        ))}
      </div>
    </section>
  );
}

export function TaskCard({ state }: { state: CardState }) {
  if (state.group) {
    return <GroupTaskCard group={state.group} connection={state.connection} />;
  }
  if (state.task) {
    return <SingleTaskCard task={state.task} connection={state.connection} />;
  }

  const message =
    state.connection === 'unavailable' ? '暂时无法取得任务状态。' : '正在获取任务状态…';

  return (
    <section className="card empty" role="status">
      {message}
    </section>
  );
}
