import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type {
  SvgPreviewTarget,
  WhiteboardObject,
  WhiteboardScene,
  WhiteboardService,
} from '../../data/whiteboard/index.js';
import type { CanvasViewport, CanvasViewportSize } from '../../ui/domain/canvas/index.js';
import {
  largestSvgPreview,
  svgDisplayPixels,
  svgPreviewEdge,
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

function displayBand(pixels: number) {
  if (pixels > largestSvgPreview) {
    return 'source';
  }
  if (pixels > svgSourceWarmupEdge) {
    return 'warm-source';
  }

  return svgPreviewEdge(pixels);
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
  const pixels = svgDisplayPixels(width, height, pendingFit ? 0 : viewport.zoom);
  const edge = svgPreviewEdge(pixels);
  const target: SvgPreviewTarget = { objectId: object.id, payloadVersion, edge };

  return { target, pixels, distance };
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
    ({ pixels }) => displayBand(pixels * ratio) !== displayBand(pixels),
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

export function useSvgPreviews(
  scene: WhiteboardScene,
  service: WhiteboardService,
  prepare: WhiteboardEditorFeatures['prepareSvgPreview'],
  selection: readonly string[],
  session: WhiteboardSession,
) {
  const { boardId, svgPreviews, objects } = scene;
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
  const byId = useMemo(() => new Map(objects.map((object) => [object.id, object])), [objects]);
  const allSvg = useMemo(
    () => objects.length > 0 && objects.every(({ kind }) => kind === 'svg'),
    [objects],
  );
  const selectedId = selection.length === 1 ? selection[0] : undefined;
  const visible = useRef<VisibleViewport>(undefined);
  const [displayZoom, setDisplayZoom] = useState(0);
  const publishedZoom = useRef(0);
  const [immediateStaticZoom, setImmediateStaticZoom] = useState(false);
  const publishedStaticZoom = useRef(false);
  const lastDemand = useRef<readonly string[]>([]);

  const byObjectDisplay = useMemo(() => {
    const images = new Map<string, SvgPreviewImage[]>();
    const unavailable = new Map<string, Set<number>>();
    for (const { target, asset, speculative } of entries.values()) {
      const { objectId, payloadVersion, edge } = target;
      const current = byId.get(objectId);
      if (current?.kind !== 'svg' || current.payloadVersion !== payloadVersion) {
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

    return { images, unavailable };
  }, [byId, entries]);

  const schedule = useCallback(
    (view: VisibleViewport) => {
      if (!cache) {
        return;
      }

      const demands = new Set<string>();
      if (selectedId && byId.get(selectedId)?.kind === 'svg') {
        demands.add(selectedId);
      }
      const candidates = visibleCandidates(view, byId, demands);
      const previousZoom = publishedZoom.current;
      const detailZoom = nextDisplayZoom(view, candidates, previousZoom);
      if (detailZoom !== previousZoom) {
        publishedZoom.current = detailZoom;
        setDisplayZoom(detailZoom);
      }
      const primary: SvgPreviewTarget[] = [];
      const next: SvgPreviewTarget[] = [];
      for (const { target, pixels } of candidates) {
        const { objectId, edge } = target;
        if (pixels > svgSourceWarmupEdge) {
          demands.add(objectId);
        }
        if (pixels <= largestSvgPreview || !byObjectDisplay.images.has(objectId)) {
          primary.push(target);
        }
        const predicted = svgPreviewEdge(pixels * zoomLookahead);
        if (predicted !== edge) {
          next.push({ ...target, edge: predicted });
        }
      }

      cache.observe(primary, next);
      const currentEntries = cache.snapshot();
      const alternateById = new Map(next.map((target) => [target.objectId, target]));
      for (const { target } of candidates) {
        const { objectId } = target;
        if (
          needsFallback(
            target,
            currentEntries,
            alternateById.get(objectId),
            byObjectDisplay.images.get(objectId),
          )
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
      const covered = view.ids.length > 0 && view.ids.every((id) => byObjectDisplay.images.has(id));
      const immediate = allSvg && covered;
      if (immediate !== publishedStaticZoom.current) {
        publishedStaticZoom.current = immediate;
        setImmediateStaticZoom(immediate);
      }
    },
    [allSvg, byId, byObjectDisplay.images, cache, selectedId, session],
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
  }, [schedule]);

  const display = useMemo(
    () =>
      cache && {
        ...byObjectDisplay,
        selectedId,
        zoom: displayZoom,
        onError: cache.fail,
      },
    [byObjectDisplay, cache, displayZoom, selectedId],
  );

  return {
    display,
    selectedId: cache ? selectedId : undefined,
    immediateStaticZoom: Boolean(cache) && immediateStaticZoom,
    observeViewport: cache ? observeViewport : undefined,
  };
}
