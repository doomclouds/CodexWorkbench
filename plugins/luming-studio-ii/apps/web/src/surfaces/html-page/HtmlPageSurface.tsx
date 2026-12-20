import {
  Check,
  ChevronDown,
  Minus,
  Plus,
  Clock3,
  FileCode2,
  MessageSquare,
  Monitor,
  Share,
  Smartphone,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { HtmlPageService, HtmlPageSnapshot } from '../../data/html-pages/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import {
  AnchoredPopover,
  Button,
  StatePanel,
  WorkExport,
  WorkHeader,
  WorkHeaderNotice,
  WorkHistory,
  WorkNoteTools,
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
  Pick<
    ReturnType<typeof useHtmlPage>,
    'select' | 'updateEntry' | 'failed' | 'refresh' | 'observeLatest'
  > & {
    state: ReadyState;
    service: HtmlPageService;
  };
type Menu = 'history' | 'size';

const htmlIcon = <FileCode2 className="html-type-icon" size={18} aria-hidden="true" />;

function titleStatus(saving: boolean, dirty: boolean) {
  const saved = !saving && !dirty;
  const label = saved ? '已保存' : '未保存';
  return (
    <span role="status" data-saved={saved} aria-busy={saving || undefined}>
      {saved && <Check size={15} aria-hidden="true" />}
      {saving ? '保存中…' : label}
    </span>
  );
}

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
  observeLatest,
}: ReadyProps) {
  const { page, latest, historical, warning } = state;
  const { entry, revision } = page;
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [menu, setMenu] = useState<{ kind: Menu; anchor: HTMLButtonElement }>();
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<number>();
  const [context, setContext] = useState<{
    anchor: HTMLButtonElement;
    showNewer: boolean;
    collapsed: boolean;
    opening: number;
  }>();
  const selecting = Boolean(context && !context.collapsed);
  const [contextStatus, setContextStatus] = useState<'empty' | 'draft' | 'pending'>('empty');
  const [switchingVersion, setSwitchingVersion] = useState(false);
  const operation = useRef<'attach' | 'switch-version' | undefined>(undefined);
  const switchingNotice =
    contextStatus === 'draft' ? '切换将重新运行并清除本版备注草稿。' : undefined;
  const stage = useRef<HTMLDivElement>(null);
  const sizes = useRef<HTMLDivElement>(null);

  const [size, setSize] = useState<Viewport>({ width: 0, height: 0 });
  const fit = zoom === undefined;
  const natural = width && size.width ? Math.min(1, size.width / width) : 1;
  const scale = zoom ?? natural;
  const viewport = { width: width || size.width, height: Math.round(size.height / scale) };
  const newer = latest > revision;
  const canModify = entry.canManage && !historical && !newer;

  useLayoutEffect(() => {
    const element = stage.current!;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    };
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
    async (query: { beforeRevision?: bigint; pageSize: number }, signal: AbortSignal) => {
      try {
        const result = await service.listRevisions({ pageId, ...query }, signal);
        const newest = result.revisions[0]?.revision;
        if (!signal.aborted && query.beforeRevision === undefined && newest !== undefined) {
          observeLatest(newest);
        }
        return result;
      } catch (error) {
        throw new Error(describePageProblem(error, '版本历史未能加载，请重试。'), { cause: error });
      }
    },
    [pageId, service, observeLatest],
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

  const locateTargets = useCallback(
    (selection: PreviewArea | 'selected-element', remember?: boolean) => {
      const frame = stage.current?.querySelector('iframe');
      if (!frame) {
        return Promise.reject(new Error('无法获取预览画面。'));
      }

      return locateHtmlTargets(frame, selection, remember);
    },
    [],
  );
  function handleBeginAttach() {
    if (operation.current) {
      return false;
    }

    operation.current = 'attach';
    setContextStatus('pending');
    return true;
  }

  function handleContextStatusChange(status: 'empty' | 'draft') {
    if (operation.current === 'attach') {
      operation.current = undefined;
    }
    setContextStatus(status);
  }

  function handleCloseContext() {
    handleContextStatusChange('empty');
    setContext(undefined);
    context?.anchor.focus({ preventScroll: true });
  }

  function handleDismissContext() {
    if (!context || operation.current === 'attach') {
      return;
    }

    if (contextStatus === 'empty') {
      handleCloseContext();
      return;
    }

    setContext({ ...context, collapsed: true });
    context.anchor.focus({ preventScroll: true });
  }

  const handleContextEscape = useEffectEvent((event: KeyboardEvent) => {
    const escape = event.key === 'Escape' && !event.isComposing && !event.defaultPrevented;
    const page = stage.current?.closest('.studio-html-page');
    const target = event.target as Node;
    const inPage = page?.contains(target) || page?.ownerDocument.body === target;
    if (escape && inPage) {
      event.preventDefault();
      if (!event.repeat) {
        handleDismissContext();
      }
    }
  });

  useEffect(() => {
    if (!selecting) {
      return;
    }

    const document = stage.current?.ownerDocument;
    const keydown = (event: KeyboardEvent) => handleContextEscape(event);
    document?.addEventListener('keydown', keydown);
    return () => document?.removeEventListener('keydown', keydown);
  }, [selecting]);

  function handleContextTrigger(anchor: HTMLButtonElement) {
    if (selecting) {
      handleDismissContext();
      return;
    }

    setMenu(undefined);
    setContext({
      anchor,
      showNewer: newer,
      collapsed: false,
      opening: (context?.opening ?? 0) + 1,
    });
  }

  function handleContextAttached() {
    handleCloseContext();
    setMessage('已附加到 Codex 草稿。');
  }

  function switchVersion(target: bigint, historical: boolean) {
    if (operation.current) {
      return;
    }

    operation.current = 'switch-version';
    setSwitchingVersion(true);
    setMessage('');
    select(target, historical)
      .then((selected) => {
        if (selected) {
          setContextStatus('empty');
          setContext(undefined);
        }
      })
      .catch(failed)
      .finally(() => {
        operation.current = undefined;
        setSwitchingVersion(false);
      });
  }

  function trigger(kind: Menu, label: string, content: ReactNode) {
    return (
      <button
        className="html-control"
        data-action={kind}
        type="button"
        title={label}
        aria-label={label}
        aria-description={kind === 'history' ? '当前版本 r' + String(revision) : undefined}
        aria-haspopup="dialog"
        aria-expanded={menu?.kind === kind}
        onClick={(event) => {
          setMenu(menu?.kind === kind ? undefined : { kind, anchor: event.currentTarget });
        }}
      >
        {content}
      </button>
    );
  }
  function item(label: string, action: () => void, pressed: boolean) {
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
        {pressed && <Check size={16} aria-hidden="true" />}
      </button>
    );
  }
  function renderZoom() {
    const percent = Math.round(scale * 100);
    function step(delta: number) {
      setZoom(Math.min(2, Math.max(0.1, (percent + delta) / 100)));
    }
    return (
      <div className="html-zoom" role="group" aria-label="预览缩放">
        <button
          className="html-control"
          type="button"
          aria-label="缩小网页"
          title="缩小网页"
          disabled={percent <= 10}
          onClick={() => step(-10)}
        >
          <Minus size={18} />
        </button>
        <button
          className="html-control"
          type="button"
          aria-label="重置预览缩放"
          title="重置预览缩放"
          onClick={() => setZoom(undefined)}
        >
          {percent}%
        </button>
        <button
          className="html-control"
          type="button"
          aria-label="放大网页"
          title="放大网页"
          disabled={percent >= 200}
          onClick={() => step(10)}
        >
          <Plus size={18} />
        </button>
      </div>
    );
  }

  function renderTools() {
    const preset = width === 0 ? '自适应' : width + ' px';
    return (
      <div className="html-tools" role="toolbar" aria-label="HTML 页面工具">
        {trigger(
          'size',
          '预览尺寸',
          <>
            {width === 390 ? <Smartphone size={18} /> : <Monitor size={18} />}
            {preset}
            <ChevronDown size={14} />
          </>,
        )}
        {renderZoom()}
      </div>
    );
  }

  function renderHeader() {
    const editable = entry.canManage && Boolean(createCommandId) && !historical;
    const titleEditor = editable
      ? {
          draft: draft ?? entry.title,
          saving,
          change: setDraft,
          submit: () => {
            void rename().catch(failed);
          },
          discard: () => setDraft(undefined),
        }
      : undefined;

    return (
      <WorkHeader
        onBack={onBack}
        leading={htmlIcon}
        title={entry.title}
        titleLabel="HTML 页面名称"
        titleEditor={titleEditor}
        status={!historical && titleStatus(saving, draft !== undefined)}
        toolbar={!page.starter && renderTools()}
        actions={
          <>
            {trigger('history', '版本历史', <Clock3 size={18} />)}
            {!page.starter && (
              <WorkNoteTools
                annotationIcon={
                  <MessageSquare
                    size={18}
                    aria-hidden="true"
                    fill={selecting ? 'currentColor' : 'none'}
                  />
                }
                active={selecting}
                listIcon={null}
                open={false}
                hideList
                onAnnotate={handleContextTrigger}
              />
            )}
            {!page.starter && download && service.exportHtml && (
              <WorkExport
                key={String(revision)}
                title={entry.title}
                historical={historical || newer}
                formats={[
                  {
                    format: 'HTML 页面',
                    extension: 'HTML',
                    description: newer
                      ? '正在查看 r' + revision + '，已有更新版本。下载后可在浏览器中离线打开。'
                      : '下载后可在浏览器中离线打开。',
                    downloadLabel: '下载 HTML',
                    onDownload: handleDownload,
                  },
                ]}
                icon={<Share size={18} aria-hidden="true" />}
                onOpen={() => setMenu(undefined)}
              />
            )}
          </>
        }
      />
    );
  }

  function renderFeedback() {
    const showUpdate = context && selecting ? context.showNewer : newer;
    return (
      <>
        {(historical || showUpdate) && (
          <WorkHeaderNotice>
            {historical ? '历史版 · 只读' : '有新版本'} · {switchingNotice ?? '切换将重新运行'}
            <Button
              label={historical ? '返回最新版' : '查看新版'}
              disabled={contextStatus === 'pending' || switchingVersion}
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
      <div ref={stage} className="html-stage" data-selecting={selecting}>
        {page.starter ? (
          <div className="studio-html-page__status">
            <h2>空白 HTML 页面</h2>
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
          <div
            className="html-viewport"
            data-fixed={width > 0 || scale !== 1 || undefined}
            style={{ width: width || scale !== 1 ? viewport.width * scale : '100%' }}
          >
            <div
              className="html-document"
              style={{
                width: width || scale !== 1 ? viewport.width : '100%',
                height: 100 / scale + '%',
                transform: scale === 1 ? undefined : 'scale(' + scale + ')',
              }}
            >
              <HtmlPagePreview key={String(revision)} source={page.source} selecting={selecting} />
            </div>
            {context && (
              <HtmlContextRequest
                key={String(revision)}
                collapsed={context.collapsed}
                anchor={context.anchor}
                layout={viewport.width + '×' + viewport.height}
                opening={context.opening}
                locate={locateTargets}
                switchingVersion={switchingVersion}
                onBeginAttach={handleBeginAttach}
                onAttach={onAttachContext && ((draft) => onAttachContext(page, draft))}
                onCancel={handleCloseContext}
                onDismiss={handleDismissContext}
                onAttached={handleContextAttached}
                onStatusChange={handleContextStatusChange}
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
      const attachmentNotice = contextStatus === 'pending' ? '正在附加备注，请稍候。' : undefined;
      const revisionNotice = switchingVersion ? '正在切换版本，请稍候。' : undefined;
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
          notice={switchingNotice}
          previewUnavailable={attachmentNotice ?? revisionNotice}
          onClose={() => setMenu(undefined)}
          onSelect={(target) => switchVersion(target, target < latest)}
        />
      );
    }

    return (
      <AnchoredPopover
        label="预览尺寸"
        placement="bottom"
        align="start"
        arrow
        initialFocus={() =>
          sizes.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
        }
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
          <div ref={sizes} role="group" aria-label="页面宽度">
            {item('自适应', () => setWidth(0), width === 0)}
            {item('手机 · 390 px', () => setWidth(390), width === 390)}
            {item('桌面 · 1280 px', () => setWidth(1280), width === 1280)}
          </div>
          <div role="group" aria-label="缩放方式">
            {item('适合窗口', () => setZoom(undefined), fit)}
            {item('100%', () => setZoom(1), zoom === 1)}
          </div>
        </div>
      </AnchoredPopover>
    );
  }
  return (
    <>
      {renderHeader()}
      <div className="html-workspace">
        {renderFeedback()}
        {renderPreview()}
      </div>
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
      <WorkHeader leading={htmlIcon} title="HTML 页面" onBack={props.onBack} />
      {state.kind === 'error' ? (
        <div className="studio-html-page__status" role="alert">
          {state.message}
          <Button label="重试" onActivate={viewer.retry} />
        </div>
      ) : (
        <StatePanel kind="initial-loading" title="正在加载页面…" />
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
          <WorkHeader leading={htmlIcon} title="HTML 页面" onBack={props.onBack} />
          <p role="alert">当前无法打开 HTML 页面。</p>
        </>
      )}
    </main>
  );
}
