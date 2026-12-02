import type { CanvasViewport } from './contracts.js';

interface ScopedCanvas extends HTMLDivElement {
  startViewTransition?: (update: () => void) => ViewTransition;
}

interface Composite {
  scope: ScopedCanvas;
  world: HTMLDivElement;
  base: CanvasViewport;
  target: CanvasViewport;
  onFallback: () => void;
  transition: ViewTransition | undefined;
  animation: Animation | undefined;
  anchorX: number;
  anchorY: number;
  ready: boolean;
}

const pseudoElement = '::view-transition-old(root)';
const minimumScale = 0.25;
const maximumScale = 2.25;
const duration = 10_000;

function matrix(scale: number, anchorX: number, anchorY: number) {
  return new DOMMatrix()
    .translate(anchorX * (1 - scale), anchorY * (1 - scale))
    .scale(scale)
    .toString();
}

function track(surface: Composite) {
  const { target, base, scope } = surface;
  const ratio = target.zoom / base.zoom;
  const x = (target.x - base.x * ratio) / (1 - ratio);
  const y = (target.y - base.y * ratio) / (1 - ratio);
  const anchorChanged = Math.abs(x - surface.anchorX) + Math.abs(y - surface.anchorY) > 0.05;
  if (!surface.animation || anchorChanged) {
    surface.animation?.cancel();
    surface.anchorX = x;
    surface.anchorY = y;
    const effect = new KeyframeEffect(
      scope,
      [{ transform: matrix(minimumScale, x, y) }, { transform: matrix(maximumScale, x, y) }],
      { duration, fill: 'both', pseudoElement },
    );
    surface.animation = new Animation(effect, scope.ownerDocument.timeline);
    surface.animation.pause();
  }

  surface.animation.currentTime =
    ((ratio - minimumScale) / (maximumScale - minimumScale)) * duration;
}

function framesReady(world: HTMLDivElement, count: number) {
  const frames = world.querySelectorAll(
    '.studio-ui-embed > iframe[data-frame-ready]:not([aria-hidden="true"])',
  );

  if (frames.length !== count) {
    return false;
  }

  return !world.contains(world.ownerDocument.activeElement);
}

export function createCanvasComposite() {
  let active: Composite | undefined;

  function cancel() {
    const current = active;
    if (!current) {
      return;
    }

    active = undefined;
    delete current.scope.dataset.canvasComposite;
    delete current.world.dataset.canvasFrozen;
    current.animation?.cancel();
    current.transition?.skipTransition();
  }

  function fallback(surface: Composite, error?: unknown) {
    if (active === surface) {
      cancel();
      surface.onFallback();
      if (error && !(error instanceof DOMException && error.name === 'AbortError')) {
        console.warn('The canvas could not retain the HTML preview.', error);
      }
    }
  }

  function advance(surface: Composite) {
    try {
      track(surface);
      return true;
    } catch (error) {
      fallback(surface, error);
      return false;
    }
  }

  function start(
    scope: ScopedCanvas,
    world: HTMLDivElement,
    base: CanvasViewport,
    target: CanvasViewport,
    count: number,
    onFallback: () => void,
  ) {
    if (!scope.startViewTransition || !framesReady(world, count)) {
      return false;
    }

    const surface: Composite = {
      scope,
      world,
      base,
      target,
      onFallback,
      transition: undefined,
      animation: undefined,
      ready: false,
      anchorX: 0,
      anchorY: 0,
    };
    active = surface;
    scope.dataset.canvasComposite = '';
    try {
      const transition = scope.startViewTransition(() => {
        if (active === surface) {
          world.dataset.canvasFrozen = '';
        }
      });
      surface.transition = transition;
      transition.ready
        .then(() => {
          if (active !== surface) {
            return;
          }

          surface.ready = true;
          advance(surface);
        })
        .catch((error: unknown) => fallback(surface, error));
      transition.finished
        .then(() => fallback(surface))
        .catch((error: unknown) => fallback(surface, error));

      return true;
    } catch (error) {
      fallback(surface, error);
      return false;
    }
  }

  function update(
    scope: ScopedCanvas,
    world: HTMLDivElement,
    previous: CanvasViewport,
    target: CanvasViewport,
    count: number,
    onFallback: () => void,
  ) {
    const surface = active;
    if (!surface) {
      return start(scope, world, previous, target, count, onFallback);
    }

    const ratio = target.zoom / surface.base.zoom;
    const outside = ratio < minimumScale || ratio > maximumScale;
    if (surface.scope !== scope || outside || ratio === 1) {
      cancel();
      return false;
    }

    surface.target = target;

    return !surface.ready || advance(surface);
  }

  return { update, cancel, active: () => Boolean(active) };
}
