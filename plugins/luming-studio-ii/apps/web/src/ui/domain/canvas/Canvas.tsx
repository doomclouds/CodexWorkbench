import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FocusEvent } from 'react';
import { builtInFrame, createCanvasObjectRegistry } from './adapters/index.js';
import { useActiveObjectZoom } from './canvas-camera.js';
import { useCanvasDrafts } from './canvas-drafts.js';
import { canvasNativeId } from './canvas-events.js';
import { useCanvasFrame, useCanvasSize } from './canvas-frame.js';
import { useCanvasGesturePreview } from './canvas-gesture-preview.js';
import { useCanvasInput } from './canvas-input.js';
import { selectionControls, useCanvasModel, useConcealedLabels } from './canvas-model.js';
import { useCanvasRenderActions } from './canvas-render-actions.js';
import { canvasCaptionLayout } from './canvas-section-captions.js';
import type {
  CanvasFitScope,
  CanvasObjectActivation,
  CanvasObjectRegistry,
  CanvasProps,
  CanvasViewportRequest,
} from './contracts.js';
import { CanvasOverlays } from './overlays/index.js';
import {
  CanvasDraftPublisher,
  CanvasSaveNoticePublisher,
} from './rendering/CanvasRegisteredBody.js';
import { CanvasObjects } from './rendering/index.js';
import { createCanvasObjectStore, useObjectLayer } from './rendering/object-store.js';
import { canPlanRasterBatches } from './rendering/raster-batches.js';
import { isObjectLocked, projectObject, sceneObjectBounds } from './scene/index.js';
import type { SceneIndex } from './scene/index.js';
import { expandSelectionIds, hitTestScene, sameIds } from './selection/index.js';
import {
  boardToScreen,
  fitViewport,
  getViewportBounds,
  MAX_ZOOM,
  mergeRects,
  normalizeViewport,
  rectsOverlapArea,
  zoomViewport,
} from './viewport/index.js';
import './Canvas.css';

const fitPadding = 72;
const presentationPadding = 48;

function GestureNotice({ notice }: { notice?: string }) {
  return (
    notice && (
      <div className="studio-canvas__gesture-notice" role="status">
        {notice}
      </div>
    )
  );
}

function PointerOverlay({
  render,
  index,
  changes,
}: {
  readonly render: CanvasProps['renderPointerOverlay'];
  readonly index: SceneIndex;
  readonly changes: ReturnType<typeof useCanvasModel>['peerChanges'];
}) {
  return render?.((point, zoom) => {
    const id = hitTestScene(index, point, zoom, changes);
    return id === undefined ? undefined : index.get(id);
  });
}

function selectionPointInViewport(
  point: ReturnType<typeof useCanvasInput>['selectionPoint'],
  viewport: Parameters<typeof boardToScreen>[1],
) {
  return point && boardToScreen(point, viewport);
}

function selectionState(
  props: CanvasProps,
  input: ReturnType<typeof useCanvasInput>,
  index: SceneIndex,
  registry: CanvasObjectRegistry,
) {
  const selecting = input.toolKind === 'select';
  const active = selecting && !input.pointerActive;
  const showActions = active && !input.temporaryPan && !props.presentation;
  const allowFormat = props.canEdit && showActions && !props.annotationActive;
  const id = active && props.selection.length === 1 ? props.selection[0] : undefined;
  const kind = id ? index.get(id)?.kind : undefined;
  const extension = kind && registry.get(kind);
  const hasZoomFrame = kind && builtInFrame(kind)?.usesZoom;

  return {
    selecting,
    actions: showActions ? props.selectionActions : undefined,
    formatRequest: allowFormat ? props.formatObjectRequest : undefined,
    activeSelectedZoomId: extension?.View || hasZoomFrame ? id : undefined,
  };
}

