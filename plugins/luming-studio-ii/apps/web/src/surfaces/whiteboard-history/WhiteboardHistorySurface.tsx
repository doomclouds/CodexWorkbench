import {
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type {
  BoardEditReceipt,
  ExportBoardScope,
  WhiteboardScene,
} from '../../data/whiteboard/index.js';
import type { WhiteboardHistorySurfaceProps } from './contracts.js';
import { HistoryAuthorColor } from './HistoryAuthorAvatar.js';
import { RestoreConfirmation } from './RestoreConfirmation.js';
import { RestoreRecovery } from './RestoreRecovery.js';
import { useVersionRestore } from './useVersionRestore.js';
import { VersionHistoryPanel } from './VersionHistoryPanel.js';
import { VersionPreview } from './VersionPreview.js';
import './whiteboard-history.css';

interface HistoricalPreview {
  readonly scene: WhiteboardScene;
  readonly controller: AbortController;
  readonly trigger: HTMLButtonElement;
  readonly fallback: HTMLElement;
}

function useCompactHistory(anchor: HTMLElement | null) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const query = anchor?.ownerDocument.defaultView?.matchMedia?.('(max-width: 900px)');
      query?.addEventListener('change', listener);
      return () => query?.removeEventListener('change', listener);
    },
    [anchor],
  );
  const getSnapshot = useCallback(
    () => anchor?.ownerDocument.defaultView?.matchMedia?.('(max-width: 900px)').matches ?? false,
    [anchor],
  );

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function BoardHistorySession(history: WhiteboardHistorySurfaceProps) {
  const { anchor, boardId, revision, service, canEdit, onRestored, onClose, onPreviewChange } =
    history;
  const [preview, setPreview] = useState<HistoricalPreview>();
  const [listMode, setListMode] = useState<'automatic' | 'hidden' | 'shown'>('automatic');
  const [previewPanelAnchor, setPreviewPanelAnchor] = useState<HTMLElement | null>(null);
  const [previewActionHost, setPreviewActionHost] = useState<HTMLDivElement | null>(null);
  const returningPreview = useRef<HistoricalPreview>(undefined);
  const restoreTrigger = useRef<() => void>(undefined);
  const notifyPreview = useEffectEvent((active: boolean) => onPreviewChange?.(active));
  const restore = useVersionRestore({ ...history, onRestored: handleRestored });
  const stopHiddenRestore = useEffectEvent(restore.handleCancelRestore);
  const compact = useCompactHistory(anchor ?? preview?.fallback ?? null);
  const listOpen =
    Boolean(anchor) && (!preview || listMode === 'shown' || (listMode === 'automatic' && !compact));

  useLayoutEffect(() => {
    if (!anchor && !preview) {
      stopHiddenRestore();
    }
  }, [anchor, preview]);

  useLayoutEffect(() => {
    if (!preview) {
      return;
    }

    notifyPreview(true);
    return () => {
      preview.controller.abort();
      notifyPreview(false);
    };
  }, [preview]);

  useLayoutEffect(() => {
    if (preview || !returningPreview.current) {
      return;
    }

    const { trigger, fallback, scene } = returningPreview.current;
    returningPreview.current = undefined;
    const record = fallback.ownerDocument.querySelector<HTMLButtonElement>(
      `[aria-label="版本历史面板"] [aria-label="展开版本 ${scene.revision}"]`,
    );
    const target = trigger.isConnected && !trigger.disabled ? trigger : (record ?? fallback);
    if (target.isConnected) {
      target.focus({ preventScroll: target !== record });
    }
  }, [preview]);

  function handlePreview(scene: WhiteboardScene, trigger: HTMLButtonElement) {
    if (anchor && preview?.scene.revision !== scene.revision) {
      setListMode('automatic');
      setPreview({ scene, trigger, fallback: anchor, controller: new AbortController() });
    }
  }

  function handleExit() {
    restore.handleCancelRestore();
    returningPreview.current = preview;
    setPreview(undefined);
    setListMode('automatic');
  }

  function handleRestored(receipt: BoardEditReceipt) {
    returningPreview.current = preview;
    setPreview(undefined);
    setListMode('automatic');
    onRestored(receipt);
  }

  function handleClosePanel() {
    restore.handleCancelRestore();
    if (preview) {
      setListMode('hidden');
    } else {
      onClose();
    }
  }

  function handleRequestRestore(source: bigint, scope: ExportBoardScope, restoreFocus: () => void) {
    restoreTrigger.current = restoreFocus;
    restore.handleRequestRestore(source, scope);
  }

  function focusAfterConfirmation() {
    if (restore.recovery) {
      (anchor ?? preview?.fallback)?.focus({ preventScroll: true });
    } else {
      restoreTrigger.current?.();
    }
  }

  const { confirmation } = restore;
  const busy = restore.pending !== undefined;

  return (
    <div className="whiteboard-history-layers" ref={setPreviewActionHost}>
      {preview && (
        <VersionPreview
          key={preview.scene.revision.toString()}
          history={history}
          scene={preview.scene}
          lifetime={preview.controller.signal}
          restore={restore}
          actionHost={previewActionHost}
          onPanelAnchor={setPreviewPanelAnchor}
          listOpen={listOpen}
          onOpenList={anchor ? () => setListMode('shown') : undefined}
          onExit={handleExit}
          onRequestRestore={handleRequestRestore}
        />
      )}
      {anchor && (
        <VersionHistoryPanel
          open={listOpen}
          anchor={anchor}
          previewAnchor={preview ? previewPanelAnchor : null}
          boardId={boardId}
          revision={revision}
          previewRevision={preview?.scene.revision}
          canRestore={canEdit && !restore.recovery}
          busy={busy}
          service={service}
          recovery={
            confirmation ? undefined : <RestoreRecovery restore={restore} canEdit={canEdit} />
          }
          onClose={handleClosePanel}
          onPreview={handlePreview}
          onReturnToCurrent={handleExit}
          onRequestRestore={handleRequestRestore}
        />
      )}
      {confirmation && (
        <RestoreConfirmation
          command={confirmation}
          stale={!restore.recovery && confirmation.expectedCurrentRevision !== revision}
          unknownResult={Boolean(restore.recovery) && !busy}
          pending={busy}
          error={restore.notice?.message}
          onCancel={restore.handleCancelRestore}
          onConfirm={restore.handleConfirmRestore}
          restoreFocus={focusAfterConfirmation}
        />
      )}
    </div>
  );
}

export function WhiteboardHistorySurface(props: WhiteboardHistorySurfaceProps) {
  return (
    <HistoryAuthorColor value={props.colorForAuthor}>
      <BoardHistorySession key={props.boardId} {...props} />
    </HistoryAuthorColor>
  );
}
