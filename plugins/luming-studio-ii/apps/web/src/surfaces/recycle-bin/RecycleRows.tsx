import { catalogWorkLabels } from '../../data/catalog/index.js';
import { useState, type KeyboardEvent } from 'react';
import { MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react';
import { ActionMenu, type ActionMenuItem } from '../../ui/base/index.js';
import type { RecycleTarget } from './recycle-bin-commands.js';

const fullDate = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit' });
const shortDateTime = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const workDateTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hourCycle: 'h23',
});

export function recycleDate(timestamp?: bigint) {
  const date = new Date(Number(timestamp));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function recycleFullTime(date: Date) {
  return fullDate.format(date);
}

export function recycleShortTime(date: Date, includeTime = false) {
  return (includeTime ? shortDateTime : shortDate).format(date);
}

export function recycleWorkTime(date: Date) {
  return workDateTime.format(date);
}

export function describeRecycleWork(target: RecycleTarget, includeId: boolean) {
  const date = recycleDate(target.trashedAtMillis);
  return [
    catalogWorkLabels[target.kind],
    target.projectName && '所属项目：' + target.projectName,
    date ? '移入时间：' + recycleWorkTime(date) : '移入时间未记录',
    includeId && '作品 ID：' + target.id,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function worksWithMatchingDetails(targets: readonly RecycleTarget[]) {
  const firstByDetails = new Map<string, string>();
  const repeated = new Set<string>();
  for (const target of targets) {
    const date = recycleDate(target.trashedAtMillis);
    const details = JSON.stringify([
      target.kind,
      target.title,
      target.projectName,
      date && recycleWorkTime(date),
    ]);
    const first = firstByDetails.get(details);
    if (first === undefined) {
      firstByDetails.set(details, target.key);
    } else {
      repeated.add(first);
      repeated.add(target.key);
    }
  }
  return repeated;
}

export function RecycleRowTime({
  date,
  includeTime,
  label,
}: {
  readonly date?: Date;
  readonly includeTime?: boolean;
  readonly label?: string;
}) {
  return (
    <span className="studio-recycle-list-time">
      {date ? (
        <time dateTime={date.toISOString()} title={label ?? recycleFullTime(date)}>
          {label ?? recycleShortTime(date, includeTime)}
        </time>
      ) : (
        <span aria-label="移入时间未记录">—</span>
      )}
    </span>
  );
}

export function RecycleListHeader() {
  return (
    <div className="studio-recycle-list-header" aria-hidden="true">
      <span>名称</span>
      <span className="studio-recycle-list-location">原位置</span>
      <span className="studio-recycle-list-time">移入时间</span>
      <span className="studio-recycle-list-action-heading">操作</span>
    </div>
  );
}

const rowItems = [
  { id: 'restore', label: '恢复' },
  { id: 'purge', label: '永久删除', tone: 'danger' },
] satisfies readonly ActionMenuItem[];

export function RecycleRowActions({
  name,
  restoreLabel,
  purgeLabel,
  description,
  disabled,
  onRestore,
  onPurge,
}: {
  readonly name: string;
  readonly restoreLabel: string;
  readonly purgeLabel: string;
  readonly description?: string;
  readonly disabled: boolean;
  readonly onRestore: () => void;
  readonly onPurge: (trigger: HTMLButtonElement) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  if (anchor && disabled) {
    setAnchor(null);
  }

  const menuLabel = '更多操作：' + name;
  const menuOpen = anchor !== null;

  function handleMenuKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setAnchor(event.currentTarget);
    }
  }

  function handleAction(action: string) {
    if (!anchor) {
      return;
    }

    setAnchor(null);
    anchor.focus();
    if (action === 'restore') {
      onRestore();
    } else if (action === 'purge') {
      onPurge(anchor);
    }
  }

  return (
    <div className="studio-recycle-card-actions">
      <button
        type="button"
        className="studio-recycle-icon studio-recycle-restore studio-recycle-inline-action"
        aria-label={restoreLabel}
        aria-description={description}
        title="恢复"
        disabled={disabled}
        onClick={onRestore}
      >
        <RotateCcw size={16} />
      </button>
      <button
        type="button"
        className="studio-recycle-icon studio-recycle-inline-action"
        data-tone="danger"
        aria-label={purgeLabel}
        aria-description={description}
        title="永久删除"
        disabled={disabled}
        onClick={(event) => onPurge(event.currentTarget)}
      >
        <Trash2 size={16} />
      </button>
      <button
        type="button"
        className="studio-recycle-icon studio-recycle-menu-trigger"
        aria-label={menuLabel}
        aria-description={description}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="更多操作"
        disabled={disabled}
        onClick={(event) => setAnchor(menuOpen ? null : event.currentTarget)}
        onKeyDown={handleMenuKey}
      >
        <MoreHorizontal size={18} />
      </button>
      {menuOpen && (
        <ActionMenu
          open
          anchor={anchor}
          label={menuLabel}
          items={rowItems}
          returnFocus={() => anchor.focus()}
          onAction={handleAction}
          onRequestClose={() => setAnchor(null)}
        />
      )}
    </div>
  );
}
