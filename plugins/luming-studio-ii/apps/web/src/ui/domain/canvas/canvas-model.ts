import { useCallback, useMemo, useState } from 'react';
import { canConnectTo } from './canvas-creation.js';
import type { CanvasFrame } from './canvas-frame.js';
import { applyGesturePreviews } from './canvas-gesture-preview.js';
import type {
  CanvasObjectChange,
  CanvasObjectKind,
  CanvasObjectRegistry,
  CanvasProps,
  CanvasViewport,
} from './contracts.js';
import { getTransformBox } from './gestures/index.js';
import {
  buildPendingEdits,
  createSceneIndex,
  editableTarget,
  projectObject,
  queryScene,
  sceneObjectBounds,
} from './scene/index.js';
import type { ProjectedCanvasObject, SceneIndex } from './scene/index.js';
import { projectMoveWithinWindow } from './scene/move-preview.js';
import { expandSelectionIds } from './selection/index.js';
import {
  getViewportBounds,
  rectContainsRect,
  rectsIntersect,
  rectsOverlapArea,
} from './viewport/index.js';
import type { CanvasViewportSize } from './viewport/index.js';

const viewOverscan = 128;
const windowBucket = 64;
const zoomOverscan = 80;
const zoomBucket = 32;
const visitedOffscreenBodyLimit = 256;
const noObjectChanges: ReadonlyMap<string, CanvasObjectChange> = new Map();
const visitedBodyKinds = new Set<CanvasObjectKind>(['document', 'todo', 'table', 'video']);

export function isCurrentEdit(
  index: SceneIndex,
  pending: ReadonlyMap<string, CanvasObjectChange>,
  changes: readonly CanvasObjectChange[],
) {
  return changes.every((change) => editableTarget(index, pending, change.id, change));
}

export function selectionControls(
  selected: readonly ProjectedCanvasObject[],
  index: SceneIndex,
  pending: ReadonlyMap<string, CanvasObjectChange>,
  registry: CanvasObjectRegistry,
  enabled: boolean,
  pendingResizeObjectId?: string,
) {
  if (selected.length === 0) {
    return {};
  }

  const object = selected.length === 1 ? selected[0] : undefined;
  const allEditable =
    enabled && selected.every(({ object }) => editableTarget(index, pending, object.id));
  const single = allEditable ? object : undefined;
  const resizable =
    allEditable ||
    Boolean(
      object &&
      object.object.id === pendingResizeObjectId &&
      editableTarget(index, pending, object.object.id),
    );
  const allowResize =
    resizable && selected.every(({ object }) => registry.get(object.kind)?.capabilities.resize);
  const allowRotate =
    allEditable && selected.every(({ object }) => registry.get(object.kind)?.capabilities.rotate);
  const geometries = selected.map(({ geometry }) => geometry);
  const showSelectionBox = object?.object.kind !== 'connector' || !allEditable;

  return {
    transformBox: showSelectionBox ? getTransformBox(geometries) : undefined,
    lockedSelection: !resizable,
    allowResize,
    allowRotate,
    cornerResizeOnly:
      selected.length > 1 && geometries.some(({ rotation }) => rotation % 360 !== 0),
    selectedConnector: single?.object.kind === 'connector' ? single : undefined,
    portSource: single && canConnectTo(single.object, registry) ? single : undefined,
  };
}

function projectedChanges(
  index: SceneIndex,
  pending: ReadonlyMap<string, CanvasObjectChange>,
  preview: CanvasFrame['preview'],
) {
  if (!preview || !isCurrentEdit(index, pending, preview.changes)) {
    return pending;
  }

  const changes = new Map(pending);
  for (const change of preview.changes) {
    changes.set(change.id, change);
  }

  return changes;
}

