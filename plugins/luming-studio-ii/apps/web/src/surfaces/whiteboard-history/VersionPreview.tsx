import { ChevronDown, Clock3, Download, RotateCcw } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type {
  ExportBoardScope,
  ExportBoardVersionCommand,
  WhiteboardScene,
} from '../../data/whiteboard/index.js';
import {
  ActionMenu,
  AnchoredPopover,
  Button,
  Select,
  StatusText,
  type ButtonHandle,
} from '../../ui/base/index.js';
import type { RequestHistoryRestore, WhiteboardHistorySurfaceProps } from './contracts.js';
import { RestoreRecovery } from './RestoreRecovery.js';
import { useVersionExport } from './useVersionExport.js';
import type { VersionRestore } from './useVersionRestore.js';

interface VersionPreviewProps {
  readonly history: Pick<
    WhiteboardHistorySurfaceProps,
    'anchor' | 'boardId' | 'canEdit' | 'service' | 'download' | 'renderPreview'
  >;
  readonly scene: WhiteboardScene;
  readonly lifetime: AbortSignal;
  readonly restore: VersionRestore;
  readonly actionHost: HTMLElement | null;
  readonly onPanelAnchor: (element: HTMLElement | null) => void;
  readonly listOpen: boolean;
  readonly onOpenList?: () => void;
  readonly onExit: () => void;
  readonly onRequestRestore: RequestHistoryRestore;
}

type ScopeKind = ExportBoardScope['kind'];

function actionScope(kind: ScopeKind, selection: readonly string[]): ExportBoardScope {
  return kind === 'whole' ? { kind } : { kind, objectIds: [...selection] };
}

const exportFormats = [
  ['json', '导出 JSON'],
  ['svg', '导出 SVG'],
  ['png', '导出 PNG'],
  ['html', '导出整板 HTML'],
] as const;

