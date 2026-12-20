import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ClipboardList, Clock } from 'lucide-react';
import type { HistoryDetail } from '../../contracts/admin.ts';
import type { GroupItem, TaskGroup } from '../../contracts/task-groups.ts';
import type { TaskStatus } from '../../contracts/task.ts';
import { Avatar, Button, StatusText, Tabs, type FocusHandle } from '../ui/index.ts';
import { dateLabel, taskStatusDisplay, TaskStatusText } from '../ui/task-display.tsx';
import { TaskTimeline } from '../ui/task-timeline.tsx';
import { Markdown } from '../ui/markdown.tsx';
import { permissionLabel } from './permission-labels.ts';
import { effortLabel } from './forms/model-labels.ts';
import './history.css';

const checkDisplay = {
  passed: { tone: 'success', label: '通过' },
  failed: { tone: 'danger', label: '未通过' },
  unverified: { tone: 'warning', label: '未核实' },
} as const;

interface TaskPanelProps {
  group: TaskGroup;
  detail?: HistoryDetail;
  detailId?: string;
  error?: string;
  onSelect: (id: string) => void;
  onBack: () => void;
  onDirectory: () => void;
  onRetry: () => void;
}

function groupDateLabel(timestamp: number, now: number) {
  const date = new Date(timestamp);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === today.toDateString()) {
    return '今天 ' + time;
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return '昨天 ' + time;
  }

  return dateLabel(timestamp);
}

function durationLabel(
  task: Pick<GroupItem, 'startedAt' | 'submittedAt' | 'finishedAt' | 'status'>,
  now: number,
) {
  if (task.startedAt === null) {
    return '—';
  }

  const end = task.submittedAt ?? task.finishedAt ?? (task.status === 'running' ? now : null);
  if (end === null) {
    return '—';
  }

  const elapsed = Math.max(0, Math.floor((end - task.startedAt) / 1000));
  const seconds = String(elapsed % 60).padStart(2, '0');
  const minutes = String(Math.floor(elapsed / 60) % 60).padStart(2, '0');
  const hours = Math.floor(elapsed / 3600);

  return (hours ? String(hours).padStart(2, '0') + ':' : '') + minutes + ':' + seconds;
}

function TaskPill({ status }: { status: TaskStatus }) {
  return (
    <span className="admin-task-pill" data-status={status}>
      <TaskStatusText status={status} />
    </span>
  );
}

export function groupStatuses(tasks: readonly GroupItem[]) {
  const outstanding = tasks.filter((task) => task.status !== 'accepted');
  const statuses = Map.groupBy(outstanding.length ? outstanding : tasks, (task) => task.status);
  return Array.from(statuses, ([status, items]) => ({
    status,
    people: new Set(items.map((item) => item.memberId)).size,
  }));
}

function GroupStatus({ tasks }: { tasks: readonly GroupItem[] }) {
  return (
    <div className="admin-batch-status" role="status">
      {groupStatuses(tasks).map(({ status, people }) => {
        const { label, icon: Icon } = taskStatusDisplay[status];
        return (
          <span key={status} className="admin-batch-status-item" data-status={status}>
            <Icon aria-hidden="true" />
            {people} 人{label}
          </span>
        );
      })}
    </div>
  );
}

interface BatchOverviewProps extends Pick<TaskPanelProps, 'group' | 'onSelect' | 'onDirectory'> {
  now: number;
  onRowRef: (id: string, element: HTMLButtonElement | null) => void;
}