export function useConcealedLabels(
  painted: readonly ProjectedCanvasObject[],
  registry: CanvasObjectRegistry,
  { payloadById, presentation }: Pick<CanvasProps, 'payloadById' | 'presentation'>,
  detailZoom: number,
  rasterEnabled: boolean,
) {
  const labelIds = useMemo(() => {
    if (presentation || rasterEnabled || painted.length < 256) {
      return undefined;
    }

    const shape = registry.get('shape');
    const visible = shape?.isPassiveContentVisible;
    if (!visible || shape.capabilities.content !== 'passive') {
      return undefined;
    }

    const ids = new Set<string>();
    for (const { object, geometry } of painted) {
      if (object.kind !== 'shape') {
        continue;
      }

      const payload = payloadById?.get(object.id);
      if (!visible({ object, geometry, payload, zoom: detailZoom })) {
        ids.add(object.id);
      }
    }

    return ids.size ? ids : undefined;
  }, [detailZoom, painted, payloadById, presentation, rasterEnabled, registry]);
  const [previousLabels, setPreviousLabels] = useState(labelIds);
  const sameLabels = useMemo(
    () =>
      previousLabels === labelIds ||
      (labelIds &&
        previousLabels &&
        labelIds.size === previousLabels.size &&
        [...labelIds].every((id) => previousLabels.has(id))),
    [labelIds, previousLabels],
  );
  const concealedLabels = sameLabels ? previousLabels : labelIds;
  if (concealedLabels !== previousLabels) {
    setPreviousLabels(concealedLabels);
  }

  return concealedLabels;
}

function useVisitedBodies(
  windowed: readonly ProjectedCanvasObject[],
  index: SceneIndex,
  registry: CanvasObjectRegistry,
  payloadById: CanvasProps['payloadById'],
  detailZoom: number,
) {
  const [seen, setSeen] = useState<ReadonlyMap<string, number>>(() => new Map());
  const cached = useCallback(
    (id: string) => {
      const kind = index.get(id)?.kind;
      return Boolean(
        kind && payloadById?.get(id) && visitedBodyKinds.has(kind) && registry.get(kind)?.View,
      );
    },
    [index, registry, payloadById],
  );
  const retained = useMemo(() => [...seen].filter(([id]) => cached(id)), [seen, cached]);
  const entering = useMemo(
    () =>
      windowed.filter(({ object, geometry }) => {
        if (!visitedBodyKinds.has(object.kind) || !cached(object.id)) {
          return false;
        }

        const previous = seen.get(object.id);
        if (previous === detailZoom) {
          return false;
        }

        const hasOutline = object.kind === 'document' || object.kind === 'todo';
        const visible = registry.get(object.kind)?.isPassiveContentVisible;
        if (previous === undefined || !visible || !hasOutline) {
          return true;
        }

        const view = { object, geometry, payload: payloadById?.get(object.id) };
        return visible({ ...view, zoom: previous }) || visible({ ...view, zoom: detailZoom });
      }),
    [windowed, seen, cached, detailZoom, registry, payloadById],
  );

  if (retained.length !== seen.size || entering.length) {
    const next = new Map(retained);
    for (const { object } of entering) {
      next.set(object.id, detailZoom);
    }
    setSeen(next);

    return next;
  }

  return seen;
}

function useWindowBounds(viewport: CanvasViewport, size: CanvasViewportSize, zooming: boolean) {
  const overscan = zooming ? zoomOverscan : viewOverscan;
  const bucket = zooming ? zoomBucket : windowBucket;
  const bounds = getViewportBounds(viewport, size, overscan);
  const step = bucket / 2 ** Math.floor(Math.log2(viewport.zoom));
  const x = Math.floor(bounds.x / step) * step;
  const y = Math.floor(bounds.y / step) * step;
  const right = Math.ceil((bounds.x + bounds.width) / step) * step;
  const bottom = Math.ceil((bounds.y + bounds.height) / step) * step;

  const candidate = useMemo(
    () => ({ x, y, width: right - x, height: bottom - y }),
    [x, y, right, bottom],
  );
  const [mounted, setMounted] = useState(candidate);
  const bounded = mounted.width <= candidate.width * 2 && mounted.height <= candidate.height * 2;
  const buffer = zooming ? zoomOverscan - zoomBucket : windowBucket / 2;
  if (bounded && rectContainsRect(mounted, getViewportBounds(viewport, size, buffer))) {
    return mounted;
  }

  if (mounted !== candidate) {
    setMounted(candidate);
  }

  return candidate;
}

