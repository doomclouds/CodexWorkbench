import {
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
} from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, ScrollRegion, StatusText } from '../../../base/index.js';
import type { DocumentObjectProps } from './contracts.js';
import { plainDocumentInput, useDocumentAnnotations } from './document-annotations.js';
import {
  CanvasDocumentLayout,
  DocumentViewportHeading,
  DocumentViewportSurface,
  documentHeadingStyle,
  documentLayout,
  documentReadingShadow,
} from './document-presentation.js';
import { DocumentReadingLayout } from './DocumentFocusedReading.js';
import { DocumentReadView } from './DocumentReadView.js';
import {
  documentIcons,
  DocumentComparison,
  DocumentTitle,
  DocumentToolbar,
} from './DocumentToolbar.js';
import { untitledDocument } from './model.js';
import { useDocumentDraft } from './useDocumentDraft.js';
import { useDocumentPan } from './useDocumentPan.js';
import { useDocumentView } from './useDocumentView.js';
import { nativeControl, useDocumentViewport } from './useDocumentViewport.js';
import './document-object.css';

const vendorMenu =
  '.bn-suggestion-menu,[role="menu"],[role="listbox"],.bn-container [role="dialog"]';
const paperColors = {
  light: { fill: '#fffdf9', ink: '#2c2622' },
  dark: { fill: '#2d2621', ink: '#f6eee8' },
};

function usePanelPresentation(
  {
    paper,
    canvas,
    focusedReading,
  }: Pick<DocumentObjectProps, 'paper' | 'canvas' | 'focusedReading'>,
  expanded: boolean,
) {
  const canvasLayout = useContext(CanvasDocumentLayout);
  const scheme = paper?.scheme ?? 'light';
  const defaults = scheme === 'dark' ? paperColors.dark : paperColors.light;
  const backgroundColor = paper?.fill ?? defaults.fill;
  const color = paper?.ink ?? defaults.ink;
  const inline = expanded ? undefined : canvas;
  const layout = expanded ? undefined : (canvasLayout ?? (inline && documentLayout(inline)));
  const shell = { backgroundColor, color, colorScheme: scheme };
  const headingStyle = inline && documentHeadingStyle(inline.zoom);
  const style = {
    backgroundColor: focusedReading
      ? 'var(--studio-ui-canvas, Canvas)'
      : (paper?.backdrop ?? backgroundColor),
    color: focusedReading ? 'var(--board-chrome-text, CanvasText)' : color,
    colorScheme: focusedReading ? undefined : scheme,
    '--studio-document-paper': backgroundColor,
    '--document-reading-shadow': documentReadingShadow(inline?.zoom),
  } as CSSProperties;
  const surface = {
    inlineCanvas: layout !== undefined,
    className: 'studio-document-surface',
    'data-document-layout': layout,
    'data-document-focused-reading': focusedReading || undefined,
    'data-paper-scheme': scheme,
    style,
  };

  return { shell, surface, headingStyle };
}

export function DocumentContentUnavailable(
  props: Pick<DocumentObjectProps, 'paper' | 'focusedReading'> & { readonly title: string },
) {
  const { focusedReading = false } = props;
  const { shell, surface } = usePanelPresentation(props, focusedReading);
  const label = props.title.trim() || untitledDocument;

  return (
    <DocumentViewportSurface {...surface} data-document-content-unavailable="">
      <DocumentViewportHeading
        inlineCanvas={surface.inlineCanvas}
        className={focusedReading ? 'studio-document-focused-heading' : 'studio-document-top'}
      >
        <DocumentCanvasHeading visible={surface.inlineCanvas || focusedReading} />
        <h3 className="studio-document-title" title={label}>
          {label}
        </h3>
      </DocumentViewportHeading>
      <div className="studio-document-unavailable" style={shell}>
        <StatusText message="暂未取得文档正文" announcement="polite" />
      </div>
    </DocumentViewportSurface>
  );
}

function DocumentCanvasHeading({
  visible,
  moveHandle,
  locked,
}: {
  readonly visible: boolean;
  readonly moveHandle?: boolean;
  readonly locked?: boolean;
}) {
  if (!visible) {
    return null;
  }

  return (
    <span className="studio-document-canvas-symbols">
      {moveHandle && (
        <button
          className="studio-document-move"
          data-canvas-drag-surface="title"
          type="button"
          aria-label="移动文档"
          title={locked ? '文档位置已锁定' : '拖动把手移动文档'}
          disabled={locked}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="9" cy="5" r="1" />
            <circle cx="9" cy="12" r="1" />
            <circle cx="9" cy="19" r="1" />
            <circle cx="15" cy="5" r="1" />
            <circle cx="15" cy="12" r="1" />
            <circle cx="15" cy="19" r="1" />
          </svg>
        </button>
      )}
      {documentIcons.page}
    </span>
  );
}