function VersionExportControl({
  selection,
  busy,
  onExport,
  actionHost,
}: {
  readonly selection: readonly string[];
  readonly busy: boolean;
  readonly onExport: (format: ExportBoardVersionCommand['format'], scope: ExportBoardScope) => void;
  readonly actionHost: HTMLElement | null;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [scope, setScope] = useState<ScopeKind>('whole');
  const panel = useRef<HTMLDivElement>(null);
  const currentScope = selection.length > 0 ? scope : 'whole';

  function handleExport(format: ExportBoardVersionCommand['format']) {
    setAnchor(null);
    anchor?.focus({ preventScroll: true });
    onExport(format, actionScope(format === 'html' ? 'whole' : currentScope, selection));
  }

  return (
    <>
      <button
        type="button"
        className="studio-ui-button"
        aria-label="导出历史版本"
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-disabled={busy || undefined}
        onClick={(event) => {
          if (!busy) {
            setAnchor(anchor ? null : event.currentTarget);
          }
        }}
      >
        <Download size={14} aria-hidden="true" />
        导出
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <AnchoredPopover
        open={anchor !== null}
        anchor={anchor}
        label="导出历史版本"
        align="end"
        portalRoot={actionHost}
        initialFocus={() => panel.current?.querySelector('select')?.focus({ preventScroll: true })}
        onRequestClose={(reason) => {
          setAnchor(null);
          if (reason === 'escape') {
            anchor?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="whiteboard-history-preview__export" ref={panel}>
          <Select
            label="导出范围"
            value={currentScope}
            disabled={busy}
            options={[
              { id: 'whole', label: '整张白板' },
              {
                id: 'selection',
                label: '所选对象 (' + selection.length + ')',
                disabled: selection.length === 0,
              },
            ]}
            onValueChange={(value) => setScope(value === 'selection' ? 'selection' : 'whole')}
          />
          <div className="whiteboard-history-preview__formats">
            {exportFormats.map(([format, label]) => (
              <Button
                key={format}
                label={label}
                variant="ghost"
                disabled={busy}
                onActivate={() => handleExport(format)}
              />
            ))}
          </div>
        </div>
      </AnchoredPopover>
    </>
  );
}

export function VersionPreview({
  history,
  scene,
  lifetime,
  restore,
  actionHost,
  onPanelAnchor,
  listOpen,
  onOpenList,
  onExit,
  onRequestRestore,
}: VersionPreviewProps) {
  const { boardId, service, canEdit, download, renderPreview } = history;
  const [selection, setSelection] = useState<readonly string[]>([]);
  const [restoreAnchor, setRestoreAnchor] = useState<HTMLButtonElement | null>(null);
  const exitButton = useRef<ButtonHandle>(null);
  const listButton = useRef<ButtonHandle>(null);
  const priorListOpen = useRef(listOpen);
  const restoreButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => exitButton.current?.focus(), []);
  useLayoutEffect(() => {
    if (priorListOpen.current && !listOpen) {
      listButton.current?.focus();
    }
    priorListOpen.current = listOpen;
  }, [listOpen]);

  const exporting = useVersionExport({
    boardId,
    service,
    sourceRevision: scene.revision,
    download,
  });
  const restoring = restore.pending !== undefined;
  const busy = restoring || exporting.pending;

  function focusRestore() {
    restoreButton.current?.focus({ preventScroll: true });
  }

  function requestRestore(scope: ScopeKind) {
    setRestoreAnchor(null);
    onRequestRestore(scene.revision, actionScope(scope, selection), focusRestore);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const isEscape = event.key === 'Escape' && !event.defaultPrevented;
    if (isEscape && !restore.confirmation) {
      event.preventDefault();
      onExit();
    }
  }

  const loadPayloads = useCallback(
    async (ids: readonly string[], signal?: AbortSignal) => {
      const combined = signal ? AbortSignal.any([signal, lifetime]) : lifetime;
      combined.throwIfAborted();
      const result = await service.getVersionPayloads(scene.boardId, scene.revision, ids, combined);
      combined.throwIfAborted();

      return result;
    },
    [lifetime, scene.boardId, scene.revision, service],
  );

  return (
    <>
      <section
        className="whiteboard-history-preview"
        aria-label="历史版本预览"
        onKeyDown={handleKeyDown}
      >
        <header className="whiteboard-history-preview__banner">
          <p className="whiteboard-history-preview__heading">
            <Clock3 size={16} aria-hidden="true" />
            <span>正在预览版本 {scene.revision.toString()}，当前白板未改变。</span>
          </p>
          <div className="whiteboard-history-preview__controls">
            <Button ref={exitButton} label="退出预览" variant="ghost" onActivate={onExit} />
            {!listOpen && onOpenList && (
              <Button ref={listButton} label="版本列表" variant="ghost" onActivate={onOpenList} />
            )}
            <VersionExportControl
              selection={selection}
              busy={busy}
              onExport={exporting.handleExport}
              actionHost={actionHost}
            />
            {canEdit && (
              <button
                ref={restoreButton}
                type="button"
                className="studio-ui-button"
                data-variant="primary"
                aria-haspopup={selection.length ? 'menu' : undefined}
                aria-expanded={selection.length ? restoreAnchor !== null : undefined}
                disabled={busy || Boolean(restore.recovery)}
                onClick={(event) => {
                  if (selection.length) {
                    setRestoreAnchor(restoreAnchor ? null : event.currentTarget);
                  } else {
                    requestRestore('whole');
                  }
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                恢复此版本
                {selection.length > 0 && <ChevronDown size={12} aria-hidden="true" />}
              </button>
            )}
          </div>
          {exporting.pending && <StatusText message="正在导出版本…" announcement="polite" busy />}
          {exporting.notice && (
            <div className="whiteboard-history-preview__notice">
              <StatusText
                message={exporting.notice.message}
                tone={exporting.notice.tone}
                announcement="polite"
              />
              {exporting.notice.retry && (
                <Button
                  label={exporting.notice.retry.label}
                  variant="ghost"
                  disabled={busy}
                  onActivate={exporting.notice.retry.onActivate}
                />
              )}
            </div>
          )}
          {!restore.confirmation && !listOpen && (
            <RestoreRecovery restore={restore} canEdit={canEdit} />
          )}
          <span
            ref={onPanelAnchor}
            className="whiteboard-history-preview__panel-anchor"
            aria-hidden="true"
          />
        </header>
        <div className="whiteboard-history-preview__canvas">
          {renderPreview({ scene, loadPayloads, selection, onSelectionChange: setSelection })}
        </div>
      </section>
      {canEdit && (
        <ActionMenu
          open={restoreAnchor !== null}
          anchor={restoreAnchor}
          label="恢复范围"
          items={[
            { id: 'whole', label: '恢复整张白板' },
            {
              id: 'selection',
              label: '恢复所选对象 (' + selection.length + ')',
              disabled: selection.length === 0,
            },
          ]}
          returnFocus={focusRestore}
          onAction={(value) => requestRestore(value === 'selection' ? 'selection' : 'whole')}
          onRequestClose={() => setRestoreAnchor(null)}
        />
      )}
    </>
  );
}
