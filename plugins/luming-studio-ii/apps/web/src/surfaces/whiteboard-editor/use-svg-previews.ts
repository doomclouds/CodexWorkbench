import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type {
  SvgPreviewTarget,
  WhiteboardObject,
  WhiteboardReadyState,
  WhiteboardService,
} from '../../data/whiteboard/index.js';
import type { CanvasViewport, CanvasViewportSize } from '../../ui/domain/canvas/index.js';
import {
  selectSvgPreview,
  svgDisplayEdge,
  svgPreviewEdge,
  svgSourceDisplayEdge,
  svgSourceWarmupEdge,
  type SvgPreviewImage,
} from '../../ui/domain/objects/index.js';
import type { WhiteboardEditorFeatures } from './board-features.js';
import type { WhiteboardSession } from './session/use-whiteboard-session.js';
import { createSvgPreviewCache, previewKey, type PreviewEntry } from './svg-preview-cache.js';

interface VisibleViewport {
  readonly ids: readonly string[];
  readonly viewport: CanvasViewport;
  readonly size: CanvasViewportSize;
  readonly pendingFit: boolean;
}

const emptyEntries: ReadonlyMap<string, PreviewEntry> = new Map();
const readEmpty = () => emptyEntries;
const emptySubscribe = () => () => undefined;
const maximumObjects = 256;
const zoomLookahead = 1.08;

function displayBand(size: number) {
  if (size >= svgSourceDisplayEdge) {
    return 'source';
  }

  const edge = svgPreviewEdge(size);

  return size >= svgSourceWarmupEdge ? `warm-${edge}` : edge;
}

function viewportTarget(
  object: WhiteboardObject,
  payloadVersion: bigint,
  viewport: CanvasViewport,
  size: CanvasViewportSize,
  pendingFit: boolean,
) {
  const { x, y, width, height } = object.geometry;
  const pixelX = (x + width / 2) * viewport.zoom + viewport.x;
  const pixelY = (y + height / 2) * viewport.zoom + viewport.y;
  const distance = Math.hypot(pixelX - size.width / 2, pixelY - size.height / 2);
  const displayEdge = svgDisplayEdge(width, height, pendingFit ? 0 : viewport.zoom);
  const edge = svgPreviewEdge(displayEdge);
  const target: SvgPreviewTarget = { objectId: object.id, payloadVersion, edge };

  return { target, displayEdge, distance };
}

function visibleCandidates(
  view: VisibleViewport,
  objects: ReadonlyMap<string, WhiteboardObject>,
  demands: Set<string>,
) {
  const candidates = [];
  for (const id of view.ids) {
    const object = objects.get(id);
    if (
      object?.kind !== 'svg' ||
      object.payloadVersion === undefined ||
      candidates.length >= maximumObjects
    ) {
      demands.add(id);
      continue;
    }

    candidates.push(
      viewportTarget(object, object.payloadVersion, view.viewport, view.size, view.pendingFit),
    );
  }

  return candidates.sort((first, second) => first.distance - second.distance);
}

function nextDisplayZoom(
  view: VisibleViewport,
  candidates: ReturnType<typeof visibleCandidates>,
  previous: number,
) {
  const zoom = view.pendingFit ? 0 : view.viewport.zoom;
  if (zoom === previous) {
    return previous;
  }
  if (zoom === 0 || previous === 0) {
    return zoom;
  }

  const ratio = previous / zoom;
  const changed = candidates.some(
    ({ displayEdge }) => displayBand(displayEdge * ratio) !== displayBand(displayEdge),
  );

  return changed ? zoom : previous;
}

function needsFallback(
  target: SvgPreviewTarget,
  snapshot: ReadonlyMap<string, PreviewEntry>,
  alternate: SvgPreviewTarget | undefined,
  displayed: readonly SvgPreviewImage[] | undefined,
) {
  const current = snapshot.get(previewKey(target));
  if (!current || current.asset || current.speculative) {
    return false;
  }
  if (displayed?.some(({ edge }) => edge >= target.edge)) {
    return false;
  }

  if (alternate) {
    const future = snapshot.get(previewKey(alternate));

    return Boolean(future && !future.asset);
  }

  return true;
}

