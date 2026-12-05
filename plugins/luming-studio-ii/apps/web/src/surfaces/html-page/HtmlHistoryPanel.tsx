import { ChevronDown, ChevronRight, FileCode2, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { HtmlPageRevisions, HtmlPageService } from '../../data/html-pages/index.js';
import { AnchoredPopover, Button } from '../../ui/base/index.js';
import './html-history-panel.css';

interface Props {
  readonly anchor: HTMLButtonElement;
  readonly service: HtmlPageService;
  readonly pageId: string;
  readonly revision: bigint;
  readonly latest: bigint;
  readonly historical: boolean;
  readonly onSelect: (revision: bigint) => void;
  readonly onClose: () => void;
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

export function HtmlHistoryPanel({
  anchor,
  service,
  pageId,
  revision,
  latest,
  historical,
  onSelect,
  onClose,
}: Props) {
  const close = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState<bigint>();
  const [page, setPage] = useState<HtmlPageRevisions>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState<{ beforeRevision?: bigint }>({});
  function load(beforeRevision?: bigint) {
    setBusy(true);
    setError('');
    setQuery(beforeRevision === undefined ? {} : { beforeRevision });
  }

  useEffect(() => {
    const request = new AbortController();
    service
      .listRevisions({ pageId, pageSize: 30, ...query }, request.signal)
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
  }, [pageId, service, query]);

  const groups = new Map<string, HtmlPageRevisions['revisions'][number][]>();
  for (const entry of page?.revisions ?? []) {
    const label = dayLabel(new Date(Number(entry.updatedAtMillis)));
    const group = groups.get(label);
    if (group) {
      group.push(entry);
    } else {
      groups.set(label, [entry]);
    }
  }
  return (
    <AnchoredPopover
      open
      arrow
      anchor={anchor}
      label="版本历史面板"
      placement="bottom"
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
          onSelect(latest);
        } else {
          onClose();
        }
      }}
    >
      <section className="html-history-panel">
        <header>
          <h2>版本历史</h2>
          <button
            ref={close}
            className="html-history-close"
            type="button"
            aria-label="关闭版本历史"
            title="关闭版本历史"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="html-history-tools">
          <span>每次修改都留下记录</span>
          <button type="button" disabled={busy} onClick={() => load()}>
            <RefreshCw size={13} />
            刷新
          </button>
        </div>
        {historical && <Button label="返回当前版本" onActivate={() => onSelect(latest)} />}
        {error && <p role="alert">{error}</p>}
        {!page && busy && <p role="status">正在加载历史记录…</p>}
        {page && !page.revisions.length && <p>还没有历史记录</p>}
        {[...groups].map(([label, entries]) => (
          <section key={label} aria-label={label}>
            <h3>{label}</h3>
            {entries.map((entry) => {
              const r = entry.revision;
              const open = expanded === r;
              const saved = new Date(Number(entry.updatedAtMillis));
              return (
                <article
                  key={String(r)}
                  data-expanded={open || undefined}
                  data-previewed={(r === revision && r !== latest) || undefined}
                >
                  <button
                    type="button"
                    className="html-history-row"
                    aria-label={'展开版本 ' + r}
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? undefined : r)}
                  >
                    <span className="html-history-avatar">
                      <FileCode2 size={15} />
                    </span>
                    <span className="html-history-body">
                      <strong>版本 {String(r)}</strong>
                      <small>{r === 0n ? '创建作品' : '保存页面'}</small>
                      {r === latest && <span className="html-history-current">当前版本</span>}
                    </span>
                    <time dateTime={saved.toISOString()}>{timeFormat.format(saved)}</time>
                    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                  {open && r !== latest && (
                    <div className="html-history-actions">
                      <button type="button" disabled={r === revision} onClick={() => onSelect(r)}>
                        {r === revision ? '正在预览' : '预览版本'}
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
