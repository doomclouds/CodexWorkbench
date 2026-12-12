import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode, Ref } from 'react';
import { Button, Select, StatusText, Toolbar } from '../../../base/index.js';
import type { SearchFieldHandle } from '../../../base/index.js';
import type { DocumentActivity, DocumentExportFormat, DocumentObjectProps } from './contracts.js';
import { blockText, documentText, documentTitleLimit, untitledDocument } from './model.js';
import type { useDocumentDraft } from './useDocumentDraft.js';
import type { useDocumentViewport } from './useDocumentViewport.js';

type ExportAction = NonNullable<DocumentObjectProps['onExport']>;

interface EditorToolbarProps {
  readonly mode: DocumentActivity['mode'];
  readonly editorState?: 'loading' | 'failed';
  readonly iconOnly?: boolean;
  readonly expandControl?: DocumentObjectProps['expandControl'];
  readonly readOnly: boolean;
  readonly annotationActive?: boolean;
  readonly exportOpen: boolean;
  readonly draft: ReturnType<typeof useDocumentDraft>;
  readonly outline?: ReactNode;
  readonly onEdit: () => void;
  readonly onRead: () => void;
  readonly onOpen: () => void;
  readonly onToggleExport: () => void;
  readonly onCloseExport: () => void;
  readonly onExport?: DocumentObjectProps['onExport'];
  readonly onAnnotate?: () => void;
  readonly canAnnotate: boolean;
  readonly onCompare: () => void;
}

function documentIcon(path: string, size?: number, className?: string) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export const documentIcons = {
  open: documentIcon(
    'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3m-5 13h3a2 2 0 0 0 2-2v-3M8 21H5a2 2 0 0 1-2-2v-3',
    17,
  ),
  edit: documentIcon('M15 5l4 4M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4.8 16z', 17),
  export: documentIcon('M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4', 17),
  read: documentIcon(
    'M12 7v15M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h3a6 6 0 0 1 6 6 6 6 0 0 1 6-6h3a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-4a5 5 0 0 0-5 4 5 5 0 0 0-5-4Z',
    17,
  ),
  back: documentIcon('m12 19-7-7 7-7M5 12h14', 16),
  page: documentIcon(
    'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 13h8m-8 4h8',
    undefined,
    'studio-document-page-icon',
  ),
  saved: documentIcon('M20 6 9 17l-5-5'),
};

function DocumentSaveStatus({ draft }: { readonly draft: EditorToolbarProps['draft'] }) {
  if (draft.failure) {
    return <StatusText message="未保存" tone="error" announcement="polite" />;
  }
  if (draft.saving) {
    return <StatusText message="保存中" busy announcement="polite" />;
  }

  return <StatusText message={draft.dirty ? '待保存' : '已保存'} announcement="polite" />;
}

function DocumentCanvasSaveStatus({ draft }: { readonly draft: EditorToolbarProps['draft'] }) {
  const confirmed = !draft.failure && !draft.saving && !draft.dirty;

  return (
    <span
      className="studio-document-canvas-save"
      data-document-save-failed={Boolean(draft.failure) || undefined}
      data-document-save-confirmed={confirmed || undefined}
    >
      {confirmed && documentIcons.saved}
      <DocumentSaveStatus draft={draft} />
    </span>
  );
}