function requestedPreviews(
  candidates: ReturnType<typeof visibleCandidates>,
  images: ReadonlyMap<string, readonly SvgPreviewImage[]>,
  frozenZoomRatio: number | undefined,
  demands: Set<string>,
  presenting: boolean,
) {
  const primary: SvgPreviewTarget[] = [];
  const next: SvgPreviewTarget[] = [];
  for (const { target, displayEdge } of candidates) {
    const { objectId, edge } = target;
    if (frozenZoomRatio !== undefined) {
      const frozenEdge = svgPreviewEdge(displayEdge * frozenZoomRatio);
      const preview = selectSvgPreview(images.get(objectId), frozenEdge);
      primary.push({ ...target, edge: preview?.edge ?? 256 });
      continue;
    }

    if (presenting || displayEdge >= svgSourceWarmupEdge) {
      demands.add(objectId);
    }
    const preferOriginal = presenting || displayEdge >= svgSourceDisplayEdge;
    if (!preferOriginal || !images.has(objectId)) {
      primary.push(target);
    }
    const futureSize = displayEdge * zoomLookahead;
    const predicted = svgPreviewEdge(futureSize);
    if (!presenting && futureSize < svgSourceDisplayEdge && predicted !== edge) {
      next.push({ ...target, edge: predicted });
    }
  }

  return { primary, next };
}

function shouldRetainPreview(previous: SvgPreviewTarget | undefined, candidate: SvgPreviewTarget) {
  if (!previous || previous.payloadVersion < candidate.payloadVersion) {
    return true;
  }

  return previous.payloadVersion === candidate.payloadVersion && previous.edge < candidate.edge;
}

function useSvgObjects(objects: readonly WhiteboardObject[]) {
  const candidates = useMemo(() => objects.filter(({ kind }) => kind === 'svg'), [objects]);
  const [previous, setPrevious] = useState(candidates);
  const current = useMemo(() => {
    const same =
      previous.length === candidates.length &&
      previous.every((object, index) => object === candidates[index]);

    return same ? previous : candidates;
  }, [candidates, previous]);

  if (current !== previous) {
    setPrevious(current);
  }

  return useMemo(() => new Map(current.map((object) => [object.id, object])), [current]);
}

