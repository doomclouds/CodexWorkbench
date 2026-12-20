import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Folder } from 'lucide-react';
import type { HistoryDetail } from '../../contracts/admin.ts';
import { statuses, type TaskStatus } from '../../contracts/task.ts';
import { Button, Select, StatusText } from '../ui/index.ts';
import { dateLabel, taskStatusDisplay, TaskStatusText } from '../ui/task-display.tsx';
import { TaskTimeline } from '../ui/task-timeline.tsx';
import type { AdminController } from './controller.ts';
import { Markdown } from '../ui/markdown.tsx';
import './history.css';

const statusOptions = [
  { id: '', label: '全部状态' },
  ...statuses.map((id) => ({ id, label: taskStatusDisplay[id].label })),
];

const checkDisplay = {
  passed: { tone: 'success', label: '通过' },
  failed: { tone: 'danger', label: '未通过' },
  unverified: { tone: 'warning', label: '未核实' },
} as const;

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

  const member = state.catalog?.members.find((item) => item.id === history?.memberId);
  if (!history || !member) {
    return null;
  }

  return (
    <>
      <div className="admin-pane-scroll" hidden={Boolean(history.detailId)}>
        <Button
          label={member.name}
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
          <h2>{state.catalog?.projectName}</h2>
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

function EvidenceList({
  label,
  items,
}: {
  label: string;
  items: readonly { kind: string; description: string }[];
}) {
  if (!items.length) {
    return null;
  }

  return (
    <div>
      <h4>{label}</h4>
      <ul>
        {items.map((item, index) => (
          <li key={index}>
            <span>{item.kind}</span>
            <Markdown text={item.description} />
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
          {delivery.summary && <Markdown text={delivery.summary} />}
          <Markdown text={delivery.content} />
          {!!delivery.artifacts.length && (
            <div>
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
          <EvidenceList label="交付证据" items={delivery.evidence} />
          {!!delivery.limitations.length && (
            <div>
              <h4>限制</h4>
              <ul>
                {delivery.limitations.map((item, index) => (
                  <li key={index}>
                    <Markdown text={item} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <StatusText>暂无交付</StatusText>
      )}
      {detail.partialOutput && !delivery && (
        <div>
          <h4>部分回复</h4>
          <Markdown text={detail.partialOutput} />
        </div>
      )}
    </section>
  );
}

function Review({ detail }: { detail: HistoryDetail }) {
  const review = detail.review;
  const checks = new Map(review?.checks.map((check) => [check.criterionId, check]));

  return (
    <section className="admin-detail-section">
      <h3>验收条件与结论</h3>
      {!review && <StatusText>暂无验收结论</StatusText>}
      <ul className="admin-review-list">
        {detail.request.acceptanceCriteria.map((criterion) => {
          const check = checks.get(criterion.id);

          return (
            <li key={criterion.id}>
              <div className="admin-criterion">
                <Markdown text={criterion.description} />
                {check && (
                  <StatusText tone={checkDisplay[check.result].tone}>
                    {checkDisplay[check.result].label}
                  </StatusText>
                )}
              </div>
              {check && <Markdown text={check.reason} />}
            </li>
          );
        })}
      </ul>
      {review && <EvidenceList label="验收证据" items={review.evidence} />}
      {review?.feedback && (
        <div>
          <h4>返工建议</h4>
          <Markdown text={review.feedback} />
        </div>
      )}
    </section>
  );
}

function Execution({ detail }: { detail: HistoryDetail }) {
  const {
    memberName,
    modelName,
    modelId,
    reasoningEffort,
    startedAt,
    dispatchStartedAt,
    finishedAt,
  } = detail;
  const dispatched = dispatchStartedAt !== null;

  return (
    <>
      {(memberName || modelName || modelId || reasoningEffort !== undefined) && (
        <dl className="admin-detail-metadata admin-execution">
          {memberName && (
            <div>
              <dt>{dispatched ? '执行成员' : '指定成员'}</dt>
              <dd>{memberName}</dd>
            </div>
          )}
          {(modelName || modelId) && (
            <div className="admin-execution-model">
              <dt>{dispatched ? '执行模型' : '配置模型'}</dt>
              <dd>
                {modelName && modelName !== modelId && <span>{modelName}</span>}
                {modelId && (
                  <code
                    tabIndex={0}
                    onFocus={({ currentTarget }) =>
                      currentTarget.ownerDocument.getSelection()?.selectAllChildren(currentTarget)
                    }
                  >
                    {modelId}
                  </code>
                )}
              </dd>
            </div>
          )}
          {reasoningEffort !== undefined && (
            <div>
              <dt>{dispatched ? '推理强度' : '配置推理强度'}</dt>
              <dd>{reasoningEffort === '' ? '默认（空字符串）' : reasoningEffort}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="admin-task-times">
        <span>创建 {dateLabel(detail.createdAt)}</span>
        {startedAt !== null && <span>开始 {dateLabel(startedAt)}</span>}
        {dispatched && <span>派发 {dateLabel(dispatchStartedAt)}</span>}
        {finishedAt !== null && <span>结束 {dateLabel(finishedAt)}</span>}
      </div>
    </>
  );
}

function Timeline({ detail }: { detail: HistoryDetail }) {
  const [expanded, setExpanded] = useState(false);
  const olderCount = Math.max(0, detail.events.length - 6);
  const events = expanded ? detail.events : detail.events.slice(-6);

  return (
    <section className="admin-detail-section">
      <h3>执行时间线</h3>
      {olderCount > 0 && (
        <Button
          label={expanded ? '收起较早记录' : `查看较早的 ${olderCount} 条记录`}
          className="admin-timeline-toggle"
          variant="ghost"
          expanded={expanded}
          onActivate={() => setExpanded(!expanded)}
        />
      )}
      {events.length > 0 ? <TaskTimeline events={events} /> : <StatusText>暂无执行记录</StatusText>}
    </section>
  );
}

function TaskDetail({ detail }: { detail: HistoryDetail }) {
  const { request, review } = detail;

  return (
    <article className="admin-task-detail">
      <header>
        <div className="admin-task-title">
          <h2>{request.title}</h2>
          <TaskStatusText status={detail.status} />
        </div>
        {review && <Markdown text={review.summary} />}
        {detail.errorMessage && (
          <p className="admin-error" role="status">
            {detail.errorMessage}
          </p>
        )}
      </header>
      <Execution detail={detail} />
      <Timeline detail={detail} />
      <section className="admin-detail-section">
        <h3>任务目标</h3>
        <Markdown text={request.objective} />
        <h4>任务指令</h4>
        <Markdown text={request.instructions} />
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
