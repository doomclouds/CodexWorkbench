import { ChevronDown, Circle, CircleDot, Clock, FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CardView, TimelineEvent } from '../../contracts/card.ts';
import { isFinal, type CardState } from '../../bridge/mcp/card.ts';
import { Avatar, StatusText } from '../ui/index.ts';
import { dateLabel, taskStatusDisplay, TaskStatusText } from '../ui/task-display.tsx';
import { Markdown } from '../ui/markdown.tsx';
import { TaskTimeline } from '../ui/task-timeline.tsx';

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
}: {
  task: CardView;
  now: number;
  showUnavailable?: boolean;
}) {
  const end = task.status === 'running' ? now : (task.submittedAt ?? task.finishedAt);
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
  if (!model && task.reasoningEffort === undefined) {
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
  failureEvent,
}: {
  task: CardView;
  now: number;
  failureEvent?: TimelineEvent;
}) {
  const recent = latestActivity(task);
  const repeated = repeatsFailure(task, recent);
  if (repeated && recent.at === failureEvent?.at) {
    return null;
  }

  const when =
    task.status === 'running'
      ? relativeLabel(Math.max(0, Math.floor((now - recent.at) / 1000)))
      : dateLabel(recent.at);

  return (
    <div className="task-recent">
      <span className="task-recent-message">
        <FileText aria-hidden="true" />
        <span>{repeated ? taskStatusDisplay[task.status].label : recent.message}</span>
      </span>
      <span className="task-recent-time" title={dateLabel(recent.at)}>
        {when}
      </span>
    </div>
  );
}

function TaskDetailsContent({
  task,
  showReviewCount = false,
  events = task.events,
}: {
  task: CardView;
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
      {events && events.length > 0 && (
        <div className="task-activity">
          <h3>执行时间线</h3>
          <TaskTimeline events={events} compact />
        </div>
      )}
    </>
  );
}

function TaskDetails({ task }: { task: CardView }) {
  return (
    <details className="details">
      <summary aria-label="任务详情">
        <span className="detail-control">
          任务详情
          <ChevronDown aria-hidden="true" />
        </span>
      </summary>
      <div className="detail-content">
        <TaskDetailsContent task={task} />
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

function Progress({ task }: { task: CardView }) {
  if (task.review) {
    return (
      <div className="review-progress">
        <StatusText tone={taskStatusDisplay[task.status].tone} className="review-count">
          {task.review.passed} / {task.review.total} 项通过
        </StatusText>
        {task.status === 'rejected' && (
          <div className="review-summary">
            <Markdown text={task.review.summary} />
          </div>
        )}
      </div>
    );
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

function SingleTaskCard({
  task,
  connection,
}: {
  task: CardView;
  connection: CardState['connection'];
}) {
  const { cardRef, now } = useCardClock(task.status === 'running');
  const name = task.memberName || '团队成员';
  const unconfirmed = connection !== 'connected' && task.status === 'queued';
  const hint = connection === 'waiting' ? '正在核对任务状态' : '请在「任务」中查看最新进度';
  return (
    <section ref={cardRef} className="card" aria-label="鹿鸣团队协作任务">
      <header className="card-header">
        <h2>{task.title}</h2>
        <div className="card-state">
          <div
            className="status"
            data-status={unconfirmed ? connection : task.status}
            role="status"
            aria-live="polite"
          >
            {unconfirmed ? pendingLabel(connection) : <TaskStatusText status={task.status} />}
          </div>
          <TaskElapsed task={task} now={now} />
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
      <TaskSilence task={task} now={now} />
      <div className="card-feedback">
        <div className="progress" role="status" aria-live="polite">
          {unconfirmed ? hint : <Progress task={task} />}
        </div>
        <TaskDetails task={task} />
      </div>
    </section>
  );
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
  const { label, tone, icon: Icon } = taskStatusDisplay[task.status];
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
        <span className="group-identity">
          <span className="group-name">{name}</span>
          <span className="group-task-title">{task.title}</span>
          {!unconfirmed && <TaskSilence task={task} now={now} />}
        </span>
        <span
          className="group-status"
          data-status={unconfirmed ? connection : task.status}
          role="status"
        >
          {unconfirmed ? (
            pendingLabel(connection)
          ) : (
            <StatusText tone={tone}>
              <Icon
                aria-hidden="true"
                className={task.status === 'running' ? 'teams-ui-spinner' : undefined}
              />
              {task.status === 'accepted' ? '已通过' : label}
            </StatusText>
          )}
        </span>
        {unconfirmed ? (
          <span className="task-elapsed">—</span>
        ) : (
          <TaskElapsed task={task} now={now} showUnavailable />
        )}
        <ChevronDown className="group-chevron" aria-hidden="true" />
      </summary>
      <div className="group-member-detail">
        <TaskModel task={task} />
        {!unconfirmed && <TaskRecent task={task} now={now} failureEvent={failureEvent} />}
        <TaskDetailsContent task={task} events={events} showReviewCount />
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
  const outcomeLabels = {
    ...(running
      ? { running: '执行中' }
      : { queued: '排队中', submitted: '待验收', accepted: '通过' }),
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
      : outcomes.join(' · ');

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
