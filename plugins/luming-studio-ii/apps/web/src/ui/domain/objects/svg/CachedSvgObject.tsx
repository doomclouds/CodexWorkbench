import { memo, useEffect, useState } from 'react';
import { svgResource } from './SvgObject.js';

const maximumSourceDecoders = 2;
const pendingDecoders = new Set<() => void>();
let decoding = 0;

function pumpSourceDecoders() {
  if (decoding >= maximumSourceDecoders) {
    return;
  }

  const start = pendingDecoders.values().next().value;
  if (start) {
    pendingDecoders.delete(start);
    start();
  }
}

function prepareSource(raw: string, ready: () => void) {
  let current = true;
  let target: HTMLImageElement | undefined;
  function start() {
    const image = new Image();
    if (typeof image.decode !== 'function') {
      pumpSourceDecoders();
      return;
    }

    decoding++;
    target = image;
    image.src = raw;
    function finish() {
      decoding--;
      pumpSourceDecoders();
    }

    void image.decode().then(
      () => {
        if (current) {
          ready();
        }
        finish();
      },
      (error: unknown) => {
        finish();
        if (!(error instanceof DOMException)) {
          throw error;
        }
      },
    );
  }

  pendingDecoders.add(start);
  pumpSourceDecoders();

  return () => {
    current = false;
    pendingDecoders.delete(start);
    target?.removeAttribute('src');
  };
}

interface CachedSvgObjectProps {
  readonly id: string;
  readonly label: string;
  readonly preview: string;
  readonly edge: number;
  readonly source?: string;
  readonly preferSource: boolean;
  readonly warmSource: boolean;
  readonly deferSource: boolean;
  readonly onError: (id: string, url: string) => void;
}

export const CachedSvgObject = memo(
  ({
    id,
    label,
    preview,
    edge,
    source,
    preferSource,
    warmSource,
    deferSource,
    onError,
  }: CachedSvgObjectProps) => {
    const [decoded, setDecoded] = useState<{ source: string; url?: string }>();
    const prepared = decoded?.source === source ? decoded : undefined;
    const pending = !deferSource && (preferSource || warmSource) ? source : undefined;
    const original = preferSource ? prepared?.url : undefined;

    useEffect(() => {
      if (pending && !prepared) {
        const raw = svgResource(pending);
        if (raw) {
          return prepareSource(raw, () => setDecoded({ source: pending, url: raw }));
        }
      }
    }, [pending, prepared]);

    return (
      <div
        className="studio-ui-svg-object"
        data-svg-display={original ? 'source' : 'cached'}
        data-svg-preview-edge={original ? undefined : edge}
      >
        <img
          src={original ?? preview}
          alt={label || 'SVG 图解'}
          draggable={false}
          onError={() => {
            if (original && prepared) {
              setDecoded({ source: prepared.source });
            } else {
              onError(id, preview);
            }
          }}
        />
      </div>
    );
  },
);