function DocumentExport({
  draft,
  iconOnly,
  exportOpen,
  onToggleExport,
  onCloseExport,
  onExport,
}: Pick<
  EditorToolbarProps,
  'draft' | 'exportOpen' | 'iconOnly' | 'onToggleExport' | 'onCloseExport'
> & {
  readonly onExport: ExportAction;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const activeExport = useRef<AbortController | undefined>(undefined);
  const closeMenu = useEffectEvent(onCloseExport);

  useEffect(() => () => activeExport.current?.abort(), []);
  useLayoutEffect(() => {
    const panel = options.current;
    const anchor = trigger.current;
    if (!exportOpen || !panel) {
      return;
    }

    restoreFocus.current = true;
    panel.querySelector('button')?.focus({ preventScroll: true });

    return () => {
      if (restoreFocus.current) {
        anchor?.focus({ preventScroll: true });
      }
    };
  }, [exportOpen]);
  useEffect(() => {
    const node = menu.current;
    if (!exportOpen || !node) {
      return;
    }

    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !node?.contains(event.target)) {
        restoreFocus.current = false;
        closeMenu();
      }
    }

    const owner = node.ownerDocument;
    owner.addEventListener('pointerdown', closeOutside);

    return () => owner.removeEventListener('pointerdown', closeOutside);
  }, [exportOpen]);

  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (key === 'Tab') {
      restoreFocus.current = false;
      return;
    }

    const arrow = key === 'ArrowDown' || key === 'ArrowUp';
    const boundary = key === 'Home' || key === 'End';
    if (!arrow && !boundary) {
      return;
    }

    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const current = buttons.findIndex((button) => button === event.target);
    const next = {
      ArrowDown: (current + 1) % buttons.length,
      ArrowUp: (current + buttons.length - 1) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[key];
    event.preventDefault();
    buttons[next]?.focus();
  }

  function handleMenuBlur(event: FocusEvent<HTMLDivElement>) {
    const target = event.relatedTarget;
    const toggling = restoreFocus.current && target === trigger.current;
    if (!toggling && !event.currentTarget.contains(target)) {
      restoreFocus.current = false;
      onCloseExport();
    }
  }

  async function exportDocument(format: DocumentExportFormat, signal: AbortSignal) {
    const value = await draft.prepareExport();
    if (value && !signal.aborted) {
      const { title, document } = value;
      await onExport(format, { title, document }, signal);
    }
  }

  function handleExport(format: DocumentExportFormat) {
    if (activeExport.current) {
      return;
    }

    const controller = new AbortController();
    activeExport.current = controller;
    onCloseExport();
    exportDocument(format, controller.signal)
      .finally(() => {
        activeExport.current = undefined;
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          draft.reportFailure(failure);
        }
      });
  }

  return (
    <div ref={menu} className="studio-document-export">
      <button
        ref={trigger}
        type="button"
        className="studio-ui-button"
        data-variant="ghost"
        data-icon-only={iconOnly || undefined}
        aria-label={iconOnly ? '导出文档' : undefined}
        aria-haspopup="menu"
        aria-expanded={exportOpen}
        onClick={onToggleExport}
      >
        {iconOnly ? documentIcons.export : '导出文档'}
      </button>
      {exportOpen && (
        <div
          ref={options}
          className="studio-document-export-options"
          role="menu"
          aria-label="文档导出格式"
          onKeyDown={handleMenuKey}
          onBlur={handleMenuBlur}
        >
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => handleExport('md')}>
            全文 Markdown
          </button>
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => handleExport('html')}>
            全文 HTML
          </button>
          <button type="button" role="menuitem" tabIndex={-1} onClick={() => handleExport('json')}>
            块 JSON
          </button>
        </div>
      )}
    </div>
  );
}

function DocumentModeAction({
  mode,
  editorState,
  iconOnly,
  readOnly,
  annotationActive,
  onEdit,
  onRead,
  onOpen,
}: EditorToolbarProps) {
  function action(label: string, icon: ReactNode, onActivate: () => void, disabled?: boolean) {
    return (
      <Button
        label={label}
        icon={iconOnly ? icon : undefined}
        iconOnly={iconOnly}
        variant={iconOnly ? 'ghost' : undefined}
        disabled={disabled}
        onActivate={onActivate}
      />
    );
  }

  if (editorState === 'loading') {
    return action('取消打开文档编辑器', '×', onRead);
  }
  if (mode === 'edit') {
    return action(iconOnly ? '阅读文档' : '回到阅读', documentIcons.read, onRead, annotationActive);
  }
  if (readOnly) {
    return action('阅读文档', documentIcons.read, onOpen);
  }

  return action(
    '编辑文档',
    documentIcons.edit,
    onEdit,
    annotationActive || editorState === 'failed',
  );
}

