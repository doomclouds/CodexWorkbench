import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CanvasObject, CanvasProps, CanvasViewport } from './contracts.js';
import { createCanvasObjectStore } from './rendering/object-store.js';
import { createZoomAnimation, viewportTransform } from './zoom-animation.js';

const cameraSettleMs = 100;
const sectionStrokeProperty = '--studio-ui-section-overview-min-stroke';

function gridSpacing(zoom: number) {
  const spacing = 20 * zoom;

  return spacing >= 12 ? spacing : spacing * 4 ** Math.ceil(Math.log2(12 / spacing) / 2);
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
  settleViewport?: CanvasViewport;
  promote: boolean;
}

interface CameraTransform {
  layer: HTMLDivElement;
  transform: string;
  viewport: CanvasViewport;
}

function createCanvasRaster(onSettle: (viewport: CanvasViewport) => void) {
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
    const viewport = active.settleViewport;
    if (viewport) {
      active.settleViewport = undefined;
      flushSync(() => {
        layer.style.removeProperty('will-change');
        onSettle(viewport);
      });
    } else {
      layer.style.removeProperty('will-change');
    }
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
    } else if (active.promote) {
      layer.style.willChange = 'transform';
    }

    active.timer = view.setTimeout(() => release(active), cameraSettleMs);
  }

  function update(
    layer: HTMLDivElement,
    moving: boolean,
    settleViewport?: CanvasViewport,
    promote = true,
  ) {
    const view = layer.ownerDocument.defaultView;
    const hasRasterWork = promote || settleViewport;
    if (!moving || !view || !hasRasterWork) {
      reset();
      if (settleViewport) {
        onSettle(settleViewport);
      }
      return;
    }

    const active = scheduled;
    if (active?.layer === layer) {
      if (active.promote !== promote) {
        active.promote = promote;
        if (promote) {
          layer.style.willChange = 'transform';
        } else {
          layer.style.removeProperty('will-change');
        }
      }

      active.settleViewport = settleViewport;
      if (active.frame !== undefined) {
        active.resume = true;
      } else {
        arm(active);
      }

      return;
    }

    reset();
    scheduled = { layer, view, settleViewport, promote };
    arm(scheduled);
  }

  return { reset, update };
}

function useCanvasRaster(onSettle: (viewport: CanvasViewport) => void) {
  const [raster] = useState(() => createCanvasRaster(onSettle));
  useEffect(() => raster.reset, [raster]);

  return raster.update;
}

export function useCanvasCamera(
  animateZoom: boolean,
  notifyZoomSettled: (viewport: CanvasViewport) => void,
  immediateStaticZoom = false,
  trackZoomActivity = false,
) {
  const world = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const applied = useRef<CameraTransform | undefined>(undefined);
  const [animation] = useState(createZoomAnimation);
  useEffect(() => animation.cancel, [animation]);
  const settle = useCallback(
    (viewport: CanvasViewport) => {
      const layer = world.current;
      if (layer && applied.current?.viewport === viewport) {
        layer.style.transform = applied.current.transform;
        animation.cancel();
      }
      notifyZoomSettled(viewport);
    },
    [animation, notifyZoomSettled],
  );
  const updateRaster = useCanvasRaster(settle);
  const presentTransform = useCallback(
    (
      layer: HTMLDivElement,
      viewport: CanvasViewport,
      transform: string,
      previous: CameraTransform | undefined,
      continuousZoom?: boolean,
    ) => {
      const zooming = previous && continuousZoom;
      const animated =
        zooming && animateZoom && animation.update(layer, previous.viewport, viewport);

      if (!animated) {
        layer.style.transform = transform;
        animation.cancel();
      }

      return Boolean(animated);
    },
    [animateZoom, animation],
  );
  const [sectionOutlines] = useState(createSectionOutlines);
  useLayoutEffect(() => sectionOutlines.syncMounted());
  const present = useCallback(
    (viewport: CanvasViewport, continuousZoom?: boolean) => {
      const { x, y, zoom } = viewport;
      const layer = world.current;
      if (layer) {
        const transform = layer.dataset.canvasFocus ? '' : viewportTransform(viewport);
        const previous = applied.current;
        if (previous?.layer !== layer || previous.transform !== transform) {
          const moving = previous?.layer === layer && Boolean(previous.transform && transform);
          const immediateZoom = continuousZoom && immediateStaticZoom;
          const delayedZoom = continuousZoom && !immediateZoom;
          const trackedZoom = continuousZoom && trackZoomActivity;
          const animating = presentTransform(
            layer,
            viewport,
            transform,
            moving ? previous : undefined,
            delayedZoom,
          );
          applied.current = { layer, transform, viewport };
          updateRaster(
            layer,
            moving,
            delayedZoom || trackedZoom ? viewport : undefined,
            !animating && !immediateZoom,
          );
        }

        sectionOutlines.update(layer, transform ? zoom : 1);
      }

      const background = grid.current;
      if (background) {
        const spacing = gridSpacing(zoom);
        background.style.backgroundPosition = `${x}px ${y}px`;
        background.style.setProperty('--canvas-grid-spacing', `${spacing}px`);
      }
    },
    [immediateStaticZoom, presentTransform, sectionOutlines, trackZoomActivity, updateRaster],
  );

  return { world, grid, present };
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