export function useSvgPreviews(
  state: WhiteboardReadyState,
  service: WhiteboardService,
  prepare: WhiteboardEditorFeatures['prepareSvgPreview'],
  selection: readonly string[],
  session: WhiteboardSession,
  presenting: boolean,
) {
  const { boardId, svgPreviews, objects } = state.scene;
  const load = service.getSvgPreviews;
  const cache = useMemo(
    () =>
      svgPreviews && load && prepare ? createSvgPreviewCache(boardId, load, prepare) : undefined,
    [boardId, load, prepare, svgPreviews],
  );
  const entries = useSyncExternalStore(
    cache?.subscribe ?? emptySubscribe,
    cache?.snapshot ?? readEmpty,
    readEmpty,
  );
  useEffect(() => cache?.open(), [cache]);
  const byId = useSvgObjects(objects);
  const hasSvg = byId.size > 0;
  const allSvg = hasSvg && byId.size === objects.length;
  const singleId = selection.length === 1 ? selection[0] : undefined;
  const selectedId = singleId && byId.has(singleId) ? singleId : undefined;
  const visible = useRef<VisibleViewport>(undefined);
  const [displayZoom, setDisplayZoom] = useState(0);
  const publishedZoom = useRef(0);
  const [immediateStaticZoom, setImmediateStaticZoom] = useState(false);
  const publishedStaticZoom = useRef(false);
  const lastDemand = useRef<readonly string[]>([]);
  const [zooming, setZooming] = useState(false);
  const zoomActivity = useRef(false);
  const observeZoomActivity = useCallback((active: boolean) => {
    zoomActivity.current = active;
    setZooming(active);
  }, []);

  const byObjectDisplay = useMemo(() => {
    const images = new Map<string, SvgPreviewImage[]>();
    const unavailable = new Map<string, Set<number>>();
    const previous = new Map<string, SvgPreviewTarget & SvgPreviewImage>();
    for (const { target, asset, speculative } of entries.values()) {
      const { objectId, payloadVersion, edge } = target;
      const current = byId.get(objectId);
      if (current?.kind !== 'svg' || current.payloadVersion === undefined) {
        continue;
      }

      if (current.payloadVersion !== payloadVersion) {
        const older = asset && payloadVersion < current.payloadVersion;
        if (older && shouldRetainPreview(previous.get(objectId), target)) {
          previous.set(objectId, { ...target, url: asset.url });
        }

        continue;
      }

      if (asset) {
        const tiers = images.get(objectId) ?? [];
        tiers.push({ edge, url: asset.url });
        images.set(objectId, tiers);
      } else if (!speculative) {
        const tiers = unavailable.get(objectId) ?? new Set<number>();
        tiers.add(edge);
        unavailable.set(objectId, tiers);
      }
    }

    for (const tiers of images.values()) {
      tiers.sort((first, second) => first.edge - second.edge);
    }

    return { images, unavailable, previous };
  }, [byId, entries]);

  const visibleImages = useMemo(() => {
    const { images, previous, unavailable } = byObjectDisplay;
    if (!previous.size) {
      return images;
    }

    const visibleImages = new Map(images);
    for (const [objectId, image] of previous) {
      const version = byId.get(objectId)?.payloadVersion;
      if (version === undefined || images.has(objectId)) {
        continue;
      }

      if (!unavailable.has(objectId) || session.isPayloadReadPending(objectId, version)) {
        visibleImages.set(objectId, [image]);
        continue;
      }

      const current = state.payloads.get(objectId);
      if (current && current.version >= version && current.body.kind === 'svg') {
        visibleImages.set(objectId, [{ ...image, replaceWithSource: true }]);
      }
    }

    return visibleImages;
  }, [byId, byObjectDisplay, session, state]);

  const schedule = useCallback(
    (view: VisibleViewport) => {
      if (!cache) {
        return;
      }

      const demands = new Set<string>();
      if (selectedId) {
        demands.add(selectedId);
      }
      const candidates = visibleCandidates(view, byId, demands);
      const moving = zoomActivity.current;
      const previousZoom = publishedZoom.current;
      const detailZoom = moving ? previousZoom : nextDisplayZoom(view, candidates, previousZoom);
      if (detailZoom !== previousZoom) {
        publishedZoom.current = detailZoom;
        setDisplayZoom(detailZoom);
      }
      const images = byObjectDisplay.images;
      const frozenZoomRatio = moving ? previousZoom / view.viewport.zoom : undefined;
      const { primary, next } = requestedPreviews(
        candidates,
        images,
        frozenZoomRatio,
        demands,
        presenting,
      );

      cache.observe(primary, next);
      const currentEntries = cache.snapshot();
      const alternateById = new Map(next.map((target) => [target.objectId, target]));
      for (const target of primary) {
        const { objectId } = target;
        if (
          needsFallback(target, currentEntries, alternateById.get(objectId), images.get(objectId))
        ) {
          demands.add(objectId);
        }
      }
      const ids = [...demands];
      const old = lastDemand.current;
      if (old.length !== ids.length || ids.some((id, position) => old[position] !== id)) {
        lastDemand.current = ids;
        session.observeVisible(ids);
      }
      const covered = view.ids.length > 0 && view.ids.every((id) => images.has(id));
      const immediate = allSvg && covered;
      if (immediate !== publishedStaticZoom.current) {
        publishedStaticZoom.current = immediate;
        setImmediateStaticZoom(immediate);
      }
    },
    [allSvg, byId, byObjectDisplay.images, cache, presenting, selectedId, session],
  );

  const observeViewport = useCallback(
    (
      ids: readonly string[],
      viewport: CanvasViewport,
      size: CanvasViewportSize,
      fitPending: boolean,
    ) => {
      const view = { ids, viewport, size, pendingFit: fitPending };
      visible.current = view;
      schedule(view);
    },
    [schedule],
  );

  useEffect(() => {
    if (visible.current) {
      schedule(visible.current);
    }
  }, [schedule, zooming]);

  const display = useMemo(
    () =>
      cache && {
        images: visibleImages,
        unavailable: byObjectDisplay.unavailable,
        selectedId,
        presenting,
        zoom: displayZoom,
        zooming,
        onError: cache.fail,
      },
    [
      byObjectDisplay.unavailable,
      cache,
      displayZoom,
      presenting,
      selectedId,
      visibleImages,
      zooming,
    ],
  );

  return {
    display,
    selectedId: cache ? singleId : undefined,
    immediateStaticZoom: Boolean(cache) && immediateStaticZoom,
    observeViewport: cache ? observeViewport : undefined,
    observeZoomActivity: cache && hasSvg ? observeZoomActivity : undefined,
  };
}
