import { useLayoutEffect, useRef } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleStop,
  CircleX,
  Clock,
  Folder,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react';
import type { HistoryDetail } from '../../contracts/admin.ts';
import { statuses, type TaskStatus } from '../../contracts/task.ts';
import { Button, Select, StatusText } from '../ui/index.ts';
import type { AdminController } from './controller.ts';

const statusDisplay = {
  queued: { label: '排队中', tone: 'muted', icon: Clock },
  running: { label: '执行中', tone: 'link', icon: LoaderCircle },
  submitted: { label: '待验收', tone: 'warning', icon: Clock },
  accepted: { label: '验收通过', tone: 'success', icon: CircleCheck },
  rejected: { label: '验收未通过', tone: 'danger', icon: CircleX },
  failed: { label: '执行失败', tone: 'danger', icon: CircleAlert },
  cancelled: { label: '已取消', tone: 'muted', icon: CircleStop },
  interrupted: { label: '已中断', tone: 'warning', icon: TriangleAlert },
} as const;

const statusOptions = [
  { id: '', label: '全部状态' },
  ...statuses.map((id) => ({ id, label: statusDisplay[id].label })),
];

const checkDisplay = {
  passed: { tone: 'success', label: '通过' },
  failed: { tone: 'danger', label: '未通过' },
  unverified: { tone: 'warning', label: '未核实' },
} as const;

export function TaskStatusText({ status }: { status: TaskStatus }) {
  const { label, tone, icon: Icon } = statusDisplay[status];
  return (
    <StatusText tone={tone}>
      <Icon aria-hidden="true" />
      {label}
    </StatusText>
  );
}

function dateLabel(timestamp: number) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' }).format(
    timestamp,
  );
}

type State = ReturnType<AdminController['getState']>;

