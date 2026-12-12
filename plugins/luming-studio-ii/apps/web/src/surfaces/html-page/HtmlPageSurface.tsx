import { Clock3, FileCode2, MessageSquare, Monitor, Share, Smartphone } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { HtmlPageService, HtmlPageSnapshot } from '../../data/html-pages/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import {
  AnchoredPopover,
  Button,
  WorkExport,
  WorkHeader,
  WorkHeaderNotice,
  WorkHistory,
} from '../../ui/base/index.js';
import { HtmlContextRequest, type HtmlPageContextDraft } from './HtmlContextRequest.js';
import { HtmlPagePreview, locateHtmlTargets, type PreviewArea } from './HtmlPagePreview.js';
import { describePageProblem } from './page-problem.js';
import { useHtmlPage, type WatchHtmlPageChanges } from './use-html-page.js';
import './html-page.css';

type Viewport = { width: number; height: number };
export interface HtmlPageSurfaceProps {
  readonly pageId: string;
  readonly service?: HtmlPageService;
  readonly watchChanges?: WatchHtmlPageChanges;
  readonly onBack: () => void;
  readonly createCommandId?: () => string;
  readonly onDraft?: (page: HtmlPageSnapshot, viewport: Viewport) => Promise<void>;
  readonly onAttachContext?:
    | ((page: HtmlPageSnapshot, context: HtmlPageContextDraft) => Promise<void>)
    | undefined;
  readonly draftMode?: 'copy' | 'attach';
  readonly download?: RequestWorkDownload | undefined;
}

type ReadyState = Extract<ReturnType<typeof useHtmlPage>['state'], { kind: 'ready' }>;
type ReadyProps = HtmlPageSurfaceProps &
  Pick<ReturnType<typeof useHtmlPage>, 'select' | 'updateEntry' | 'failed' | 'refresh'> & {
    state: ReadyState;
    service: HtmlPageService;
  };
type Menu = 'history' | 'size';

