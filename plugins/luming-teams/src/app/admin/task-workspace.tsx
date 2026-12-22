import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ClipboardList, Folder, Search } from 'lucide-react';
import { statuses, type TaskStatus } from '../../contracts/task.ts';
import type { TaskGroup } from '../../contracts/task-groups.ts';
import { Button, Select, TextField } from '../ui/index.ts';
import { taskStatusDisplay } from '../ui/task-display.tsx';
import type { AdminController } from './controller.ts';
import { groupStatuses, TaskPanel } from './history.tsx';
import './task-workspace.css';

type State = ReturnType<AdminController['getState']>;
interface Props {
  state: State;
  history: NonNullable<State['history']>;
  controller: AdminController;
}

const filters = [
  { id: '', label: '全部状态' },
  ...statuses.map((id) => ({ id, label: taskStatusDisplay[id].label })),
];
const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });
const preciseTime = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium' });
const date = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

function groupDay(group: TaskGroup, today: Date, yesterday: Date) {
  const day = date.format(group.createdAt);
  if (day === date.format(today)) {
    return '今天';
  }
  if (day === date.format(yesterday)) {
    return '昨天';
  }

  return day;
}

function groupCaption(group: TaskGroup) {
  const single = group.tasks.length === 1 ? group.tasks[0] : undefined;
  if (single) {
    return single.memberName + ' · ' + taskStatusDisplay[single.status].label;
  }

  const statuses = groupStatuses(group.tasks).map(
    ({ status, people }) => people + ' 人' + taskStatusDisplay[status].label,
  );

  return [group.tasks.length + ' 位成员', ...statuses].join(' · ');
}

function TaskReadErrors({ errors, retry }: { errors: readonly string[]; retry: () => void }) {
  if (!errors.length) {
    return null;
  }

  return (
    <div role="alert" className="admin-error admin-task-read-error">
      <span>任务同步失败，当前显示的内容可能已过期。{errors.join('；')}</span>
      <Button variant="ghost" label="重新读取" onActivate={retry} />
    </div>
  );
}

function GroupDirectory({
  history,
  controller,
  errors,
}: Pick<Props, 'history' | 'controller'> & { errors: readonly string[] }) {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const tomorrow = new Date(today);
    tomorrow.setHours(24, 0, 0, 0);
    const timer = setTimeout(
      () => setToday(new Date()),
      Math.max(0, tomorrow.getTime() - Date.now()),
    );

    return () => clearTimeout(timer);
  }, [today]);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const rows = history.items.map((group) => {
    const caption = groupCaption(group);
    const key = JSON.stringify([group.title, Math.floor(group.createdAt / 60000), caption]);
    return { group, caption, key };
  });
  const similar = Map.groupBy(rows, (row) => row.key);
  const days = Map.groupBy(rows, ({ group }) => groupDay(group, today, yesterday));
  const empty = history.query || history.filter ? '未找到匹配的任务' : '当前项目暂无任务';
  return (
    <div className="admin-directory-list">
      <TaskReadErrors errors={errors} retry={() => void controller.refresh()} />
      {Array.from(days, ([day, groups]) => (
        <section key={day} className="admin-task-day">
          <h2>{day}</h2>
          <ul>
            {groups.map(({ group, caption, key }) => {
              const selected = history.selected?.id === group.id;
              const clock = (similar.get(key)?.length ?? 0) > 1 ? preciseTime : time;
              return (
                <li
                  key={group.id}
                  className="admin-directory-row"
                  data-selected={selected || undefined}
                >
                  <button
                    className="admin-directory-target"
                    type="button"
                    aria-current={selected || undefined}
                    onClick={() => controller.selectGroup(group)}
                  >
                    <ClipboardList aria-hidden="true" />
                    <span className="admin-directory-text">
                      <strong>{group.title}</strong>
                      <span>
                        {clock.format(group.createdAt)} · {caption}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!history.items.length && !history.error && !errors.length && (
        <p className="admin-directory-empty" role="status">
          {history.pending ? '正在读取任务…' : empty}
        </p>
      )}
      {history.hasMore && (
        <Button
          label="查看更多"
          variant="ghost"
          busy={history.pending}
          onActivate={() => void controller.loadHistory(history.filter, true)}
        />
      )}
    </div>
  );
}

export function TaskWorkspace({ state, history, controller }: Props) {
  const directory = useRef<HTMLElement>(null);
  const pane = useRef<HTMLElement>(null);
  const previous = useRef(state.showPane);
  useLayoutEffect(() => {
    const aside = directory.current;
    const focusInDirectory = aside?.contains(aside.ownerDocument.activeElement);
    if (previous.current && !state.showPane && !focusInDirectory) {
      const target =
        aside?.querySelector<HTMLButtonElement>('[aria-current=true]') ??
        aside?.querySelector<HTMLInputElement>('input[type=search]');
      target?.focus();
    } else if (!previous.current && state.showPane) {
      pane.current?.querySelector<HTMLButtonElement>('.admin-back-directory')?.focus();
    }
    previous.current = state.showPane;
  }, [state.showPane]);
  const group = history.selected;
  const choose = (id: string, keep = false) => void controller.openDetail(id, keep);
  const project = state.catalog?.projectName;
  const errors = [state.error, history.error, history.groupError].filter((error): error is string =>
    Boolean(error),
  );
  const showErrorsInPane = state.showPane || !state.catalog;
  return (
    <>
      <aside ref={directory} className="admin-directory admin-task-directory" aria-label="任务目录">
        <header className="admin-directory-header">
          <h1>Luming Teams</h1>
        </header>
        <div className="admin-task-project">
          <Folder aria-hidden="true" />
          <span>{project ?? '请打开本地项目'}</span>
        </div>
        {project && (
          <>
            <div className="admin-directory-search">
              <Search aria-hidden="true" />
              <TextField
                label="搜索任务"
                type="search"
                placeholder="搜索任务或成员"
                value={history.query}
                onValueChange={(query) =>
                  void controller.loadHistory(history.filter, false, false, query)
                }
              />
            </div>
            <Select
              className="admin-status-filter"
              label="任务状态"
              value={history.filter ?? ''}
              options={filters}
              onValueChange={(id) =>
                void controller.loadHistory((id || undefined) as TaskStatus | undefined)
              }
            />
            <GroupDirectory
              controller={controller}
              history={history}
              errors={showErrorsInPane ? [] : errors}
            />
          </>
        )}
        {!project && !showErrorsInPane && (
          <TaskReadErrors errors={errors} retry={() => void controller.refresh()} />
        )}
      </aside>
      <main ref={pane} className="admin-pane">
        {showErrorsInPane && (
          <TaskReadErrors errors={errors} retry={() => void controller.refresh()} />
        )}
        {group ? (
          <TaskPanel
            key={group.id}
            group={group}
            detail={history.detail}
            detailId={history.detailId}
            error={history.detailError}
            stale={errors.length > 0}
            onSelect={choose}
            onBack={() => controller.closeDetail()}
            onDirectory={() => controller.showTaskDirectory()}
            onRetry={() => {
              if (history.detailId) {
                choose(history.detailId, history.detail?.id === history.detailId);
              }
            }}
          />
        ) : (
          <div className="admin-empty">
            <ClipboardList aria-hidden="true" />
            <p>{history.pending ? '正在读取任务…' : '选择任务查看交付和验收记录'}</p>
          </div>
        )}
      </main>
    </>
  );
}
