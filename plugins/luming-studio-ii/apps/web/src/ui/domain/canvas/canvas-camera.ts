import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { defaultShapeOutlineWidth } from './adapters/shape-outline-style.js';
import type { CanvasObject, CanvasProps, CanvasViewport } from './contracts.js';
import { createZoomAnimation, viewportTransform } from './zoom-animation.js';

const cameraSettleMs = 100;
const largeZoomSettleMs = 200;
const maximumZoomSettleMs = 320;
const largeCameraLayerSize = 256;
const sectionStrokeProperty = '--studio-ui-section-overview-min-stroke';
const shapeStrokeProperty = '--studio-ui-canvas-default-shape-outline-width';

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
  motion?: Animation;
  timer?: number;
  confirmation?: number;
  lastZoomAt?: number;
  settleDelay?: number;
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

function needsCameraUpdate(
  previous: CameraTransform | undefined,
  layer: HTMLDivElement,
  transform: string,
  viewport: CanvasViewport,
  continuousZoom?: boolean,
) {
  if (previous?.layer !== layer || previous.transform !== transform) {
    return true;
  }

  return continuousZoom && previous.viewport !== viewport;
}

function updateCameraMotion(active: RasterSchedule, transform?: string) {
  if (!transform || active.layer.childElementCount < largeCameraLayerSize) {
    active.motion?.cancel();
    active.motion = undefined;
    return;
  }

  if (typeof KeyframeEffect === 'undefined' || typeof Animation === 'undefined') {
    return;
  }

  const frames = [{ transform }, { transform }];
  if (active.motion?.effect instanceof KeyframeEffect) {
    active.motion.effect.setKeyframes(frames);
    return;
  }

  const effect = new KeyframeEffect(active.layer, frames, { duration: 1, fill: 'both' });
  active.motion = new Animation(effect);
  active.motion.currentTime = 0;
}

function createCanvasRaster(
  onSettle: (viewport: CanvasViewport) => void,
  framePending: () => boolean,
) {
  let scheduled: RasterSchedule | undefined;

  function reset() {
    const active = scheduled;
    if (!active) {
      return;
    }

    if (active.timer !== undefined) {
      active.view.clearTimeout(active.timer);
    }
    if (active.confirmation !== undefined) {
      active.view.cancelAnimationFrame(active.confirmation);
    }
    if (active.frame !== undefined) {
      active.view.cancelAnimationFrame(active.frame);
    }

    active.motion?.cancel();
    active.layer.style.removeProperty('will-change');
    scheduled = undefined;
  }

  function release(active: RasterSchedule) {
    const { layer, view } = active;
    active.lastZoomAt = undefined;
    active.settleDelay = undefined;
    updateCameraMotion(active);
    const viewport = active.settleViewport;
    layer.style.removeProperty('will-change');
    if (viewport) {
      active.settleViewport = undefined;
      onSettle(viewport);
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

  function confirmIdle(active: RasterSchedule) {
    if (scheduled !== active) {
      return;
    }

    active.confirmation = undefined;
    if (framePending() && active.view.requestAnimationFrame) {
      active.confirmation = active.view.requestAnimationFrame(() => confirmIdle(active));
      return;
    }

    release(active);
  }

  function arm(active: RasterSchedule) {
    const { layer, view, timer, confirmation } = active;
    if (timer !== undefined) {
      view.clearTimeout(timer);
    }
    if (confirmation !== undefined) {
      view.cancelAnimationFrame(confirmation);
      active.confirmation = undefined;
    }
    if (active.promote && timer === undefined) {
      layer.style.willChange = 'transform';
    }

    const largeZoom = active.settleViewport && layer.childElementCount >= largeCameraLayerSize;
    let delay = cameraSettleMs;
    if (largeZoom) {
      const now = view.performance.now();
      const gap = now - (active.lastZoomAt ?? now);
      const recent = (active.settleDelay ?? 0) * 0.8;
      delay = Math.min(maximumZoomSettleMs, Math.max(largeZoomSettleMs, 2 * gap, recent));
      active.lastZoomAt = now;
      active.settleDelay = delay;
    }

    active.timer = view.setTimeout(() => {
      active.timer = undefined;
      if (largeZoom && view.requestAnimationFrame) {
        active.confirmation = view.requestAnimationFrame(() => confirmIdle(active));
      } else {
        confirmIdle(active);
      }
    }, delay);
  }

  function update(
    layer: HTMLDivElement,
    moving: boolean,
    settleViewport?: CanvasViewport,
    transform?: string,
  ) {
    const view = layer.ownerDocument.defaultView;
    const promote = Boolean(transform);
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
      updateCameraMotion(active, transform);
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
    updateCameraMotion(scheduled, transform);
    arm(scheduled);
  }

  function preparePan(layer: HTMLDivElement | null) {
    if (scheduled || !layer || layer.childElementCount < largeCameraLayerSize) {
      return;
    }

    if (layer.style.transform) {
      update(layer, true, undefined, layer.style.transform);
    }
  }

  return { reset, update, preparePan };
}

function useCanvasRaster(
  onSettle: (viewport: CanvasViewport) => void,
  framePending: () => boolean,
) {
  const [raster] = useState(() => createCanvasRaster(onSettle, framePending));
  useEffect(() => raster.reset, [raster]);

  return raster;
}

export function useCanvasCamera(
  animateZoom: boolean,
  notifyZoomSettled: (viewport: CanvasViewport) => void,
  framePending: () => boolean,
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
  const { update: updateRaster, preparePan } = useCanvasRaster(settle, framePending);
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
        if (needsCameraUpdate(previous, layer, transform, viewport, continuousZoom)) {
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
            !animating && !immediateZoom ? transform : undefined,
          );
        }

        sectionOutlines.update(layer, transform ? zoom : 1);
        const shapeStrokeWidth = `${defaultShapeOutlineWidth(transform ? zoom : 1)}px`;
        if (layer.style.getPropertyValue(shapeStrokeProperty) !== shapeStrokeWidth) {
          layer.style.setProperty(shapeStrokeProperty, shapeStrokeWidth);
        }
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

  return { world, grid, present, preparePan: () => preparePan(world.current) };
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

  return useMemo(() => {
    if (activeIds.size === 0 && videoIds.length === 0 && trackedIds.length === 0) {
      return undefined;
    }

    const ids = new Set([...activeIds, ...videoIds, ...trackedIds]);
    return new Map(Array.from(ids, (id) => [id, zoom]));
  }, [activeIds, trackedIds, videoIds, zoom]);
}