function vendorControlsOpen(container: HTMLElement) {
  const dialog = container.closest('dialog');
  const menus = (dialog ?? container).querySelectorAll<HTMLElement>(vendorMenu);

  return Array.from(menus).some((menu) => menu.getClientRects().length > 0);
}

function blockTarget(target: EventTarget | null) {
  if (target instanceof Element && !target.closest(nativeControl)) {
    return target.closest<HTMLElement>('[data-document-read-block]')?.dataset.documentReadBlock;
  }
}

export function DocumentObject(props: DocumentObjectProps) {
  const {
    interactive = true,
    readOnly = false,
    theme = 'light',
    focusedReading = false,
    annotationActive,
    nativeBlockRequest,
    expandControl,
    locked = false,
    onOpenPresentation,
    onClosePresentation,
    onActivity,
    onExport,
    resolveImage,
    uploadImage,
  } = props;
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const [composing, setComposing] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const writesPaused = [readOnly, annotationActive].some(Boolean);
  const {
    view,
    setView,
    mode: phase,
    standalone,
    editor: DocumentEditor,
    editorState,
  } = useDocumentView(props, composing);
  const draft = useDocumentDraft({ ...props, readOnly: writesPaused, composing });
  const { dirty, saving } = draft;
  const viewport = useDocumentViewport(
    phase,
    draft.draft.document,
    draft.confirmed.version,
    nativeBlockRequest,
    focusedReading,
    view.mode === 'edit',
  );
  const {
    scroll,
    body: paperNode,
    searchField,
    handleScroll,
    attachPaper,
    captureSelection,
    matchingIds,
    currentId,
  } = viewport;
  const pan = useDocumentPan(phase, paperNode, scroll);
  const expanded = phase !== 'inline';
  const editing = phase === 'edit';
  const { shell, surface, headingStyle } = usePanelPresentation(props, expanded);
  const showIcons = surface.inlineCanvas || focusedReading;
  const observe = useEffectEvent(() => {
    onActivity?.({ mode: phase, dirty, saving, composing });
  });
  const focusReader = (focusedReading || interactive) && !editing;
  const annotation = useDocumentAnnotations(props, viewport, editing);

  useEffect(() => observe(), [phase, dirty, saving, composing]);
  useLayoutEffect(() => {
    if (focusReader) {
      paperNode.current?.parentElement?.focus({ preventScroll: true });
    }
  }, [focusedReading, focusReader, paperNode]);

  const capturePortal = useCallback((node: HTMLElement | null) => {
    if (node) {
      setPortal(node.ownerDocument.body);
    }
  }, []);

  function openEditor(focusBlockId?: string) {
    if (!writesPaused && !editorState) {
      setView({ mode: 'edit', focusBlockId: focusBlockId ?? viewport.firstVisibleBlock() });
    }
  }

  async function switchMode(mode: 'inline' | 'read') {
    if (composing || !(await draft.prepareExit())) {
      return false;
    }

    setComparing(false);
    setExportOpen(false);
    setView({ mode });

    return true;
  }

  function handleBack() {
    if (exportOpen) {
      setExportOpen(false);
    } else if (comparing) {
      setComparing(false);
    } else {
      switchMode('inline')
        .then((closed) => {
          if (closed && focusedReading) {
            onClosePresentation?.();
          }
        })
        .catch(draft.reportFailure);
    }
  }

  function handleRead() {
    switchMode('read').catch(draft.reportFailure);
  }

  function handleOpen() {
    if (phase === 'read') {
      paperNode.current?.parentElement?.focus({ preventScroll: true });
      return;
    }

    if (!onOpenPresentation) {
      setView({ mode: 'read' });
      return;
    }
    handleRead();
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || editing || readOnly) {
      return;
    }
    if (annotationActive || !plainDocumentInput(event)) {
      return;
    }

    const target = event.target;
    if (target instanceof Element && target.closest(nativeControl)) {
      return;
    }

    event.stopPropagation();
    openEditor(blockTarget(target));
  }

  function handleKeyDownCapture(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') {
      return;
    }

    const composingNow = composing || event.nativeEvent.isComposing;
    if (composingNow || event.repeat) {
      return;
    }

    const localDialog = comparing || exportOpen;
    const ownsEditingEscape = editing && !vendorControlsOpen(event.currentTarget);
    const editingOwnsEscape = (ownsEditingEscape || editorState === 'loading') && !annotationActive;

    if (!localDialog && !editingOwnsEscape) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (localDialog) {
      setExportOpen(false);
      setComparing(false);
    } else {
      handleRead();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (annotation.handleAnnotationKey(event)) {
      return;
    }

    pan.handleKeyDown(event);
    if (handleReadingShortcut(event)) {
      return;
    }

    const command = event.ctrlKey || event.metaKey;
    if (expanded && command && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      event.stopPropagation();
      searchField.current?.focus();
      return;
    }

    viewport.handleSelectAll(event);
  }

  function handleReadingShortcut(event: KeyboardEvent<HTMLDivElement>): boolean {
    const composingNow = event.nativeEvent.isComposing || event.key === 'Process';
    if (event.defaultPrevented || event.repeat || composingNow) {
      return false;
    }

    const canExitReader = focusedReading && !editing && !annotationActive;
    if (canExitReader && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleBack();

      return true;
    }

    const enterEditor = event.key === 'Enter' || event.key === 'F2';
    const target = event.target;
    const readingArea = paperNode.current?.parentElement;
    const inReader = target instanceof Element && readingArea?.contains(target);
    if (!enterEditor || !plainDocumentInput(event) || !inReader) {
      return false;
    }

    const blockedEditor = readOnly || editing || annotationActive;
    if (blockedEditor || target.closest(nativeControl)) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();
    openEditor(blockTarget(target));

    return true;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    pan.handlePointerDown(event);
    if (event.defaultPrevented || event.button !== 0 || !focusReader) {
      return;
    }

    const target = event.target;
    const reader = paperNode.current?.parentElement;
    const inReader = target instanceof Element && reader?.contains(target);
    if (inReader && !target.closest(nativeControl)) {
      reader?.focus({ preventScroll: true });
    }
  }

  function renderActions(outline?: ReactNode) {
    return (
      <DocumentToolbar
        mode={phase}
        editorState={editorState}
        iconOnly={showIcons}
        expandControl={expandControl}
        readOnly={readOnly}
        annotationActive={annotationActive}
        draft={draft}
        outline={outline}
        exportOpen={exportOpen}
        onEdit={() => openEditor()}
        onOpen={handleOpen}
        onRead={handleRead}
        onExport={onExport}
        onToggleExport={() => setExportOpen((current) => !current)}
        onCloseExport={() => setExportOpen(false)}
        onAnnotate={annotation.onAnnotate}
        canAnnotate={viewport.canAnnotate}
        onCompare={() => setComparing(true)}
      />
    );
  }
  const content = (
    <ScrollRegion label="文档正文" axis="both" contain ref={scroll} onScroll={handleScroll}>
      <div
        ref={attachPaper}
        className="studio-document-paper"
        data-canvas-drag-surface={expanded ? undefined : 'background'}
        style={shell}
        onDoubleClick={handleDoubleClick}
        onClickCapture={annotation.handleAnnotationClick}
        onPointerUp={captureSelection}
        onKeyUp={captureSelection}
      >
        {DocumentEditor ? (
          <DocumentEditor
            value={draft.draft.document}
            editable={!writesPaused || composing}
            theme={shell.colorScheme}
            focusBlockId={view.focusBlockId}
            resolveImage={resolveImage}
            uploadImage={uploadImage}
            onChange={(document) => draft.change({ document })}
            onCompositionChange={setComposing}
          />
        ) : (
          <DocumentReadView
            value={draft.draft.document}
            resolveImage={resolveImage}
            matchingIds={matchingIds}
            selectedId={currentId}
            annotation={annotation.enabled}
          />
        )}
      </div>
    </ScrollRegion>
  );
  const body = (
    <DocumentViewportSurface
      {...surface}
      data-document-view={phase}
      data-canvas-native={annotation.useNativeSurface ? '' : undefined}
      onKeyDownCapture={handleKeyDownCapture}
      onKeyDown={handleKeyDown}
      onKeyUp={pan.handleKeyUp}
      onBlur={pan.resetDrag}
      onPointerDown={handlePointerDown}
      onPointerMove={pan.handlePointerMove}
      onPointerUp={pan.handlePointerEnd}
      onPointerCancel={pan.handlePointerEnd}
    >
      <DocumentReadingLayout
        focused={focusedReading}
        onBack={onClosePresentation ? handleBack : undefined}
        closingDisabled={composing}
        viewport={viewport}
        expanded={expanded}
        interactive={annotation.allowReadBody}
        headingStyle={headingStyle}
        heading={
          <>
            <DocumentCanvasHeading
              visible={showIcons}
              moveHandle={surface.inlineCanvas}
              locked={locked || writesPaused}
            />
            <DocumentTitle
              draft={draft}
              editing={editing}
              readOnly={writesPaused}
              inline={!expanded}
            />
          </>
        }
        renderActions={renderActions}
        comparison={
          comparing && (
            <DocumentComparison
              model={draft}
              readOnly={writesPaused}
              onClose={() => setComparing(false)}
            />
          )
        }
      >
        {content}
      </DocumentReadingLayout>
    </DocumentViewportSurface>
  );

  return (
    <section
      ref={capturePortal}
      aria-label="白板文档"
      className="studio-document-object"
      data-theme={theme}
    >
      {standalone && portal
        ? createPortal(
            <Dialog
              open
              title={draft.draft.title || untitledDocument}
              closeLabel="返回画板"
              onRequestClose={handleBack}
            >
              {body}
            </Dialog>,
            portal,
          )
        : body}
    </section>
  );
}
