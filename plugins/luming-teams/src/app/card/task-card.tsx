import { ChevronDown, Circle, CircleDot, Clock } from 'lucide-react';
import type { CardView } from '../../contracts/card.ts';
import type { CardState } from '../../bridge/mcp/card.ts';
import { Avatar, StatusText } from '../ui/index.ts';
import { dateLabel, taskStatusDisplay, TaskStatusText } from '../ui/task-display.tsx';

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
        {task.review && (
          <div>
            <h3>主代理验收</h3>
            <p className="review-note">{task.review.summary}</p>
          </div>
        )}
        {task.errorMessage && <p className="review-note">{task.errorMessage}</p>}
        {task.status === 'interrupted' && (
          <p className="muted">请先核对工作现场，再决定是否重新执行。</p>
        )}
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
      <span className="review-progress">
        <StatusText tone={taskStatusDisplay[task.status].tone} className="review-count">
          {task.review.passed} / {task.review.total} 项通过
        </StatusText>
        {task.status === 'rejected' && (
          <span className="review-summary">{task.review.summary}</span>
        )}
      </span>
    );
  }

  return <span>{task.progressMessage || taskStatusDisplay[task.status].label}</span>;
}

export function TaskCard({ state }: { state: CardState }) {
  const task = state.task;
  if (!task) {
    const message =
      state.connection === 'unavailable' ? '暂时无法取得任务状态。' : '正在获取任务状态…';

    return (
      <section className="card empty" role="status">
        {message}
      </section>
    );
  }

  const name = task.memberName || '团队成员';
  const model = task.modelName || task.modelId;
  return (
    <section className="card" aria-label="鹿鸣团队协作任务">
      <header className="card-header">
        <h2>{task.title}</h2>
        <div className="status" data-status={task.status} role="status" aria-live="polite">
          <TaskStatusText status={task.status} />
        </div>
      </header>
      <div className="identity">
        <Avatar avatar={task.avatar} label={name} className="card-avatar" />
        <div className="identity-text">
          <span className="member">{name}</span>
          {model && <span className="model">{model}</span>}
        </div>
      </div>
      <Milestones task={task} />
      {state.connection === 'unavailable' && (
        <p className="connection-error" role="status">
          连接暂不可用，显示上次确认的状态
        </p>
      )}
      <div className="card-feedback">
        <div className="progress" role="status" aria-live="polite">
          <Progress task={task} />
        </div>
        <TaskDetails task={task} />
      </div>
    </section>
  );
}
