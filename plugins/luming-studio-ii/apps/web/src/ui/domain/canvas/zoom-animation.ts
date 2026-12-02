import type { CanvasViewport } from './contracts.js';

interface ZoomAnimation {
  readonly layer: HTMLDivElement;
  readonly animation: Animation;
  readonly origin: CanvasViewport;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

const duration = 10_000;
const positionEpsilon = 0.001;

export function viewportTransform({ x, y, zoom }: CanvasViewport): string {
  return `translate(${x}px, ${y}px) scale(${zoom}) translateZ(0px)`;
}

function aroundAnchor(origin: CanvasViewport, anchorX: number, anchorY: number, zoom: number) {
  const ratio = zoom / origin.zoom;

  return {
    x: anchorX + (origin.x - anchorX) * ratio,
    y: anchorY + (origin.y - anchorY) * ratio,
    zoom,
  };
}

function matches(animation: ZoomAnimation, layer: HTMLDivElement, viewport: CanvasViewport) {
  const { zoom } = viewport;
  const outside = zoom < animation.minZoom || zoom > animation.maxZoom;
  if (animation.layer !== layer || outside) {
    return false;
  }

  const projected = aroundAnchor(animation.origin, animation.anchorX, animation.anchorY, zoom);

  return (
    Math.abs(projected.x - viewport.x) < positionEpsilon &&
    Math.abs(projected.y - viewport.y) < positionEpsilon
  );
}

export function createZoomAnimation() {
  let active: ZoomAnimation | undefined;

  function cancel() {
    active?.animation.cancel();
    active = undefined;
  }

  function start(layer: HTMLDivElement, previous: CanvasViewport, next: CanvasViewport) {
    if (typeof layer.animate !== 'function' || previous.zoom === next.zoom) {
      return undefined;
    }

    const ratio = next.zoom / previous.zoom;
    const anchorX = (next.x - previous.x * ratio) / (1 - ratio);
    const anchorY = (next.y - previous.y * ratio) / (1 - ratio);
    const minZoom = Math.min(previous.zoom, next.zoom) / 2;
    const maxZoom = Math.max(previous.zoom, next.zoom) * 2;
    const animation = layer.animate(
      [
        { transform: viewportTransform(aroundAnchor(previous, anchorX, anchorY, minZoom)) },
        { transform: viewportTransform(aroundAnchor(previous, anchorX, anchorY, maxZoom)) },
      ],
      { duration, fill: 'both' },
    );
    animation.pause();

    return { layer, animation, origin: previous, anchorX, anchorY, minZoom, maxZoom };
  }

  function update(layer: HTMLDivElement, previous: CanvasViewport, next: CanvasViewport) {
    if (!active || !matches(active, layer, next)) {
      const pending = start(layer, previous, next);
      cancel();
      active = pending;
    }

    if (!active) {
      return false;
    }

    const { minZoom, maxZoom, animation } = active;
    animation.currentTime = duration * ((next.zoom - minZoom) / (maxZoom - minZoom));

    return true;
  }

  return { update, cancel };
}
