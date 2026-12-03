import { memo, useEffect, useMemo, useState } from 'react';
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
    onError,
  }: CachedSvgObjectProps) => {
    const raw = useMemo(
      () => (preferSource || warmSource ? svgResource(source) : undefined),
      [preferSource, source, warmSource],
    );
    const [decoded, setDecoded] = useState<string>();
    const useSource = preferSource && Boolean(raw && decoded === raw);

    useEffect(() => (raw ? prepareSource(raw, () => setDecoded(raw)) : undefined), [raw]);

    return (
      <div
        className="studio-ui-svg-object"
        data-svg-display={useSource ? 'source' : 'cached'}
        data-svg-preview-edge={useSource ? undefined : edge}
      >
        <img
          src={useSource ? raw : preview}
          alt={label || 'SVG 图解'}
          draggable={false}
          onError={() => {
            if (useSource) {
              setDecoded(undefined);
            } else {
              onError(id, preview);
            }
          }}
        />
      </div>
    );
  },
);