function awaitsOpeningFit(
  props: Pick<CanvasProps, 'fitOnMount' | 'initialViewport' | 'viewportRequest'>,
  unchanged: boolean,
) {
  return Boolean(props.fitOnMount && !props.initialViewport && !props.viewportRequest && unchanged);
}

function canKeepStaticWindow(props: CanvasProps) {
  const canPreview = props.immediateStaticZoom && props.onViewportPreview;
  const geometryMoving = props.pendingEdits?.length || props.remoteGesturePreviews?.length;

  return Boolean(canPreview && !geometryMoving && props.tool === 'select');
}

function CanvasSession(props: CanvasProps) {
  const {
    label,
    canEdit,
    initialViewport,
    fitOnMount,
    onViewportSizeChange,
    onVisibleObjectsChange,
    presentation,
    ref,
  } = props;
  const root = useRef<HTMLDivElement>(null);
  const size = useCanvasSize(root);
  const [retainedId, setRetainedId] = useState<string>();
  const [retainedIds, setRetainedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [editRequest, setEditRequest] = useState<{ id: string; sequence: number }>();
  const nextEditSequence = useRef(0);
  const handleRetention = useCallback((id: string, retain: boolean) => {
    if (!retain) {
      setEditRequest((current) => (current?.id === id ? undefined : current));
    }

    setRetainedIds((held) => {
      if (held.has(id) === retain) {
        return held;
      }

      const next = new Set(held);
      if (retain) {
        next.add(id);
      } else {
        next.delete(id);
      }

      return next;
    });
  }, []);
  const registry = useMemo(
    () => createCanvasObjectRegistry(props.objectExtensions),
    [props.objectExtensions],
  );
  const keepStaticWindow = canKeepStaticWindow(props);
  const controller = useCanvasFrame(root, props, size, keepStaticWindow);
  const { grid, world, present, retainedViewportRef } = controller;
  const focusedId = presentation?.focusObjectId;
  const { frame, viewportRequestId, read, update } = controller;
  const [openingFrame] = useState(() => frame);
  const request = props.viewportRequest;
  const restoringViewport =
    request && 'viewport' in request && request.requestId !== viewportRequestId;
  const modelFrame = restoringViewport ? { viewport: normalizeViewport(request.viewport) } : frame;
  const openingFitPending = awaitsOpeningFit(props, frame === openingFrame);
  const detailZoom = restoringViewport ? modelFrame.viewport.zoom : controller.detailZoom;
  useLayoutEffect(() => present(read().viewport), [focusedId, present, read]);
  useCanvasGesturePreview(frame, props.onGesturePreviewChange, props.onWorldPointerChange, canEdit);
  const {
    index,
    pending,
    peerChanges,
    selected,
    painted,
    bodyZooms,
    visibleIds,
    translate,
    projectedMove,
    presentationIds,
  } = useCanvasModel(
    props,
    modelFrame,
    size,
    focusedId ?? retainedId,
    retainedIds,
    registry,
    detailZoom,
  );
  const visibleInMode = useMemo(
    () => (focusedId ? [focusedId] : visibleIds),
    [focusedId, visibleIds],
  );
  useLayoutEffect(() => {
    const report = props.onVisibleViewportChange;
    if (!keepStaticWindow || !report) {
      retainedViewportRef.current = undefined;
      return;
    }

    const candidates = visibleInMode.flatMap((id) => {
      const entry = index.getEntry(id);

      return entry ? [{ id, bounds: entry.bounds }] : [];
    });
    retainedViewportRef.current = (viewport) => {
      const region = getViewportBounds(viewport, size);
      const ids = candidates
        .filter(({ bounds }) => rectsOverlapArea(bounds, region))
        .map(({ id }) => id);
      report(ids, viewport, size, false);
    };
  }, [
    index,
    keepStaticWindow,
    props.onVisibleViewportChange,
    retainedViewportRef,
    size,
    visibleInMode,
  ]);

  function fittedViewport(ids: readonly string[], maxZoom?: number, viewportSize = size) {
    if (viewportSize.width <= 0 || viewportSize.height <= 0) {
      return;
    }

    const bounds = [];
    for (const id of ids) {
      const item = projectObject(index, peerChanges, id);
      if (item) {
        bounds.push(sceneObjectBounds(index, item));
      }
    }

    const target = mergeRects(bounds);
    if (!target) {
      return undefined;
    }

    return fitViewport(
      target,
      viewportSize,
      presentation ? presentationPadding : fitPadding,
      maxZoom,
    );
  }

  function resolveSceneFit(scope: CanvasFitScope) {
    if (presentation) {
      const ids = presentationIds ?? index.objectIds;

      return fittedViewport([...ids], MAX_ZOOM, root.current?.getBoundingClientRect());
    }

    const selectedIds =
      scope === 'board' ? [] : expandSelectionIds(index, props.selection, pending);
    const ids = selectedIds.length > 0 ? selectedIds : index.objectIds;

    return fittedViewport(ids, scope === 'selection' ? MAX_ZOOM : undefined);
  }

  const input = useCanvasInput({
    root,
    size,
    index,
    pending,
    peerChanges,
    registry,
    frame: controller,
    fitScene: resolveSceneFit,
    props: { ...props, onObjectActivate: activateObject },
  });
  const actions = useCanvasRenderActions(props);
  const localDraft = input.draftForFrame(frame);
  const drafts = useCanvasDrafts(props.pendingEdits, localDraft, { index, pending }, peerChanges);
  const selection = selectionState(props, input, index, registry);
  const { activeSelectedZoomId } = selection;
  const controls = selectionControls(
    selection.selecting && !input.temporaryPan ? selected : [],
    index,
    pending,
    registry,
    canEdit,
    props.pendingResizeObjectId,
  );
  const previousVisible = useRef<readonly string[] | undefined>(undefined);
  const openingFitApplied = useRef(false);
  const observeVisible = useEffectEvent((ids: readonly string[]) => onVisibleObjectsChange?.(ids));
  const observeVisibleViewport = useEffectEvent<
    NonNullable<CanvasProps['onVisibleViewportChange']>
  >((...args) => props.onVisibleViewportChange?.(...args));
  const observeViewportSize = useEffectEvent((value: typeof size) => onViewportSizeChange?.(value));

  function requestedViewport(request: CanvasViewportRequest) {
    if ('viewport' in request) {
      return normalizeViewport(request.viewport);
    }
    if ('fit' in request) {
      return resolveSceneFit(request.fit);
    }

    const current = controller.read().viewport;

    return zoomViewport(
      current,
      { x: size.width / 2, y: size.height / 2 },
      request.zoom / current.zoom,
    );
  }

  const applyViewportRequest = useEffectEvent((request: CanvasViewportRequest | undefined) => {
    if (!request || viewportRequestId === request.requestId) {
      return;
    }

    const viewport = requestedViewport(request);
    if (!viewport) {
      return;
    }

    input.cancel('frame');
    controller.applyViewportRequest(request.requestId, viewport);
  });

  useLayoutEffect(() => {
    applyViewportRequest(props.viewportRequest);
  }, [props.viewportRequest, props.scene.objects, size]);

  useEffect(() => {
    if (sameIds(previousVisible.current, visibleInMode)) {
      return;
    }

    previousVisible.current = visibleInMode;
    observeVisible(visibleInMode);
  }, [visibleInMode]);

  const viewportObserved = Boolean(props.onVisibleViewportChange);
  useEffect(() => {
    if (viewportObserved) {
      observeVisibleViewport(visibleInMode, modelFrame.viewport, size, openingFitPending);
    }
  }, [viewportObserved, visibleInMode, modelFrame.viewport, size, openingFitPending]);

  useEffect(() => {
    observeViewportSize(size);
  }, [size]);

  function focus() {
    root.current?.focus({ preventScroll: true });
  }

  function activateObject(activation: CanvasObjectActivation) {
    requestObjectEdit(activation.id);
    props.onObjectActivate?.(activation);
  }

  function requestObjectEdit(id: string) {
    const object = index.get(id);

    const editable =
      canEdit || (props.canEditExpandedObject && presentation?.expandedObjectId === id);

    if (!editable || !object || props.canWriteObject?.(object.kind) === false) {
      return;
    }

    nextEditSequence.current += 1;

    setEditRequest({ id, sequence: nextEditSequence.current });
  }

  const applyObjectEdit = useEffectEvent((request: CanvasProps['editObjectRequest']) => {
    if (request) {
      requestObjectEdit(request.id);
    }
  });
  useLayoutEffect(() => {
    applyObjectEdit(props.editObjectRequest);
  }, [props.editObjectRequest]);

  function fitObjects(ids: readonly string[], timing: 'now' | 'frame') {
    const viewport = fittedViewport(ids);
    if (!viewport) {
      return false;
    }

    input.cancel(timing);
    update({ viewport }, timing);

    return true;
  }

  function fitToObjects(ids: readonly string[]) {
    fitObjects(ids, 'now');
  }

  useImperativeHandle(ref, () => ({ focus, fitToObjects }));

  const fitOpeningScene = useEffectEvent(() => {
    if (!fitOnMount || openingFitApplied.current) {
      return;
    }

    if (initialViewport || props.viewportRequest) {
      openingFitApplied.current = true;
      return;
    }

    openingFitApplied.current = fitObjects(index.objectIds, 'frame');
  });
  useLayoutEffect(() => {
    fitOpeningScene();
  }, [fitOnMount, initialViewport, props.scene.objects, props.viewportRequest, size]);

  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    setRetainedId(canvasNativeId(event.target, event.currentTarget));
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const nextNative = canvasNativeId(event.relatedTarget, event.currentTarget);
    setRetainedId(nextNative);
    if (nextNative) {
      input.clearSpace();
    }
    if (!event.currentTarget.contains(event.relatedTarget)) {
      input.clearSpace();
      input.cancel();
    }
  }

  const isLocked = useCallback((id: string) => isObjectLocked(index, id), [index]);
  const overviewTitles = useMemo(
    () => canvasCaptionLayout(index, painted, detailZoom),
    [index, painted, detailZoom],
  );
  const retainedZoomIds = useMemo(() => {
    const ids = new Set(retainedIds);
    for (const id of [retainedId, focusedId, presentation?.expandedObjectId]) {
      if (id) {
        ids.add(id);
      }
    }

    return ids;
  }, [retainedIds, retainedId, focusedId, presentation?.expandedObjectId]);
  const activeZoomIds = useMemo(
    () =>
      activeSelectedZoomId ? new Set(retainedZoomIds).add(activeSelectedZoomId) : retainedZoomIds,
    [activeSelectedZoomId, retainedZoomIds],
  );
  const activeZoom = useActiveObjectZoom(
    props.scene.objects,
    activeZoomIds,
    modelFrame.viewport.zoom,
    props.contentTracking,
  );
  const nativeGeometryScene = useMemo(
    () =>
      props.scene.objects.every(
        ({ kind }) => kind === 'shape' || kind === 'connector' || kind === 'section',
      ),
    [props.scene.objects],
  );
  const hasParents = useMemo(
    () => props.scene.objects.some((object) => object.parentId !== undefined),
    [props.scene.objects],
  );
  function layerInputs() {
    const rasterEnabled =
      nativeGeometryScene &&
      !presentation &&
      !props.annotationActive &&
      canPlanRasterBatches(painted.length, detailZoom);

    return {
      isLocked: hasParents ? isLocked : undefined,
      sectionCaptions: overviewTitles.sections.size ? overviewTitles.sections : undefined,
      rasterEnabled,
      paintedPayloads: rasterEnabled ? props.payloadById : undefined,
      projectedMove: rasterEnabled ? projectedMove : undefined,
    };
  }

  const inputs = layerInputs();
  const concealedLabels = useConcealedLabels(
    painted,
    registry,
    props,
    detailZoom,
    inputs.rasterEnabled,
  );
  const { layer, updates } = useObjectLayer(painted, inputs.rasterEnabled);
  const [objectStore] = useState(() =>
    createCanvasObjectStore({
      updates,
      previews: projectedMove,
      payloads: props.payloadById,
      zooms: activeZoom,
    }),
  );
  useLayoutEffect(() => {
    objectStore.update({
      updates,
      previews: projectedMove,
      payloads: props.payloadById,
      zooms: activeZoom,
    });
  }, [objectStore, updates, projectedMove, props.payloadById, activeZoom]);

  return (
    <div
      ref={root}
      role="region"
      aria-label={label}
      tabIndex={0}
      className="studio-canvas"
      data-canvas-root={props.viewId}
      data-tool={input.toolKind}
      data-canvas-annotating={props.annotationActive}
      data-canvas-presentation={presentation ? '' : undefined}
      {...input.events}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      <div
        ref={grid}
        className="studio-canvas__background"
        style={{
          backgroundImage: props.showGrid === false || focusedId ? 'none' : undefined,
        }}
        aria-hidden="true"
      />
      <div className="studio-canvas__composite-scope" style={{ translate }}>
        <div
          ref={world}
          className="studio-canvas__world"
          data-canvas-focus={focusedId}
          inert={input.toolKind !== 'select'}
        >
          <CanvasObjects
            objects={layer}
            bodyZooms={bodyZooms}
            concealedLabels={concealedLabels}
            store={objectStore}
            contentById={props.contentById}
            drafts={drafts}
            zoom={detailZoom}
            activeZoomIds={retainedZoomIds}
            registry={registry}
            {...inputs}
            selection={props.selection}
            viewing={Boolean(presentation)}
            presentationIds={presentationIds}
            backgroundZoom={presentation?.returnViewport?.zoom}
            focusObjectId={focusedId}
            expandedObjectId={presentation?.expandedObjectId}
            canEdit={canEdit}
            canEditExpandedObject={props.canEditExpandedObject}
            editRequest={editRequest}
            formatObjectRequest={selection.formatRequest}
            downloadFile={props.downloadFile}
            {...actions}
            nativeSourceLabel={props.nativeSourceLabel}
            nativeSourceRequest={props.nativeSourceRequest}
            annotationActive={props.annotationActive}
            hasContentEditPermission={props.hasContentEditPermission}
            contentTracking={props.contentTracking}
            onObjectRetentionChange={handleRetention}
          />
        </div>
      </div>
      <CanvasOverlays
        viewport={frame.viewport}
        viewportSize={size}
        protectedPoint={selectionPointInViewport(input.selectionPoint, frame.viewport)}
        selectionActions={selection.actions}
        selected={selection.selecting ? selected : []}
        marquee={frame.marquee}
        guides={canEdit ? frame.guides : undefined}
        ports={canEdit ? frame.ports : undefined}
        activePort={canEdit ? frame.activePort : undefined}
        {...controls}
        onHandlePointerDown={input.handleHandlePointerDown}
        onPortPointerDown={input.handlePortPointerDown}
        onConnectorPointerDown={input.handleConnectorPointerDown}
      />
      <GestureNotice notice={input.notice} />
      <PointerOverlay render={props.renderPointerOverlay} index={index} changes={peerChanges} />
    </div>
  );
}

export function Canvas(props: CanvasProps) {
  return (
    <CanvasDraftPublisher.Provider value={props.onObjectDraftChange}>
      <CanvasSaveNoticePublisher.Provider value={props.onObjectSaveIssue}>
        <CanvasSession key={JSON.stringify([props.viewId, props.scene.boardId])} {...props} />
      </CanvasSaveNoticePublisher.Provider>
    </CanvasDraftPublisher.Provider>
  );
}
