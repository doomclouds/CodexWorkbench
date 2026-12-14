import { memo, useEffect, useState } from 'react';
import { SvgObject, svgResource } from './SvgObject.js';

const maximumSourceLoads = 2;
const pendingSources = new Set<() => void>();
let loadingSources = 0;

function pumpSources() {
  if (loadingSources >= maximumSourceLoads) {
    return;
  }

  const start = pendingSources.values().next().value;
  if (start) {
    pendingSources.delete(start);
    start();
  }
}

function prepareSource(raw: string, settled: (loaded: boolean) => void) {
  let image: HTMLImageElement | undefined;
  function release() {
    const target = image;
    if (target) {
      image = undefined;
      target.onload = null;
      target.onerror = null;
      loadingSources--;
      pumpSources();
    }

    return target;
  }

  function finish(loaded: boolean) {
    if (release()) {
      settled(loaded);
    }
  }

  function waitForLoad(target: HTMLImageElement) {
    if (image !== target) {
      return;
    }

    if (target.complete) {
      finish(target.naturalWidth > 0);
    } else {
      target.onload = () => finish(true);
    }
  }

  function start() {
    const target = new Image();
    image = target;
    loadingSources++;
    target.onerror = () => finish(false);
    target.src = raw;
    if (typeof target.decode !== 'function') {
      waitForLoad(target);
      return;
    }

    void target.decode().then(
      () => finish(true),
      (error: unknown) => {
        if (error instanceof DOMException) {
          waitForLoad(target);
          return;
        }

        release();
        throw error;
      },
    );
  }

  pendingSources.add(start);
  pumpSources();

  return () => {
    pendingSources.delete(start);
    const target = release();
    if (target) {
      target.src = '';
    }
  };
}

interface CachedSvgObjectProps {
  readonly id: string;
  readonly label: string;
  readonly preview: string;
  readonly edge: number;
  readonly source?: string;
  readonly preferSource: boolean;
  readonly replacePreview?: boolean;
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
    replacePreview,
    warmSource,
    deferSource,
    onError,
  }: CachedSvgObjectProps) => {
    const [loaded, setLoaded] = useState<{ source: string; url?: string }>();
    const prepared = loaded?.source === source ? loaded : undefined;
    const useSource = preferSource || replacePreview;
    const pending = !deferSource && (useSource || warmSource) ? source : undefined;
    const original = useSource ? prepared?.url : undefined;

    useEffect(() => {
      if (pending && !prepared) {
        const raw = svgResource(pending);
        if (!raw) {
          if (replacePreview) {
            setLoaded({ source: pending });
          }

          return;
        }

        return prepareSource(raw, (ready) =>
          setLoaded({ source: pending, url: ready ? raw : undefined }),
        );
      }
    }, [pending, prepared, replacePreview]);

    const preparationFailed = prepared && !prepared.url;
    if (replacePreview && (!source || preparationFailed)) {
      return <SvgObject source={source} label={label} unavailable />;
    }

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
              setLoaded({ source: prepared.source });
            } else {
              onError(id, preview);
            }
          }}
        />
      </div>
    );
  },
);
