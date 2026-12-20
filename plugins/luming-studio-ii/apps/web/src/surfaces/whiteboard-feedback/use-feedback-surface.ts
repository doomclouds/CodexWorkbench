import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type {
  FeedbackPoint,
  FeedbackSelectionTarget,
  FeedbackTarget,
  FeedbackThread,
} from '../../data/feedback/index.js';
import type {
  FeedbackCanvasObject,
  FeedbackViewport,
  WhiteboardFeedbackSurfaceProps,
} from './contracts.js';
import { locateDraft, selectionTarget, targetAt } from './geometry.js';
import { describeFeedbackTarget, feedbackDraftExcerpt } from './target-description.js';
import { useFeedbackDrafts, type CreateDraft } from './thread-draft.js';
import { useFeedbackAttachment } from './use-feedback-attachment.js';
import { useFeedbackCommand } from './use-feedback-command.js';
import {
  useFeedbackContentLocations,
  type AnchorSelection,
} from './use-feedback-content-locations.js';
import { useFeedbackQueries } from './use-feedback-queries.js';
import { useFeedbackShortcut } from './use-feedback-shortcut.js';

interface SelectedThread extends AnchorSelection {
  readonly placement: 'list' | 'pin';
}

function useFeedbackSelection(panelOpen: boolean, annotating: boolean) {
  const [selection, setSelection] = useState<SelectedThread>();
  const [view, setView] = useState({ panelOpen, annotating });
  if (view.panelOpen !== panelOpen || view.annotating !== annotating) {
    setView({ panelOpen, annotating });
    const outOfList = panelOpen && selection?.placement === 'pin';
    const outOfPin = !panelOpen && selection?.placement === 'list';
    const stoppedAnnotating = view.annotating && !annotating;
    if (outOfList || outOfPin || stoppedAnnotating) {
      setSelection(undefined);
    }
  }

  const activeThreadId = selection?.id;
  const selectedPin = selection?.placement === 'pin' && !panelOpen;
  const expandedId = selection?.placement === 'list' && panelOpen ? activeThreadId : undefined;
  return { selection, setSelection, activeThreadId, selectedPin, expandedId };
}

function sameRangeBounds(
  previous: FeedbackSelectionTarget['bounds'],
  next: FeedbackSelectionTarget['bounds'],
  viewport: FeedbackViewport,
) {
  const zoomY = viewport.zoomY ?? viewport.zoom;
  return (
    previous !== undefined &&
    next !== undefined &&
    Math.abs(previous.x - next.x) * viewport.zoom <= 1 &&
    Math.abs(previous.x + previous.width - next.x - next.width) * viewport.zoom <= 1 &&
    Math.abs(previous.y - next.y) * zoomY <= 1 &&
    Math.abs(previous.y + previous.height - next.y - next.height) * zoomY <= 1
  );
}

function sameDraftTarget(
  previous: FeedbackTarget,
  next: FeedbackTarget,
  viewport: FeedbackViewport,
) {
  if (previous.kind === 'object' && next.kind === 'object') {
    return previous.objectId === next.objectId;
  }

  if (previous.kind === 'selection' && next.kind === 'selection') {
    if (previous.objects.length === 0 && next.objects.length === 0) {
      return sameRangeBounds(previous.bounds, next.bounds, viewport);
    }

    return (
      previous.objects.length === next.objects.length &&
      previous.objects.every(({ objectId }) =>
        next.objects.some((object) => object.objectId === objectId),
      )
    );
  }

  if (
    previous.kind === 'content' &&
    next.kind === 'content' &&
    previous.objectId === next.objectId
  ) {
    const oldContent = previous.content;
    const newContent = next.content;
    if (oldContent.kind === 'todo' && newContent.kind === 'todo') {
      return oldContent.itemId === newContent.itemId;
    }

    return (
      oldContent.kind === 'document' &&
      newContent.kind === 'document' &&
      oldContent.blockIds.length === newContent.blockIds.length &&
      oldContent.blockIds.every((id, index) => id === newContent.blockIds[index])
    );
  }
  return false;
}

function useHostRequest<T extends { readonly sequence: number }>(
  request: T | undefined,
  active: boolean,
  receive: (request: T) => void,
  timing: 'immediate' | 'microtask' = 'immediate',
) {
  const handled = useRef<number | undefined>(undefined);
  const pick = useEffectEvent(receive);

  useEffect(() => {
    if (!request || !active || handled.current === request.sequence) {
      return;
    }

    let current = true;
    const dispatch = () => {
      if (current) {
        handled.current = request.sequence;
        pick(request);
      }
    };

    if (timing === 'immediate') {
      dispatch();
      return;
    }

    queueMicrotask(dispatch);
    return () => {
      current = false;
    };
  }, [request, active, timing]);
}

function targetChanged(progress: ReturnType<typeof useFeedbackCommand>['progress']) {
  return progress?.kind === 'error' && progress.reason === 'targetChanged';
}