function useStableWindow(candidate: readonly ProjectedCanvasObject[]) {
  const [current, setCurrent] = useState({ candidate, objects: candidate });
  if (current.candidate === candidate) {
    return current.objects;
  }

  const same =
    current.objects.length === candidate.length &&
    current.objects.every((object, index) => object === candidate[index]);
  const objects = same ? current.objects : candidate;

  setCurrent({ candidate, objects });

  return objects;
}

function presentedIds(
  presentation: CanvasProps['presentation'],
  index: SceneIndex,
  pending: ReadonlyMap<string, CanvasObjectChange>,
) {
  if (presentation?.focusObjectId) {
    return new Set([presentation.focusObjectId]);
  }
  if (presentation?.objectIds.length) {
    return new Set(expandSelectionIds(index, presentation.objectIds, pending));
  }
}

function inLayerOrder(index: SceneIndex, entries: ProjectedCanvasObject[]) {
  const layerOf = ({ object }: ProjectedCanvasObject) => index.getEntry(object.id)?.layer ?? 0;

  return entries.sort((first, second) => layerOf(first) - layerOf(second));
}

function mergeWindows(
  index: SceneIndex,
  background: readonly ProjectedCanvasObject[],
  foreground: readonly ProjectedCanvasObject[] | undefined,
) {
  if (!foreground) {
    return background;
  }

  const objects = new Map(background.map((entry) => [entry.object.id, entry]));
  for (const entry of foreground) {
    objects.set(entry.object.id, entry);
  }
  return inLayerOrder(index, [...objects.values()]);
}

function projectObjects(
  index: SceneIndex,
  changes: ReadonlyMap<string, CanvasObjectChange>,
  ids: readonly string[],
  projectedMove?: ReadonlyMap<string, ProjectedCanvasObject>,
) {
  const objects: ProjectedCanvasObject[] = [];
  for (const id of ids) {
    const projected = projectedMove?.get(id) ?? projectObject(index, changes, id);
    if (projected) {
      objects.push(projected);
    }
  }

  return objects;
}

function wholeLayerTranslation(
  preview: CanvasFrame['preview'],
  objects: readonly ProjectedCanvasObject[],
  moved: ReadonlyMap<string, ProjectedCanvasObject> | undefined,
  zoom: number,
) {
  if (preview?.kind !== 'move' || objects.length < 2 || moved?.size !== objects.length) {
    return;
  }

  const allMoving = objects.every(({ object }) => {
    const simple = object.kind === 'shape' || object.kind === 'section';

    return simple && moved.has(object.id);
  });

  if (allMoving) {
    return `${preview.delta.x * zoom}px ${preview.delta.y * zoom}px`;
  }
}

