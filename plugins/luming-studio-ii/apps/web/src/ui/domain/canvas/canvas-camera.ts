import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { CanvasObject, CanvasProps, CanvasViewport } from './contracts.js';
import { createCanvasObjectStore } from './rendering/object-store.js';

const cameraSettleMs = 100;
const sectionStrokeProperty = '--studio-ui-section-overview-min-stroke';

function gridSpacing(zoom: number) {
  const spacing = 24 * zoom;

  return spacing >= 8 ? spacing : spacing * 2 ** Math.ceil(Math.log2(8 / spacing));
}

function createSectionOutlines() {
  let layer: HTMLDivElement | undefined;
  let outlines: HTMLCollectionOf<SVGSVGElement> | undefined;
  let width = '';

  function apply() {
    for (const { style } of outlines ?? []) {
      if (style.getPropertyValue(sectionStrokeProperty) !== width) {
        style.setProperty(sectionStrokeProperty, width);
      }
    }
  }

  function update(nextLayer: HTMLDivElement, zoom: number) {
    const layerChanged = nextLayer !== layer;
    if (layerChanged) {
      layer = nextLayer;
      outlines = nextLayer.getElementsByClassName(
        'studio-ui-canvas-section-outline',
      ) as HTMLCollectionOf<SVGSVGElement>;
    }

    const overview = zoom < 1;
    if (nextLayer.hasAttribute('data-canvas-section-overview') !== overview) {
      nextLayer.toggleAttribute('data-canvas-section-overview', overview);
    }

    const nextWidth = overview ? `${1 / zoom}px` : '';
    if (layerChanged || nextWidth !== width) {
      width = nextWidth;
      apply();
    }
  }

  function syncMounted() {
    if (width) {
      apply();
    }
  }

  return { update, syncMounted };
}

interface RasterSchedule {
  view: Window;
  layer: HTMLDivElement;
  timer?: number;
  frame?: number;
  resume?: boolean;
}

interface CameraTransform {
  layer: HTMLDivElement;
  transform: string;
}

function createCanvasRaster() {
  let scheduled: RasterSchedule | undefined;

  function reset() {
    const active = scheduled;
    if (!active) {
      return;
    }

    if (active.timer !== undefined) {
      active.view.clearTimeout(active.timer);
    }
    if (active.frame !== undefined) {
      active.view.cancelAnimationFrame(active.frame);
    }

    active.layer.style.removeProperty('will-change');
    scheduled = undefined;
  }

  function release(active: RasterSchedule) {
    const { layer, view } = active;
    active.timer = undefined;
    layer.style.removeProperty('will-change');
    if (!view.requestAnimationFrame) {
      scheduled = undefined;
      return;
    }

    active.frame = view.requestAnimationFrame(() => {
      active.frame = view.requestAnimationFrame(() => {
        active.frame = undefined;
        if (active.resume) {
          active.resume = false;
          arm(active);
        } else {
          scheduled = undefined;
        }
      });
    });
  }

  function arm(active: RasterSchedule) {
    const { layer, view, timer } = active;
    if (timer !== undefined) {
      view.clearTimeout(timer);
    } else {
      layer.style.willChange = 'transform';
    }

    active.timer = view.setTimeout(() => release(active), cameraSettleMs);
  }

  function update(layer: HTMLDivElement, moving: boolean) {
    const view = layer.ownerDocument.defaultView;
    if (!moving || !view) {
      reset();
      return;
    }

    const active = scheduled;
    if (active?.layer === layer) {
      if (active.frame !== undefined) {
        active.resume = true;
      } else {
        arm(active);
      }

      return;
    }

    reset();
    scheduled = { layer, view };
    arm(scheduled);
  }

  return { reset, update };
}

function useCanvasRaster() {
  const [raster] = useState(createCanvasRaster);
  useEffect(() => raster.reset, [raster]);

  return raster.update;
}

export function useCanvasCamera() {
  const world = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const applied = useRef<CameraTransform | undefined>(undefined);
  const updateRaster = useCanvasRaster();
  const [sectionOutlines] = useState(createSectionOutlines);
  useLayoutEffect(() => sectionOutlines.syncMounted());
  const present = useCallback(
    ({ x, y, zoom }: CanvasViewport) => {
      const layer = world.current;
      if (layer) {
        const transform = layer.dataset.canvasFocus
          ? ''
          : `translate(${x}px, ${y}px) scale(${zoom}) translateZ(0px)`;
        const previous = applied.current;
        if (previous?.layer !== layer || previous.transform !== transform) {
          const moving = previous?.layer === layer && Boolean(previous.transform && transform);
          updateRaster(layer, moving);
          layer.style.transform = transform;
          applied.current = { layer, transform };
        }

        sectionOutlines.update(layer, transform ? zoom : 1);
      }

      const background = grid.current;
      if (background) {
        const spacing = gridSpacing(zoom);
        background.style.backgroundPosition = `${x}px ${y}px`;
        background.style.backgroundSize = `${spacing}px ${spacing}px`;
      }
    },
    [sectionOutlines, updateRaster],
  );

  return { world, grid, present };
}

export function useCanvasDetailZoom(
  root: RefObject<HTMLDivElement | null>,
  zoom: number,
  continuousZoom: boolean | undefined,
) {
  const [settled, setSettled] = useState(zoom);
  useEffect(() => {
    const view = root.current?.ownerDocument.defaultView;
    if (!view || settled === zoom || !continuousZoom) {
      return;
    }

    const timer = view.setTimeout(() => setSettled(zoom), cameraSettleMs);

    return () => view.clearTimeout(timer);
  }, [continuousZoom, root, settled, zoom]);

  const jump = Math.max(zoom / settled, settled / zoom) >= 2;
  if (settled !== zoom && (!continuousZoom || jump)) {
    setSettled(zoom);
    return zoom;
  }

  return settled;
}

export function useActiveObjectZoom(
  objects: readonly CanvasObject[],
  activeIds: ReadonlySet<string>,
  zoom: number,
  contentTracking?: CanvasProps['contentTracking'],
) {
  const videoIds = useMemo(
    () => objects.filter(({ kind }) => kind === 'video').map(({ id }) => id),
    [objects],
  );
  const trackedIds = useMemo(() => {
    const ids: string[] = [];
    for (const [id, tracking] of contentTracking ?? []) {
      if (tracking.requests.length > 0) {
        ids.push(id);
      }
    }

    return ids;
  }, [contentTracking]);
  const [store] = useState(() => createCanvasObjectStore<number>());
  useLayoutEffect(() => {
    if (activeIds.size === 0 && videoIds.length === 0 && trackedIds.length === 0) {
      store.update(undefined);
      return;
    }

    const ids = new Set([...activeIds, ...videoIds, ...trackedIds]);
    store.update(new Map(Array.from(ids, (id) => [id, zoom])));
  }, [activeIds, store, trackedIds, videoIds, zoom]);

  return store;
}