function readMovedDraftTarget(
  draft: CreateDraft | undefined,
  objects: ReadonlyMap<string, FeedbackCanvasObject>,
  progress: ReturnType<typeof useFeedbackCommand>['progress'],
  canWrite: boolean,
) {
  const target = draft?.target;
  if (!canWrite || target?.kind !== 'object') {
    return undefined;
  }
  if (!targetChanged(progress)) {
    return undefined;
  }

  const current = objects.get(target.objectId);
  if (current && current.geometryVersion !== target.geometryVersion) {
    return { ...target, geometryVersion: current.geometryVersion };
  }
}

export function useFeedbackSurface(props: WhiteboardFeedbackSurfaceProps) {
  const {
    canEdit,
    viewing,
    objects,
    viewport,
    panelOpen,
    onPanelOpenChange,
    anchor,
    annotationActive,
    onAnnotationActiveChange,
    onUnresolvedChange,
    annotationRequest,
    selectionAnnotationRequest,
    pointAnnotationRequest,
    hostPicking,
    focusedObjectId,
    contentAnnotationRequest,
    singleKeys = true,
  } = props;
  const [localAnnotation, setLocalAnnotation] = useState(false);
  const annotating = annotationActive ?? localAnnotation;
  const { selection, setSelection, activeThreadId, selectedPin, expandedId } = useFeedbackSelection(
    panelOpen,
    annotating,
  );
  const [createDraft, setCreateDraft] = useState<CreateDraft>();
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftTargetConflict, setDraftTargetConflict] = useState(false);
  const draftSequence = useRef(0);
  const stage = useRef<HTMLDivElement>(null);
  const triggerPin = useRef<HTMLButtonElement | undefined>(undefined);
  const objectsById = useMemo(
    () => new Map(objects.map((object) => [object.id, object])),
    [objects],
  );
  const { threadDraft, draftThreadIds, clearDraft, handleSetThreadDraft } =
    useFeedbackDrafts(activeThreadId);
  const queries = useFeedbackQueries({ ...props, enabled: !viewing, threadId: activeThreadId });
  const draftShown = annotating && draftOpen && !panelOpen;
  const contentLocation = useFeedbackContentLocations({
    ...props,
    objects: objectsById,
    pinnedThreads: queries.pinnedThreads,
    selection,
    detail: queries.detail.page,
    draft: draftShown ? createDraft : undefined,
  });
  const canWrite = canEdit && queries.canWrite;
  const attachment = useFeedbackAttachment({ ...props, onChanged: queries.refresh });

  const command = useFeedbackCommand({
    ...props,
    onApplied(result, operation, attach) {
      queries.refresh();
      if (operation.kind === 'create') {
        setSelection({
          id: result.threadId,
          placement: 'pin',
          draftTarget: operation.anchor,
          draftPoint: contentLocation.draftPoint ?? createDraft?.frozenPoint,
        });
        setCreateDraft(undefined);
        setDraftOpen(false);
        setDraftTargetConflict(false);
      }

      if (result.deleted) {
        setSelection(undefined);
      }

      if (result.deleted || operation.kind === 'reply' || operation.kind === 'edit') {
        clearDraft(result.threadId);
      }
      if (attach && !result.deleted) {
        attachment.request(
          { threadId: result.threadId, threadVersion: result.threadVersion },
          true,
        );
      }
    },
  });
  const blocked = command.progress?.kind === 'unknown' || command.progress?.kind === 'saving';
  const composing = Boolean(createDraft?.text.trim());

  function changeAnnotation(active: boolean) {
    if (annotationActive === undefined) {
      setLocalAnnotation(active);
    }

    onAnnotationActiveChange?.(active);
  }

  function restoreListFocus() {
    if (anchor?.isConnected) {
      anchor.focus({ preventScroll: true });
    }
  }

  function restoreCanvasFocus() {
    const pin = triggerPin.current;
    triggerPin.current = undefined;

    function restore() {
      const target = pin?.isConnected && !pin.hidden ? pin : stage.current;
      target?.focus({ preventScroll: true });
    }

    if (pin?.hidden) {
      queueMicrotask(() => {
        if (!triggerPin.current) {
          restore();
        }
      });
    } else {
      restore();
    }
  }

  function handleClosePanel() {
    if (selection?.placement === 'list') {
      handleCloseThread();
    }

    onPanelOpenChange(false);
  }

  function handleStartPicking() {
    if (canWrite && !blocked) {
      enterPicking(composing);
    }
  }

  function enterPicking(showDraft: boolean) {
    contentLocation.cancel();
    setSelection(undefined);
    setDraftOpen(showDraft);
    changeAnnotation(true);
    onPanelOpenChange(false);
  }

  function stopPicking() {
    if (annotating && !blocked) {
      contentLocation.cancel();
      setDraftOpen(composing);
      if (!composing) {
        setCreateDraft(undefined);
      }
      setDraftTargetConflict(false);
      changeAnnotation(false);
      setSelection(undefined);
    }
  }

  function handleCloseThread() {
    if (!blocked) {
      contentLocation.cancel();
      setSelection(undefined);
    }
  }

  function handleHideDraft() {
    if (!blocked) {
      setDraftOpen(false);
    }
  }

  function handleEscape() {
    if (selectedPin) {
      handleCloseThread();

      return true;
    }

    stopPicking();

    return annotating;
  }

  useFeedbackShortcut({
    stage,
    anchor,
    enabled: !viewing,
    singleKeys: singleKeys && canWrite,
    cancelOutsideCanvas: annotating,
    onBegin: handleStartPicking,
    onCancel: handleEscape,
  });

  function startDraft(target: FeedbackTarget, excerpt?: string) {
    if (!canWrite || blocked) {
      return;
    }

    const retryTarget =
      command.progress?.kind === 'error' && command.progress.reason === 'targetChanged';
    const reselected =
      retryTarget && createDraft && sameDraftTarget(createDraft.target, target, viewport);
    setDraftTargetConflict(composing && !reselected);
    if (!composing || reselected) {
      command.clearError();
      setCreateDraft({
        locationId: 'feedback-draft:' + ++draftSequence.current,
        target,
        text: reselected ? createDraft.text : '',
        attach: reselected ? createDraft.attach : undefined,
        label: describeFeedbackTarget(
          target,
          'objectId' in target ? objectsById.get(target.objectId) : undefined,
        ),
        excerpt: feedbackDraftExcerpt(excerpt),
        frozenPoint: locateDraft(target, objectsById),
      });
    }

    enterPicking(true);
  }

  useHostRequest(annotationRequest, canWrite, ({ objectId, u, v }) => {
    const target = selectionTarget(
      objectId,
      objectsById,
      viewport,
      stage.current?.getBoundingClientRect(),
    );

    if (target?.kind === 'object') {
      startDraft({ ...target, u: u ?? target.u, v: v ?? target.v });
    }
  });

  useHostRequest(
    contentAnnotationRequest,
    canWrite,
    ({ target, excerpt }) => startDraft(target, excerpt),
    'microtask',
  );
  useHostRequest(
    pointAnnotationRequest,
    Boolean(hostPicking) && annotating && canWrite,
    ({ point }) => handlePickLocation(point),
  );
  useHostRequest(selectionAnnotationRequest, canWrite && !viewing, ({ target }) =>
    startDraft(target),
  );

  const reportUnresolved = useEffectEvent((unresolved: boolean) =>
    onUnresolvedChange?.(unresolved),
  );
  const hasUnresolved = queries.hasUnresolved;
  useEffect(() => {
    if (hasUnresolved !== undefined) {
      reportUnresolved(hasUnresolved);
    }
  }, [hasUnresolved]);

  function handlePickLocation(point: FeedbackPoint) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      return;
    }

    if (focusedObjectId) {
      const focused = objectsById.get(focusedObjectId);
      startDraft(targetAt(point, focused ? [focused] : []));
      return;
    }

    startDraft(targetAt(point, objects));
  }

  function handleOpenThread(thread: FeedbackThread, trigger?: HTMLButtonElement) {
    if (blocked) {
      return;
    }

    setDraftOpen(false);
    triggerPin.current = trigger;
    changeAnnotation(true);
    if (trigger) {
      contentLocation.cancel();
      setSelection({ id: thread.id, placement: 'pin', anchor: thread.anchor });
      onPanelOpenChange(false);
    } else {
      setSelection({ id: thread.id, placement: 'list', anchor: thread.anchor });
      contentLocation.focusThread(thread);
    }
  }

  function handleCancelDraft() {
    if (!blocked) {
      setCreateDraft(undefined);
      setDraftOpen(false);
      setDraftTargetConflict(false);
      command.clearError();
    }
  }

  function handleDraftOutside() {
    if (!composing) {
      handleHideDraft();
    }
  }

  const picking = annotating && canWrite && !blocked;
  const movedDraftTarget = readMovedDraftTarget(
    createDraft,
    objectsById,
    command.progress,
    canWrite,
  );
  function confirmMovedDraft() {
    if (movedDraftTarget) {
      startDraft(movedDraftTarget);
    }
  }

  return {
    stage,
    objectsById,
    queries,
    command,
    attachment,
    selectedPin,
    expandedId,
    activeThreadId,
    draftShown,
    draftPoint: contentLocation.draftPoint,
    awaitingPostedPoint: contentLocation.awaitingPostedPoint,
    draftTargetConflict,
    draftRequiresReselect: targetChanged(command.progress),
    canConfirmMovedDraft: Boolean(movedDraftTarget),
    confirmMovedDraft,
    createDraft,
    threadDraft,
    draftThreadIds,
    threadPoint: contentLocation.threadPoint,
    blocked,
    picking,
    canWrite,
    restoreListFocus,
    restoreCanvasFocus,
    handleClosePanel,
    handleCloseThread,
    handleHideDraft,
    handleCancelDraft,
    handleDraftOutside,
    handleSetThreadDraft,
    handleOpenThread,
    handleLocateCurrentThread: contentLocation.focusSelected,
    handlePickLocation,
    stopPicking,
    setCreateDraft,
  };
}
