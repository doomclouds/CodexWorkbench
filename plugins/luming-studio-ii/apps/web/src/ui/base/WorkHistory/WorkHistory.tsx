import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnchoredPopover } from '../AnchoredPopover/AnchoredPopover.js';
import { Button } from '../Button/Button.js';
import './WorkHistory.css';

interface Entry {
  readonly revision: bigint;
  readonly updatedAtMillis?: bigint | undefined;
}

interface Revisions {
  readonly revisions: readonly Entry[];
  readonly latestRevision?: bigint | undefined;
  readonly nextBeforeRevision?: bigint | undefined;
}

export interface WorkHistoryProps {
  readonly anchor: HTMLButtonElement;
  readonly side?: boolean;
  readonly list: (
    query: { beforeRevision?: bigint; pageSize: number },
    signal: AbortSignal,
  ) => Promise<Revisions>;
  readonly icon: ReactNode;
  readonly saveLabel: string;
  readonly previewUnavailable?: string | undefined;
  readonly notice?: string | undefined;
  readonly revision: bigint;
  readonly latest: bigint;
  readonly historical: boolean;
  readonly onSelect: (revision: bigint) => void;
  readonly onClose: () => void;
  readonly onLatest: () => void;
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long' });
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });

function dayLabel(date: Date) {
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return '今天';
  }

  today.setDate(today.getDate() - 1);
  return today.toDateString() === date.toDateString() ? '昨天' : dateFormat.format(date);
}

function groupRevisions(revisions: readonly Entry[]) {
  const groups = new Map<string, Entry[]>();
  for (const entry of revisions) {
    const label =
      entry.updatedAtMillis === undefined
        ? '保存时间未记录'
        : dayLabel(new Date(Number(entry.updatedAtMillis)));
    const group = groups.get(label);
    if (group) {
      group.push(entry);
    } else {
      groups.set(label, [entry]);
    }
  }

  return groups;
}

function highestRevision(page: Revisions | undefined, initialLatest: bigint) {
  return page?.latestRevision !== undefined && page.latestRevision > initialLatest
    ? page.latestRevision
    : initialLatest;
}

function hasNewerRevision(latest: bigint, revision: bigint, historical: boolean) {
  return !historical && latest > revision;
}

export function WorkHistory({
  anchor,
  side,
  list,
  icon,
  saveLabel,
  previewUnavailable,
  notice,
  revision,
  latest: initialLatest,
  historical,
  onSelect,
  onClose,
  onLatest,
}: WorkHistoryProps) {
  const close = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState<bigint>();
  const [page, setPage] = useState<Revisions>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState<{ beforeRevision?: bigint }>({});
  function load(beforeRevision?: bigint) {
    setBusy(true);
    setError('');
    setQuery(beforeRevision === undefined ? {} : { beforeRevision });
  }
  function handleViewLatest() {
    close.current?.focus({ preventScroll: true });
    onLatest();
  }

  useEffect(() => {
    const request = new AbortController();
    list({ pageSize: 30, ...query }, request.signal)
      .then((result) => {
        if (!request.signal.aborted) {
          setPage((prev) =>
            query.beforeRevision === undefined
              ? result
              : { ...result, revisions: [...(prev?.revisions ?? []), ...result.revisions] },
          );
          setBusy(false);
        }
      })
      .catch((cause: unknown) => {
        if (!request.signal.aborted) {
          setError(cause instanceof Error ? cause.message : '版本历史未能加载。');
          setBusy(false);
        }
      });

    return () => request.abort();
  }, [list, query]);

  const latest = highestRevision(page, initialLatest);
  const newer = hasNewerRevision(latest, revision, historical);
  const activeLabel = historical ? '正在预览' : '正在查看';
  const groups = groupRevisions(page?.revisions ?? []);
  return (
    <AnchoredPopover
      open
      arrow
      anchor={anchor}
      label="版本历史面板"
      placement={side ? 'right' : 'bottom'}
      align={side ? 'start' : undefined}
      initialFocus={() => close.current?.focus({ preventScroll: true })}
      restoreFocus={() => {
        const active = anchor.ownerDocument.activeElement;
        if (
          active === anchor.ownerDocument.body ||
          close.current?.parentElement?.closest('section')?.contains(active)
        ) {
          anchor.focus({ preventScroll: true });
        }
      }}
      onRequestClose={(reason) => {
        if (historical && reason === 'escape') {
          handleViewLatest();
        } else {
          onClose();
        }
      }}
    >
      <section className="work-history-panel" data-side={side || undefined}>
        <header>
          <h2>版本历史</h2>
          <button
            ref={close}
            className="work-history-close"
            type="button"
            aria-label="关闭版本历史"
            title="关闭版本历史"
            onClick={onClose}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </header>
        <div className="work-history-tools">
          <span>
            {activeLabel} r{String(revision)}
          </span>
          <button type="button" disabled={busy} onClick={() => load()}>
            <span aria-hidden="true">↻</span>
            刷新
          </button>
        </div>
        {historical && <Button label="返回当前版本" onActivate={handleViewLatest} />}
        {newer && (
          <Button
            label="查看最新版本"
            disabled={Boolean(previewUnavailable)}
            onActivate={handleViewLatest}
          />
        )}
        {previewUnavailable && <p>{previewUnavailable}</p>}
        {notice && <p>{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {!page && busy && <p role="status">正在加载历史记录…</p>}
        {page && !page.revisions.length && <p>还没有历史记录</p>}
        {[...groups].map(([label, entries]) => (
          <section key={label} aria-label={label}>
            <h3>{label}</h3>
            {entries.map((entry) => {
              const r = entry.revision;
              const open = expanded === r;
              const saved =
                entry.updatedAtMillis === undefined
                  ? undefined
                  : new Date(Number(entry.updatedAtMillis));

              return (
                <article
                  key={String(r)}
                  data-expanded={open || undefined}
                  data-previewed={(historical && r === revision && r !== latest) || undefined}
                >
                  <button
                    type="button"
                    className="work-history-row"
                    aria-label={'展开版本 ' + r}
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? undefined : r)}
                  >
                    <span className="work-history-avatar" aria-hidden="true">
                      {icon}
                    </span>
                    <span className="work-history-body">
                      <strong>版本 {String(r)}</strong>
                      <small>{r === 0n ? '创建作品' : saveLabel}</small>
                      {r === latest && <span className="work-history-current">当前版本</span>}
                    </span>
                    {saved && (
                      <time dateTime={saved.toISOString()}>{timeFormat.format(saved)}</time>
                    )}
                    <span className="work-history-chevron" aria-hidden="true" />
                  </button>
                  {open && r !== latest && (
                    <div className="work-history-actions">
                      <button
                        type="button"
                        disabled={r === revision || Boolean(previewUnavailable)}
                        onClick={(event) => {
                          event.currentTarget
                            .closest('article')
                            ?.querySelector<HTMLButtonElement>('.work-history-row')
                            ?.focus({ preventScroll: true });
                          onSelect(r);
                        }}
                      >
                        {r === revision ? activeLabel : '预览版本'}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        ))}
        {page?.nextBeforeRevision !== undefined && (
          <footer>
            <button type="button" disabled={busy} onClick={() => load(page.nextBeforeRevision)}>
              {busy ? '正在加载…' : '加载更早版本'}
            </button>
          </footer>
        )}
      </section>
    </AnchoredPopover>
  );
}
