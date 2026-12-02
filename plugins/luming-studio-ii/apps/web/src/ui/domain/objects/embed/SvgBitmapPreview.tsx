import { useEffect, useRef, useState } from 'react';
import { requestFrameAdmission } from './frame-admission.js';
import type { EmbedOverviewSize } from './overview-preview.js';

type View = NonNullable<Document['defaultView']>;

interface BitmapQueue {
  readonly pending: Set<() => void>;
  scheduled: boolean;
  pixels: number;
}

const bitmapZoom = 0.5;
const maxImagePixels = 1024 * 1024;
const maxPreviewPixels = 16 * maxImagePixels;
const queues = new WeakMap<View, BitmapQueue>();

function schedulePaint(view: View, queue: BitmapQueue) {
  if (queue.scheduled || queue.pending.size === 0) {
    return;
  }

  queue.scheduled = true;
  const paint = () => {
    queue.scheduled = false;
    const next = queue.pending.values().next().value;
    if (next) {
      queue.pending.delete(next);
      try {
        next();
      } finally {
        schedulePaint(view, queue);
      }
    }
  };
  view.requestAnimationFrame(() => {
    if (typeof view.requestIdleCallback === 'function') {
      view.requestIdleCallback(paint);
    } else {
      view.setTimeout(paint, 0);
    }
  });
}

function requestBitmap(
  image: HTMLImageElement,
  canvas: HTMLCanvasElement,
  size: EmbedOverviewSize,
  onPaint: () => void,
) {
  const view = canvas.ownerDocument.defaultView;
  if (!view?.requestAnimationFrame || typeof image.decode !== 'function') {
    return;
  }

  const { DOMException: ViewException } = view;
  const scale = Math.min(
    bitmapZoom * view.devicePixelRatio,
    Math.sqrt(maxImagePixels / (size.width * size.height)),
  );
  const width = Math.max(1, Math.floor(size.width * scale));
  const height = Math.max(1, Math.floor(size.height * scale));
  const pixels = width * height;
  const queue = queues.get(view) ?? { pending: new Set<() => void>(), scheduled: false, pixels: 0 };
  queues.set(view, queue);

  let disposed = false;
  let reserved = false;
  function release() {
    disposed = true;
    queue.pending.delete(paint);
    if (reserved) {
      queue.pixels -= pixels;
      reserved = false;
      canvas.width = 1;
      canvas.height = 1;
    }
  }

  function paint() {
    if (queue.pixels + pixels > maxPreviewPixels) {
      return;
    }

    queue.pixels += pixels;
    reserved = true;
    canvas.width = width;
    canvas.height = height;
    try {
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(image, 0, 0, width, height);
        onPaint();
      } else {
        release();
      }
    } catch (error) {
      release();
      if (!(error instanceof ViewException)) {
        throw error;
      }
    }
  }

  const cancelAdmission = requestFrameAdmission(image, () => {
    void image.decode().then(() => {
      if (!disposed) {
        queue.pending.add(paint);
        schedulePaint(view, queue);
      }
    }, release);
  });

  return () => {
    cancelAdmission?.();
    release();
  };
}

export function SvgBitmapPreview({
  src,
  size,
  zoom,
  label,
  onError,
}: {
  readonly src: string;
  readonly size: EmbedOverviewSize;
  readonly zoom: number;
  readonly label: string;
  readonly onError: () => void;
}) {
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = size;
  const useBitmap = zoom <= bitmapZoom;
  const [requested, setRequested] = useState(useBitmap);
  const [painted, setPainted] = useState(false);
  if (useBitmap && !requested) {
    setRequested(true);
  }

  useEffect(() => {
    const image = img.current;
    const target = canvas.current;
    if (!requested || !image || !target) {
      return;
    }

    const dispose = requestBitmap(image, target, { width, height }, () => setPainted(true));
    function onContextLost() {
      dispose?.();
      setPainted(false);
    }
    target.addEventListener('contextlost', onContextLost);
    return () => {
      target.removeEventListener('contextlost', onContextLost);
      dispose?.();
    };
  }, [requested, width, height]);

  const showBitmap = useBitmap && painted;
  return (
    <>
      {!showBitmap && (
        <img
          ref={img}
          className="studio-ui-embed__preview"
          data-standalone-svg=""
          src={src}
          alt={label}
          draggable={false}
          onError={onError}
        />
      )}
      {requested && (
        <canvas
          ref={canvas}
          className="studio-ui-embed__preview"
          data-standalone-svg=""
          width={1}
          height={1}
          hidden={!showBitmap}
          role="img"
          aria-label={label}
        />
      )}
    </>
  );
}