export function useCanvasModel(
  {
    scene,
    pendingEdits,
    selection,
    canEdit,
    payloadById,
    remoteGesturePreviews,
    presentation,
  }: CanvasProps,
  frame: CanvasFrame,
  size: CanvasViewportSize,
  retainedId: string | undefined,
  retainedIds: ReadonlySet<string>,
  registry: CanvasObjectRegistry,
  detailZoom: number,
) {
  const index = useMemo(() => createSceneIndex(scene.objects, registry), [scene.objects, registry]);
  const pending = useMemo(
    () => buildPendingEdits(index, pendingEdits ?? []),
    [index, pendingEdits],
  );
  const preview = canEdit ? (frame.preview ?? frame.localMove) : undefined;
  const changes = useMemo(
    () => projectedChanges(index, pending, preview),
    [index, pending, preview],
  );
  const viewport = frame.viewport;
  const bounds = useWindowBounds(
    presentation?.returnViewport ?? viewport,
    size,
    Boolean(frame.continuousZoom && !presentation && scene.objects.length >= 256),
  );
  const visibleBounds = useMemo(() => getViewportBounds(viewport, size), [viewport, size]);
  const moveFrame = !preview || preview.kind === 'move';
  const pendingMovesOnly = !pendingEdits?.some(({ kind }) => kind !== 'move');
  const canProjectMove = moveFrame && pendingMovesOnly && !remoteGesturePreviews?.length;
  const projectedMove = useMemo(() => {
    if (!canProjectMove || changes.size === 0) {
      return undefined;
    }

    return projectMoveWithinWindow(index, noObjectChanges, changes, changes.values(), {
      window: bounds,
      visible: visibleBounds,
    });
  }, [canProjectMove, changes, index, bounds, visibleBounds]);
  const windowChanges = projectedMove || changes.size === 0 ? noObjectChanges : changes;
  const windowed = useMemo(
    () => queryScene(index, bounds, windowChanges),
    [index, bounds, windowChanges],
  );
  const displayChanges = useMemo(
    () => applyGesturePreviews(index, windowChanges, remoteGesturePreviews),
    [index, windowChanges, remoteGesturePreviews],
  );
  const displayCandidates = useMemo(
    () => (displayChanges === windowChanges ? windowed : queryScene(index, bounds, displayChanges)),
    [index, bounds, windowChanges, displayChanges, windowed],
  );
  const presentationIds = useMemo(
    () => presentedIds(presentation, index, pending),
    [presentation, index, pending],
  );
  const foreground = useMemo(() => {
    if (!presentation) {
      return undefined;
    }

    return queryScene(
      index,
      getViewportBounds(viewport, size, viewOverscan),
      displayChanges,
    ).filter(({ object }) => presentationIds?.has(object.id) !== false);
  }, [presentation, presentationIds, index, viewport, size, displayChanges]);
  const mounted = useMemo(
    () => mergeWindows(index, displayCandidates, foreground),
    [index, displayCandidates, foreground],
  );
  const displayWindow = useStableWindow(mounted);
  const visitedBodies = useVisitedBodies(
    displayCandidates,
    index,
    registry,
    payloadById,
    detailZoom,
  );
  const visibleIds = useMemo(() => {
    if (!foreground && windowChanges.size === 0 && index.fullyWithin(visibleBounds)) {
      return index.objectIds;
    }

    const ids: string[] = [];
    for (const entry of foreground ?? windowed) {
      const overlaps = entry.object.kind === 'svg' ? rectsOverlapArea : rectsIntersect;
      if (overlaps(sceneObjectBounds(index, entry), visibleBounds)) {
        ids.push(entry.object.id);
      }
    }

    return ids;
  }, [index, visibleBounds, windowChanges, windowed, foreground]);
  const selected = useMemo(
    () => projectObjects(index, changes, selection, projectedMove),
    [selection, index, changes, projectedMove],
  );
  const painted = useMemo(() => {
    if (!retainedId && retainedIds.size === 0 && visitedBodies.size === 0) {
      return displayWindow;
    }

    const ids = new Set(retainedIds);
    if (retainedId) {
      ids.add(retainedId);
    }

    const windowIds = new Set(displayWindow.map(({ object }) => object.id));
    for (const id of windowIds) {
      ids.delete(id);
    }

    const offscreenVisits = [...visitedBodies].filter(([id]) => !windowIds.has(id) && !ids.has(id));
    for (const [id] of offscreenVisits.slice(-visitedOffscreenBodyLimit)) {
      ids.add(id);
    }

    const additions = projectObjects(index, displayChanges, [...ids]);
    if (additions.length === 0) {
      return displayWindow;
    }

    return inLayerOrder(index, [...displayWindow, ...additions]);
  }, [displayWindow, retainedId, retainedIds, visitedBodies, index, displayChanges]);

  const translate =
    !presentation && !pendingEdits?.length
      ? wholeLayerTranslation(preview, painted, projectedMove, viewport.zoom)
      : undefined;

  return {
    index,
    pending,
    selected,
    painted,
    bodyZooms: visitedBodies,
    visibleIds,
    translate,
    projectedMove: translate ? undefined : projectedMove,
    presentationIds,
  };
}