export function HistoryPanel({ state, controller }: { state: State; controller: AdminController }) {
  const history = state.history;
  const lastTarget = useRef<HTMLButtonElement>(null);
  const detailOpen = Boolean(history?.detailId);
  const previousDetail = useRef(detailOpen);
  useLayoutEffect(() => {
    if (previousDetail.current && !detailOpen) {
      lastTarget.current?.focus();
    }
    previousDetail.current = detailOpen;
  }, [detailOpen]);

  if (!history) {
    return null;
  }

  return (
    <>
      <div className="admin-pane-scroll" hidden={Boolean(history.detailId)}>
        <Button
          label={history.member.name}
          icon={<ArrowLeft />}
          variant="ghost"
          className="admin-back"
          autoFocus
          onActivate={() => controller.closeHistory()}
        />
        <header className="admin-pane-heading">
          <span className="admin-provider-icon" data-profile>
            <Folder aria-hidden="true" />
          </span>
          <h2>{history.projectName}</h2>
        </header>
        <section className="admin-history">
          <header className="admin-history-heading">
            <h3>任务历史</h3>
            <Select
              label="任务状态"
              className="admin-status-filter"
              value={history.filter ?? ''}
              options={statusOptions}
              onValueChange={(filter) =>
                void controller.loadHistory(filter ? (filter as TaskStatus) : undefined)
              }
              disabled={history.pending && !history.items.length}
            />
          </header>
          {history.error && (
            <div className="admin-error" role="alert">
              <p>{history.error}</p>
              <Button
                label="重新读取"
                onActivate={() => void controller.loadHistory(history.filter)}
              />
            </div>
          )}
          {history.pending && !history.items.length && (
            <p role="status" className="admin-muted">
              正在读取任务历史…
            </p>
          )}
          {!history.pending && !history.error && !history.items.length && (
            <p className="admin-empty-history">暂无任务记录</p>
          )}
          <ul className="admin-history-list">
            {history.items.map((task) => (
              <li key={task.id}>
                <button
                  className="admin-history-row"
                  type="button"
                  onClick={(event) => {
                    lastTarget.current = event.currentTarget;
                    controller
                      .openDetail(task.id)
                      .catch((error) => controller.reportHistoryError(error));
                  }}
                >
                  <strong>{task.title}</strong>
                  <TaskStatusText status={task.status} />
                  <time dateTime={new Date(task.createdAt).toISOString()}>
                    {dateLabel(task.createdAt)}
                  </time>
                  <ChevronRight aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {history.hasMore && (
            <div className="admin-history-more">
              <Button
                label="查看更多"
                busy={history.pending}
                onActivate={() => void controller.loadHistory(history.filter, true)}
              />
            </div>
          )}
        </section>
      </div>
      {history.detailId && (
        <div className="admin-pane-scroll" key={history.detailId}>
          <Button
            label="任务历史"
            icon={<ArrowLeft />}
            variant="ghost"
            className="admin-back"
            autoFocus
            onActivate={() => controller.closeDetail()}
          />
          {history.detailError && (
            <div className="admin-error" role="alert">
              <p>{history.detailError}</p>
              <Button
                label="重新读取"
                onActivate={() => void controller.openDetail(history.detailId!)}
              />
            </div>
          )}
          {!history.detail && !history.detailError && (
            <p role="status" className="admin-muted">
              正在读取任务详情…
            </p>
          )}
          {history.detail && <TaskDetail detail={history.detail} />}
        </div>
      )}
    </>
  );
}

function EvidenceList({ items }: { items: readonly { kind: string; description: string }[] }) {
  if (!items.length) {
    return null;
  }

  return (
    <div className="admin-detail-subsection">
      <h4>证据</h4>
      <ul>
        {items.map((item, index) => (
          <li key={index}>
            {item.kind} · {item.description}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Delivery({ detail }: { detail: HistoryDetail }) {
  const delivery = detail.delivery;
  return (
    <section className="admin-detail-section">
      <h3>成员交付</h3>
      {delivery ? (
        <>
          {delivery.summary && <p>{delivery.summary}</p>}
          <p className="admin-preformatted">{delivery.content}</p>
          {!!delivery.artifacts.length && (
            <div className="admin-detail-subsection">
              <h4>交付文件</h4>
              <ul>
                {delivery.artifacts.map((file, index) => (
                  <li key={index}>
                    {file.path}
                    {file.line ? ':' + file.line : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <EvidenceList items={delivery.evidence} />
          {!!delivery.limitations.length && (
            <div className="admin-detail-subsection">
              <h4>限制</h4>
              <ul>
                {delivery.limitations.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <StatusText>暂无交付</StatusText>
      )}
      {detail.errorMessage && (
        <p className="admin-error" role="status">
          {detail.errorMessage}
        </p>
      )}
      {detail.partialOutput && !delivery && (
        <p className="admin-preformatted">{detail.partialOutput}</p>
      )}
    </section>
  );
}

function Review({ detail }: { detail: HistoryDetail }) {
  const review = detail.review;
  return (
    <section className="admin-detail-section">
      <h3>Astra 验收</h3>
      {!review && <StatusText>暂无验收结论</StatusText>}
      {review && (
        <>
          <TaskStatusText status={review.decision === 'accept' ? 'accepted' : 'rejected'} />
          <p className="admin-preformatted">{review.summary}</p>
          <ul className="admin-review-list">
            {review.checks.map((check) => (
              <li key={check.criterionId}>
                <StatusText tone={checkDisplay[check.result].tone}>
                  {checkDisplay[check.result].label}
                </StatusText>
                <div>
                  <strong>
                    {detail.request.acceptanceCriteria.find(
                      (criterion) => criterion.id === check.criterionId,
                    )?.description ?? check.criterionId}
                  </strong>
                  <p>{check.reason}</p>
                </div>
              </li>
            ))}
          </ul>
          <EvidenceList items={review.evidence} />
          {review.feedback && <p className="admin-preformatted">{review.feedback}</p>}
        </>
      )}
    </section>
  );
}

function TaskDetail({ detail }: { detail: HistoryDetail }) {
  const { request } = detail;
  return (
    <article className="admin-task-detail">
      <header className="admin-task-title">
        <h2>{request.title}</h2>
        <TaskStatusText status={detail.status} />
      </header>
      <dl className="admin-detail-metadata">
        {detail.memberName && (
          <>
            <dt>执行成员</dt>
            <dd>{detail.memberName}</dd>
          </>
        )}
        {detail.modelId && (
          <>
            <dt>{detail.dispatchStartedAt === null ? '配置模型' : '模型'}</dt>
            <dd>{detail.modelId}</dd>
          </>
        )}
        {detail.reasoningEffort && (
          <>
            <dt>{detail.dispatchStartedAt === null ? '配置推理强度' : '推理强度'}</dt>
            <dd>{detail.reasoningEffort}</dd>
          </>
        )}
        <dt>创建时间</dt>
        <dd>{dateLabel(detail.createdAt)}</dd>
        {detail.finishedAt && (
          <>
            <dt>结束时间</dt>
            <dd>{dateLabel(detail.finishedAt)}</dd>
          </>
        )}
      </dl>
      <section className="admin-detail-section">
        <h3>任务目标</h3>
        <p className="admin-preformatted">{request.objective}</p>
        <h4>任务指令</h4>
        <p className="admin-preformatted">{request.instructions}</p>
        <h4>验收条件</h4>
        <ul>
          {request.acceptanceCriteria.map((criterion) => (
            <li key={criterion.id}>{criterion.description}</li>
          ))}
        </ul>
        {request.previousTaskId && (
          <p>
            {request.relation === 'retry' ? '重试任务' : '返工任务'} · {request.previousTaskId}
          </p>
        )}
      </section>
      <Delivery detail={detail} />
      <Review detail={detail} />
    </article>
  );
}
