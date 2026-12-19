import type { CardView } from '../../contracts/card.ts';
import type { CardState } from '../../bridge/mcp/card.ts';

const labels: Record<CardView['status'], string> = {
  queued: '等待执行',
  running: '执行中',
  submitted: '待验收',
  accepted: '验收通过',
  rejected: '验收未通过',
  failed: '执行失败',
  cancelled: '已取消',
  interrupted: '已中断',
};

function dateLabel(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(timestamp);
}

function TaskDetails({ task }: { task: CardView }) {
  return (
    <details className="details">
      <summary>任务详情</summary>
      <dl className="detail-grid">
        <dt>创建时间</dt>
        <dd>{dateLabel(task.createdAt)}</dd>
        <dt>更新时间</dt>
        <dd>{dateLabel(task.updatedAt)}</dd>
        {task.modelId && (
          <>
            <dt>执行模型</dt>
            <dd>{task.modelId}</dd>
          </>
        )}
      </dl>
      {task.review && <p className="review-note">{task.review.summary}</p>}
      {task.errorMessage && <p className="review-note">{task.errorMessage}</p>}
      {task.status === 'interrupted' && (
        <p className="muted">请先核对工作现场，再决定是否重新执行。</p>
      )}
    </details>
  );
}

function Progress({ task }: { task: CardView }) {
  if (task.review) {
    return (
      <p className="progress">
        {task.review.passed} / {task.review.total} 项通过
      </p>
    );
  }

  return <p className="progress">{task.progressMessage || labels[task.status]}</p>;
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
  return (
    <section className="card" aria-label="鹿鸣团队协作任务">
      <header className="card-header">
        <div className="avatar" aria-hidden="true">
          {Array.from(name)[0]}
        </div>
        <div className="identity">
          <div className="member">{name}</div>
          <div className="model">{task.modelId || '鹿鸣团队'}</div>
        </div>
        <div className="status" data-status={task.status}>
          <span className="status-dot" aria-hidden="true" />
          {labels[task.status]}
        </div>
      </header>
      <h2>{task.title}</h2>
      <div className="activity" role="status" aria-live="polite">
        <Progress task={task} />
        {state.connection === 'unavailable' && (
          <p className="connection-error">连接暂不可用 · 显示最近一次已确认的状态</p>
        )}
      </div>
      <TaskDetails task={task} />
    </section>
  );
}