function DocumentEditorStatus({ state }: { readonly state: EditorToolbarProps['editorState'] }) {
  if (!state) {
    return null;
  }

  const loading = state === 'loading';
  return (
    <span className="studio-document-editor-status">
      <StatusText
        message={loading ? '正在打开文档编辑器' : '编辑器打开失败，可继续阅读'}
        tone={loading ? 'neutral' : 'error'}
        busy={loading}
        announcement={loading ? 'polite' : 'assertive'}
      />
    </span>
  );
}

function DocumentExpandAction({
  iconOnly,
  expandControl,
  onOpen,
}: Pick<EditorToolbarProps, 'iconOnly' | 'expandControl' | 'onOpen'>) {
  const button = (
    <Button
      label={expandControl?.label ?? '放大阅读'}
      icon={iconOnly ? documentIcons.open : undefined}
      iconOnly={iconOnly}
      variant={iconOnly ? 'ghost' : undefined}
      onActivate={onOpen}
    />
  );

  return expandControl ? (
    <span className="studio-document-expand-control" title={expandControl.title}>
      {button}
    </span>
  ) : (
    button
  );
}

export function DocumentToolbar(props: EditorToolbarProps) {
  const {
    mode,
    editorState,
    iconOnly = false,
    readOnly,
    annotationActive,
    draft,
    outline,
    onExport,
    onAnnotate,
    canAnnotate,
    onCompare,
  } = props;

  function handleRetry() {
    draft.save().catch(draft.reportFailure);
  }

  return (
    <>
      <Toolbar label="文档操作">
        {iconOnly && !editorState && <DocumentCanvasSaveStatus draft={draft} />}
        <DocumentEditorStatus state={editorState} />
        <DocumentModeAction {...props} />
        {mode === 'inline' && <DocumentExpandAction {...props} />}
        {outline}
        {onExport && <DocumentExport {...props} onExport={onExport} />}
        {!onExport && iconOnly && (
          <Button label="导出文档" icon={documentIcons.export} iconOnly variant="ghost" disabled />
        )}
        {onAnnotate && !iconOnly && mode !== 'edit' && (
          <Button
            label="标注所选段落"
            variant="ghost"
            disabled={!canAnnotate}
            onActivate={onAnnotate}
          />
        )}
        {!iconOnly && mode === 'edit' && <DocumentSaveStatus draft={draft} />}
      </Toolbar>
      {draft.failure && (
        <div className="studio-document-notice">
          <StatusText message={draft.failure} tone="error" announcement="assertive" />
          <Button
            label="重试保存"
            disabled={readOnly || annotationActive || draft.saving}
            onActivate={handleRetry}
          />
          <Button label="比较最新内容" onActivate={onCompare} />
        </div>
      )}
    </>
  );
}

interface DocumentReaderToolsProps {
  readonly viewport: ReturnType<typeof useDocumentViewport>;
  readonly searchField: Ref<SearchFieldHandle>;
  readonly showOutline?: boolean;
}

function outlineOptions(headings: ReturnType<typeof useDocumentViewport>['headings']) {
  return [
    { id: '', label: '文档目录', disabled: true },
    ...headings.map((block) => ({ id: block.id, label: blockText(block) || '未命名标题' })),
  ];
}

export function DocumentOutlineSelect({ viewport }: Pick<DocumentReaderToolsProps, 'viewport'>) {
  return (
    <Select
      label="跳转文档标题"
      value=""
      options={outlineOptions(viewport.headings)}
      onValueChange={viewport.reveal}
    />
  );
}

function DocumentSearchIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