function BatchOverview({ group, now, onRowRef, onSelect, onDirectory }: BatchOverviewProps) {
  const count = new Set(group.tasks.map((task) => task.memberId)).size;
  return (
    <>
      <Button
        label="返回任务目录"
        icon={<ArrowLeft />}
        variant="ghost"
        className="admin-back admin-back-directory"
        onActivate={onDirectory}
      />
      <header className="admin-batch-heading">
        <span className="admin-provider-icon" data-profile aria-hidden="true">
          <ClipboardList />
        </span>
        <div className="admin-batch-heading-title">
          <h2>{group.title}</h2>
          <div className="admin-batch-caption">
            <time dateTime={new Date(group.createdAt).toISOString()}>
              {groupDateLabel(group.createdAt, now)}
            </time>
            <span>{count} 位成员</span>
          </div>
        </div>
        <GroupStatus tasks={group.tasks} />
      </header>
      <section className="admin-batch-members">
        <h3>成员任务</h3>
        <ul className="admin-batch-tasks">
          {group.tasks.map((task) => (
            <li key={task.id}>
              <button
                ref={(element) => onRowRef(task.id, element)}
                type="button"
                className="admin-batch-task-row"
                onClick={() => onSelect(task.id)}
              >
                <span className="admin-batch-task-member">
                  <Avatar avatar={task.avatar} size="profile" />
                  <strong>{task.memberName}</strong>
                </span>
                <span className="admin-batch-task-title">{task.title}</span>
                <TaskPill status={task.status} />
                <span className="admin-batch-task-duration">{durationLabel(task, now)}</span>
                <span className="admin-batch-task-link">
                  详情 <ChevronRight aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!group.tasks.length && <p className="admin-empty-history">暂无成员任务</p>}
      </section>
    </>
  );
}

function TaskNavigation({
  group,
  detailId,
  onBack,
  onSelect,
}: Pick<TaskPanelProps, 'group' | 'detailId' | 'onBack' | 'onSelect'>) {
  const index = group.tasks.findIndex((task) => task.id === detailId);
  const previous = group.tasks[index - 1];
  const next = group.tasks[index + 1];
  const previousButton = useRef<FocusHandle>(null);
  const nextButton = useRef<FocusHandle>(null);
  const pendingFocus = useRef<FocusHandle | null>(null);
  useLayoutEffect(() => {
    pendingFocus.current?.focus();
    pendingFocus.current = null;
  }, [detailId]);

  return (
    <div className="admin-task-navigation">
      <Button
        label={group.title}
        icon={<ArrowLeft />}
        variant="ghost"
        className="admin-task-return"
        autoFocus
        onActivate={onBack}
      />
      {group.tasks.length > 1 && index >= 0 && (
        <div className="admin-task-pager" aria-label="批次任务切换">
          <Button
            label="上一项任务"
            icon={<ChevronLeft />}
            iconOnly
            variant="ghost"
            disabled={!previous}
            ref={previousButton}
            onActivate={() => {
              if (previous) {
                if (index === 1 && previousButton.current?.isFocused()) {
                  pendingFocus.current = nextButton.current;
                }
                onSelect(previous.id);
              }
            }}
          />
          <span aria-live="polite">
            {index + 1} / {group.tasks.length}
          </span>
          <Button
            label="下一项任务"
            icon={<ChevronRight />}
            iconOnly
            variant="ghost"
            disabled={!next}
            ref={nextButton}
            onActivate={() => {
              if (next) {
                if (index === group.tasks.length - 2 && nextButton.current?.isFocused()) {
                  pendingFocus.current = previousButton.current;
                }
                onSelect(next.id);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

export function TaskPanel({
  group,
  detail,
  detailId,
  error,
  onSelect,
  onBack,
  onDirectory,
  onRetry,
}: TaskPanelProps) {
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const detailPane = useRef<HTMLDivElement>(null);
  const returningRow = useRef<string>(undefined);
  const [now, setNow] = useState(Date.now);
  const running = group.tasks.some((task) => task.status === 'running');
  useEffect(() => {
    if (!running) {
      return;
    }

    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [running]);
  useLayoutEffect(() => {
    if (!detailId && returningRow.current) {
      rows.current.get(returningRow.current)?.focus();
    }
    if (detailId && detailPane.current) {
      detailPane.current.scrollTop = 0;
    }
    returningRow.current = undefined;
  }, [detailId]);

  const task = group.tasks.find((item) => item.id === detailId);
  const loaded = detail && task && detail.id === detailId;

  function handleRowRef(id: string, element: HTMLButtonElement | null) {
    if (element) {
      rows.current.set(id, element);
    } else {
      rows.current.delete(id);
    }
  }

  return (
    <>
      <div
        className="admin-pane-scroll admin-batch-panel"
        hidden={Boolean(detailId)}
        key={group.id}
      >
        <BatchOverview
          group={group}
          now={now}
          onRowRef={handleRowRef}
          onSelect={onSelect}
          onDirectory={onDirectory}
        />
      </div>
      {detailId && (
        <div className="admin-pane-scroll admin-task-panel" ref={detailPane}>
          <TaskNavigation
            group={group}
            detailId={detailId}
            onBack={() => {
              returningRow.current = detailId;
              onBack();
            }}
            onSelect={onSelect}
          />
          {error && (
            <div className="admin-error" role="alert">
              <p>{error}</p>
              <Button label="重新读取" onActivate={onRetry} />
            </div>
          )}
          {!loaded && !error && (
            <p role="status" className="admin-muted">
              正在读取任务详情…
            </p>
          )}
          {loaded && <TaskDetail detail={detail} task={task} now={now} key={detailId} />}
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
    <section className="admin-detail-section admin-task-delivery">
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
      {detail.status === 'submitted' && (
        <div className="admin-delivery-footer">
          <Clock aria-hidden="true" />
          等待主代理验收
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
      {review && <Markdown text={review.summary} />}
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

function CopyableId({ value }: { value: string }) {
  return (
    <code
      tabIndex={0}
      onFocus={({ currentTarget }) =>
        currentTarget.ownerDocument.getSelection()?.selectAllChildren(currentTarget)
      }
    >
      {value}
    </code>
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
      <dl className="admin-detail-metadata admin-execution">
        <div>
          <dt>任务 ID</dt>
          <dd>
            <CopyableId value={detail.id} />
          </dd>
        </div>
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
              {modelId && <CopyableId value={modelId} />}
            </dd>
          </div>
        )}
        {reasoningEffort !== undefined && (
          <div>
            <dt>{dispatched ? '推理强度' : '配置推理强度'}</dt>
            <dd>{reasoningEffort === '' ? '默认（空字符串）' : reasoningEffort}</dd>
          </div>
        )}
        <div>
          <dt>任务权限</dt>
          <dd>{permissionLabel(detail.request.scope.access)}</dd>
        </div>
      </dl>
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

function TaskRequirements({ detail }: { detail: HistoryDetail }) {
  const { request } = detail;
  return (
    <>
      <section className="admin-detail-section">
        <h3>任务目标</h3>
        <Markdown text={request.objective} />
        <h4>任务指令</h4>
        <Markdown text={request.instructions} />
        <h4>验收条件</h4>
        <ul>
          {request.acceptanceCriteria.map((criterion) => (
            <li key={criterion.id}>
              <Markdown text={criterion.description} />
            </li>
          ))}
        </ul>
        {request.previousTaskId && (
          <p>
            {request.relation === 'retry' ? '重试任务' : '返工任务'} ·{' '}
            <CopyableId value={request.previousTaskId} />
          </p>
        )}
      </section>
      <section className="admin-detail-section admin-task-execution">
        <h3>执行信息</h3>
        <Execution detail={detail} />
      </section>
    </>
  );
}

const taskTabs = [
  { id: 'delivery', label: '成员交付' },
  { id: 'requirements', label: '任务要求' },
  { id: 'timeline', label: '执行时间线' },
  { id: 'review', label: '验收记录' },
] as const;

type TaskTab = (typeof taskTabs)[number]['id'];

function TaskBody({ tab, detail }: { tab: TaskTab; detail: HistoryDetail }) {
  switch (tab) {
    case 'delivery':
      return <Delivery detail={detail} />;
    case 'requirements':
      return <TaskRequirements detail={detail} />;
    case 'timeline':
      return <Timeline detail={detail} />;
    case 'review':
      return <Review detail={detail} />;
  }
}

function TaskSummary({
  detail,
  task,
  now,
}: {
  detail: HistoryDetail;
  task: GroupItem;
  now: number;
}) {
  const model = detail.modelName || detail.modelId;
  const modelLabel = detail.dispatchStartedAt === null ? '配置模型 ' : '';
  return (
    <div className="admin-task-summary">
      <Avatar avatar={task.avatar} size="profile" />
      <div className="admin-task-summary-items">
        <strong>{detail.memberName ?? task.memberName}</strong>
        {model && (
          <span title={detail.modelId}>
            {modelLabel}
            {model}
          </span>
        )}
        {detail.reasoningEffort !== undefined && <span>{effortLabel(detail.reasoningEffort)}</span>}
        <span>{permissionLabel(detail.request.scope.access)}</span>
        <span>耗时 {durationLabel(detail, now)}</span>
      </div>
    </div>
  );
}

function failureReason(detail: HistoryDetail) {
  if (detail.errorMessage) {
    return detail.errorMessage;
  }
  if (detail.status === 'failed' || detail.status === 'interrupted') {
    return detail.stopReason ?? detail.errorCode ?? '未记录具体失败原因。';
  }
  if (detail.status === 'cancelled') {
    return detail.stopReason;
  }
}

function TaskDetail({
  detail,
  task,
  now,
}: {
  detail: HistoryDetail;
  task: GroupItem;
  now: number;
}) {
  const [selection, setSelection] = useState<TaskTab>();
  const tab = selection ?? (detail.delivery ? 'delivery' : 'timeline');
  const panelId = useId();
  const error = failureReason(detail);
  return (
    <article className="admin-task-detail">
      <header>
        <div className="admin-task-title">
          <h2>{detail.request.title}</h2>
          <TaskPill status={detail.status} />
        </div>
        <TaskSummary detail={detail} task={task} now={now} />
        {error && (
          <p className="admin-error" role="status">
            {error}
          </p>
        )}
      </header>
      <Tabs
        label="任务详情"
        items={taskTabs}
        value={tab}
        panelId={panelId}
        onValueChange={(id) => setSelection(id as TaskTab)}
      />
      <div
        role="tabpanel"
        id={panelId}
        aria-label={taskTabs.find((item) => item.id === tab)?.label}
        tabIndex={0}
        className="admin-task-tab-body"
      >
        <TaskBody tab={tab} detail={detail} />
      </div>
    </article>
  );
}