function HtmlPageViewer({
  state,
  service,
  pageId,
  onBack,
  createCommandId,
  onDraft,
  onAttachContext,
  draftMode,
  download,
  select,
  updateEntry,
  failed,
  refresh,
}: ReadyProps) {
  const { page, latest, historical, warning } = state;
  const { entry, revision } = page;
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [menu, setMenu] = useState<{ kind: Menu; anchor: HTMLButtonElement }>();
  const [width, setWidth] = useState(0);
  const [fit, setFit] = useState(true);
  const [context, setContext] = useState<{ anchor: HTMLButtonElement; showNewer: boolean }>();
  const contextDrafting = useRef(false);
  const stage = useRef<HTMLDivElement>(null);

  const [size, setSize] = useState<Viewport>({ width: 0, height: 0 });
  const scale = fit && width && size.width ? Math.min(1, size.width / width) : 1;
  const viewport = { width: width || size.width, height: Math.round(size.height / scale) };
  const newer = latest > revision;
  const canModify = entry.canManage && !historical && !newer;

  useLayoutEffect(() => {
    const element = stage.current!;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const menuAnchor = menu?.anchor;
  useEffect(() => {
    const frame = menuAnchor?.closest('.studio-html-page')?.querySelector('iframe');
    const view = frame?.ownerDocument.defaultView;
    if (!frame || !view) {
      return;
    }

    let timer: number | undefined;
    const checkFocus = () => {
      view.clearTimeout(timer);
      timer = view.setTimeout(() => {
        if (frame.isConnected && frame.ownerDocument.activeElement === frame) {
          setMenu(undefined);
        }
      }, 0);
    };
    view.addEventListener('blur', checkFocus);
    return () => {
      view.removeEventListener('blur', checkFocus);
      view.clearTimeout(timer);
    };
  }, [menuAnchor]);

  const listRevisions = useCallback(
    (query: { beforeRevision?: bigint; pageSize: number }, signal: AbortSignal) =>
      service.listRevisions({ pageId, ...query }, signal),
    [pageId, service],
  );

  async function rename() {
    if (saving || draft === undefined || !createCommandId) {
      return;
    }

    const title = draft.trim();
    if (!title || title === entry.title) {
      setDraft(undefined);
      return;
    }
    setSaving(true);
    try {
      updateEntry(
        await service.manage({
          pageId,
          expectedEntryVersion: entry.entryVersion,
          commandId: createCommandId(),
          operation: { kind: 'title', title },
        }),
      );
      setDraft(undefined);
      setMessage('');
    } catch (error) {
      setMessage(describePageProblem(error, '重命名失败，请重试。'));
      try {
        updateEntry((await service.get({ pageId, revision })).entry);
      } catch (readError) {
        failed(readError);
      }
    } finally {
      setSaving(false);
    }
  }

  async function requestDraft() {
    if (!onDraft) {
      return;
    }

    try {
      await onDraft(page, viewport);
      setMessage(
        draftMode === 'copy'
          ? '已复制指令，请粘贴到 Codex 对话。'
          : '已添加到 Codex 草稿，请确认后发送。',
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '准备指令失败，请重试。');
    }
  }

  async function handleDownload(signal: AbortSignal) {
    if (!download || !service.exportHtml) {
      return;
    }

    const file = await service.exportHtml({ pageId, revision }, signal);
    return downloadWork(download, file, signal);
  }

  function locateTargets(selection: PreviewArea) {
    const frame = stage.current?.querySelector('iframe');
    if (!frame) {
      return Promise.reject(new Error('无法获取预览画面。'));
    }

    return locateHtmlTargets(frame, selection);
  }
  function handleCloseContext() {
    contextDrafting.current = false;
    setContext(undefined);
    context?.anchor.focus({ preventScroll: true });
  }

  function handleContextTrigger(event: MouseEvent<HTMLButtonElement>) {
    if (context) {
      if (!contextDrafting.current) {
        handleCloseContext();
      }

      return;
    }

    setMenu(undefined);
    setContext({ anchor: event.currentTarget, showNewer: newer });
  }

  function handleContextAttached() {
    handleCloseContext();
    setMessage('已附加到 Codex 草稿。');
  }

  function switchVersion(target: bigint, historical: boolean) {
    setMessage('');
    select(target, historical)
      .then((selected) => {
        if (selected) {
          contextDrafting.current = false;
          setContext(undefined);
        }
      })
      .catch(failed);
  }

  function trigger(kind: Menu, label: string, content: ReactNode) {
    return (
      <button
        className={kind === 'history' ? 'work-history-trigger' : 'html-control'}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={menu?.kind === kind}
        onClick={(event) => {
          setMenu(menu?.kind === kind ? undefined : { kind, anchor: event.currentTarget });
        }}
      >
        {content}
      </button>
    );
  }
  function item(label: string, action: () => void, pressed?: boolean) {
    return (
      <button
        type="button"
        aria-pressed={pressed}
        onClick={() => {
          setMenu(undefined);
          action();
        }}
      >
        {label}
      </button>
    );
  }
  function renderHeader() {
    const sizeLabel = ({ 390: '手机', 1280: '桌面' } as Record<number, string>)[width] ?? '自适应';
    const commands = (
      <>
        {!page.starter &&
          trigger(
            'size',
            '预览尺寸',
            <>
              {width === 390 ? <Smartphone /> : <Monitor />}
              <span className="html-wide">
                {sizeLabel} · {Math.round(scale * 100)}%
              </span>
            </>,
          )}
        {trigger('history', '版本历史', <Clock3 />)}

        {!page.starter && download && service.exportHtml && (
          <WorkExport
            key={String(revision)}
            title={entry.title}
            formats={[
              {
                format: 'HTML 页面 (.html)',
                description: '下载 r' + String(revision) + ' 的保存内容，可离线打开。',
                downloadLabel: '下载 HTML',
                onDownload: handleDownload,
              },
            ]}
            icon={<Share size={16} aria-hidden="true" />}
            onOpen={() => setMenu(undefined)}
          />
        )}
        {!page.starter && (
          <button
            className="html-control html-context-trigger"
            type="button"
            title="选择内容"
            aria-label="选择内容"
            aria-pressed={Boolean(context)}
            onClick={handleContextTrigger}
          >
            <MessageSquare aria-hidden="true" fill={context ? 'currentColor' : 'none'} />
          </button>
        )}
      </>
    );

    return (
      <div className="html-controls">
        <WorkHeader
          onBack={onBack}
          title={entry.title}
          titleLabel="HTML 页面名称"
          titleEditor={
            entry.canManage && createCommandId && !historical
              ? {
                  draft: draft ?? entry.title,
                  saving,
                  change: setDraft,
                  submit: () => void rename(),
                  discard: () => setDraft(undefined),
                }
              : undefined
          }
          revision={revision}
          actions={commands}
        />
      </div>
    );
  }
  function renderFeedback() {
    const showUpdate = context?.showNewer ?? newer;
    return (
      <>
        {(historical || showUpdate) && (
          <WorkHeaderNotice>
            {historical ? '历史版 · 只读' : 'r' + latest + ' 已保存'} · 切换将重新运行
            <Button
              label={historical ? '返回最新版' : '查看新版'}
              onActivate={() => switchVersion(latest, false)}
            />
          </WorkHeaderNotice>
        )}
        {(message || warning) && (
          <WorkHeaderNotice>
            {warning || message}
            {warning && <Button label="检查更新" onActivate={refresh} />}
            {!warning && <Button label="关闭提示" onActivate={() => setMessage('')} />}
          </WorkHeaderNotice>
        )}
      </>
    );
  }
  function renderPreview() {
    return (
      <div ref={stage} className="html-stage" data-selecting={Boolean(context)}>
        {page.starter ? (
          <div className="studio-html-page__status">
            <p>在 Codex 对话里描述你想要的页面，Agent 会更新这里。</p>
            {canModify && onDraft && (
              <Button
                label={draftMode === 'copy' ? '复制生成指令' : '用 Codex 生成'}
                variant="primary"
                onActivate={() => void requestDraft()}
              />
            )}
          </div>
        ) : (
          <div className="html-viewport" style={{ width: width ? width * scale : '100%' }}>
            <div
              className="html-document"
              style={{
                width: width || '100%',
                height: 100 / scale + '%',
                transform: scale === 1 ? undefined : 'scale(' + scale + ')',
              }}
            >
              <HtmlPagePreview key={String(revision)} source={page.source} />
            </div>
            {context && (
              <HtmlContextRequest
                key={String(revision)}
                locate={locateTargets}
                onAttach={onAttachContext && ((draft) => onAttachContext(page, draft))}
                onCancel={handleCloseContext}
                onAttached={handleContextAttached}
                onDraftingChange={(drafting) => {
                  contextDrafting.current = drafting;
                }}
              />
            )}
          </div>
        )}
      </div>
    );
  }
  function renderMenu() {
    if (!menu) {
      return null;
    }
    if (menu.kind === 'history') {
      return (
        <WorkHistory
          anchor={menu.anchor}
          list={listRevisions}
          icon={<FileCode2 size={15} />}
          saveLabel="保存页面"
          onLatest={() => switchVersion(latest, false)}
          revision={revision}
          latest={latest}
          historical={historical}
          onClose={() => setMenu(undefined)}
          onSelect={(target) => switchVersion(target, target < latest)}
        />
      );
    }

    return (
      <AnchoredPopover
        arrow
        open
        anchor={menu.anchor}
        onRequestClose={() => setMenu(undefined)}
        restoreFocus={() => {
          const { activeElement, body } = menu.anchor.ownerDocument;
          if (activeElement === body || activeElement?.closest('.html-menu')) {
            menu.anchor.focus();
          }
        }}
      >
        <div className="html-menu">
          <span>
            {viewport.width} × {viewport.height} · {Math.round(scale * 100)}%
          </span>
          {item('自适应', () => setWidth(0), width === 0)}
          {item('手机 · 390 px', () => setWidth(390), width === 390)}
          {item('桌面 · 1280 px', () => setWidth(1280), width === 1280)}
          {item('适合窗口', () => setFit(true), fit)}
          {item('100%', () => setFit(false), !fit)}
        </div>
      </AnchoredPopover>
    );
  }
  return (
    <>
      {renderHeader()}
      {renderFeedback()}
      {renderPreview()}
      {renderMenu()}
    </>
  );
}

function Loader(props: HtmlPageSurfaceProps & { service: HtmlPageService }) {
  const viewer = useHtmlPage(props.pageId, props.service, props.watchChanges);
  const { state } = viewer;
  if (state.kind === 'ready') {
    return <HtmlPageViewer {...props} {...viewer} state={state} />;
  }

  return (
    <>
      <WorkHeader onBack={props.onBack} title="HTML 页面" />
      {state.kind === 'error' ? (
        <div className="studio-html-page__status" role="alert">
          {state.message}
          <Button label="重试" onActivate={viewer.retry} />
        </div>
      ) : (
        <p role="status">正在加载页面…</p>
      )}
    </>
  );
}

export function HtmlPageSurface(props: HtmlPageSurfaceProps) {
  return (
    <main className="studio-html-page">
      {props.service ? (
        <Loader key={props.pageId} {...props} service={props.service} />
      ) : (
        <>
          <WorkHeader title="HTML 页面" onBack={props.onBack} />
          <p role="alert">当前无法打开 HTML 页面。</p>
        </>
      )}
    </main>
  );
}