export function DocumentReaderTools({
  viewport,
  searchField,
  showOutline = true,
}: DocumentReaderToolsProps) {
  const { headings, find, matches, matchIndex, handleFind, advance, reveal } = viewport;
  const input = useRef<HTMLInputElement>(null);
  const current = matches[Math.min(matchIndex, matches.length - 1)];
  const count = matches.length;
  const position = current ? String(matchIndex + 1) + ' / ' : '';

  useImperativeHandle(
    searchField,
    () => ({
      focus() {
        input.current?.focus();
      },
    }),
    [],
  );

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      advance(event.shiftKey ? -1 : 1);
    }
  }

  return (
    <div className="studio-document-reader-tools">
      <DocumentSearchIcon />
      <input
        ref={input}
        type="search"
        aria-label="文档内查找"
        placeholder="查找文档…"
        value={find}
        onChange={(event) => handleFind(event.currentTarget.value)}
        onKeyDown={handleSearchKey}
      />
      {find.trim() && <StatusText message={position + count + ' 处'} announcement="polite" />}
      {current && (
        <>
          <Button label="定位" variant="ghost" onActivate={() => reveal(current.id)} />
          <Button
            label="上一个匹配"
            iconOnly
            icon="‹"
            variant="ghost"
            onActivate={() => advance(-1)}
          />
          <Button
            label="下一个匹配"
            iconOnly
            icon="›"
            variant="ghost"
            onActivate={() => advance(1)}
          />
        </>
      )}
      {find && (
        <Button
          label="清除文档查找"
          iconOnly
          icon="×"
          variant="ghost"
          onActivate={() => handleFind('')}
        />
      )}
      {showOutline && headings.length > 0 && <DocumentOutlineSelect viewport={viewport} />}
    </div>
  );
}

export function DocumentTitle({
  draft,
  editing,
  readOnly,
  inline,
}: {
  readonly draft: EditorToolbarProps['draft'];
  readonly editing: boolean;
  readonly readOnly: boolean;
  readonly inline: boolean;
}) {
  const title = draft.draft.title || untitledDocument;
  if (!inline) {
    return (
      <input
        className="studio-document-title"
        aria-label="文档标题"
        title={editing ? undefined : title}
        value={draft.draft.title}
        readOnly={!editing || readOnly}
        maxLength={documentTitleLimit}
        onChange={(event) =>
          draft.change({ title: event.currentTarget.value.slice(0, documentTitleLimit) })
        }
      />
    );
  }

  return (
    <h2
      className="studio-document-title"
      aria-label="文档标题"
      title={title}
      data-canvas-drag-surface="title"
    >
      {title}
    </h2>
  );
}

export function DocumentComparison({
  model,
  readOnly,
  onClose,
}: {
  readonly model: EditorToolbarProps['draft'];
  readonly readOnly: boolean;
  readonly onClose: () => void;
}) {
  function handleAdopt() {
    model.useCurrent();
    onClose();
  }

  async function overwrite() {
    if (await model.save(true)) {
      onClose();
    }
  }

  function handleOverwrite() {
    overwrite().catch(model.reportFailure);
  }

  return (
    <section className="studio-document-comparison" role="dialog" aria-label="比较文档草稿">
      <div>
        <h3>最新已保存内容</h3>
        <p>{model.confirmed.title}</p>
        <pre>{documentText(model.confirmed.document)}</pre>
      </div>
      <div>
        <h3>我的草稿</h3>
        <p>{model.draft.title}</p>
        <pre>{documentText(model.draft.document)}</pre>
      </div>
      <Toolbar label="比较结果">
        <Button label="保留草稿" onActivate={onClose} />
        <Button label="采用最新内容" disabled={model.saving} onActivate={handleAdopt} />
        <Button
          label="保存此草稿"
          disabled={readOnly || model.saving}
          onActivate={handleOverwrite}
        />
      </Toolbar>
    </section>
  );
}
