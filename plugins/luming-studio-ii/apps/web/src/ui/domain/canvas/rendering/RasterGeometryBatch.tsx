import { memo, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { ProjectedCanvasObject } from '../scene/index.js';
import { paintRasterGeometry } from './raster-geometry.js';

const maxRasterEdge = 4096;
const maxRasterPixels = 4_000_000;
const minimumQualityZoom = 0.25;

function rasterBounds(entries: readonly ProjectedCanvasObject[]) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { geometry, object, connectorRoute } of entries) {
    const padding = Math.max(16, connectorRoute?.strokeWidth ?? object.strokeWidth ?? 0);
    left = Math.min(left, geometry.x - padding);
    top = Math.min(top, geometry.y - padding);
    right = Math.max(right, geometry.x + geometry.width + padding);
    bottom = Math.max(bottom, geometry.y + geometry.height + padding);
  }

  return { left, top, width: right - left, height: bottom - top };
}

export const RasterGeometryBatch = memo(
  ({
    entries,
    zoom,
    onUnavailable,
  }: {
    entries: readonly ProjectedCanvasObject[];
    zoom: number;
    onUnavailable: () => void;
  }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const bounds = useMemo(() => rasterBounds(entries), [entries]);
    const qualityZoom = Math.max(minimumQualityZoom, zoom);
    const strokeZoom = entries[0]?.object.kind === 'connector' ? zoom : 1;
    const paint = useCallback(() => {
      const canvas = canvasRef.current;
      const view = canvas?.ownerDocument.defaultView;
      if (!canvas || !view) {
        return;
      }

      if (typeof view.Path2D?.prototype.roundRect !== 'function') {
        onUnavailable();
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onUnavailable();
        return;
      }

      const scale = qualityZoom * view.devicePixelRatio;
      const width = Math.ceil(bounds.width * scale);
      const height = Math.ceil(bounds.height * scale);
      const hasSize = width > 0 && height > 0;
      const fitsBuffer =
        width <= maxRasterEdge && height <= maxRasterEdge && width * height <= maxRasterPixels;

      if (!hasSize || !fitsBuffer) {
        onUnavailable();
        return;
      }

      const { borderTopColor, color, borderRightColor, borderBottomColor } =
        view.getComputedStyle(canvas);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      } else {
        ctx.resetTransform();
        ctx.clearRect(0, 0, width, height);
      }

      const scaleX = width / bounds.width;
      const scaleY = height / bounds.height;
      ctx.setTransform(scaleX, 0, 0, scaleY, -bounds.left * scaleX, -bounds.top * scaleY);
      paintRasterGeometry(ctx, entries, strokeZoom, {
        fill: borderTopColor,
        stroke: color,
        connector: borderRightColor,
        surface: borderBottomColor,
      });
    }, [bounds, entries, onUnavailable, qualityZoom, strokeZoom]);

    useLayoutEffect(() => {
      paint();
    }, [paint]);

    useLayoutEffect(() => {
      const canvas = canvasRef.current;

      return () => {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
    }, []);

    useLayoutEffect(() => {
      const canvas = canvasRef.current;
      const view = canvas?.ownerDocument.defaultView;
      if (!canvas || !view) {
        return;
      }

      const observer = new view.MutationObserver(paint);
      for (let node: Element | null = canvas.parentElement; node; node = node.parentElement) {
        observer.observe(node, {
          attributes: true,
          attributeFilter: ['data-theme', 'data-studio-theme'],
        });
      }
      const darkScheme = view.matchMedia('(prefers-color-scheme: dark)');
      darkScheme.addEventListener('change', paint);
      view.addEventListener('resize', paint);
      canvas.addEventListener('contextlost', onUnavailable);

      return () => {
        observer.disconnect();
        darkScheme.removeEventListener('change', paint);
        view.removeEventListener('resize', paint);
        canvas.removeEventListener('contextlost', onUnavailable);
      };
    }, [onUnavailable, paint]);

    return (
      <canvas
        ref={canvasRef}
        className="studio-ui-canvas-raster-geometry"
        aria-hidden="true"
        style={bounds}
      />
    );
  },
  (previous, next) =>
    previous.zoom === next.zoom &&
    previous.onUnavailable === next.onUnavailable &&
    previous.entries.length === next.entries.length &&
    previous.entries.every((entry, index) => entry === next.entries[index]),
);
