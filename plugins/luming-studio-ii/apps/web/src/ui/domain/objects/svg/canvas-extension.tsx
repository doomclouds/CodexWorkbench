import { useContext } from 'react';
import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import { CachedSvgObject } from './CachedSvgObject.js';
import { SvgObject } from './SvgObject.js';
import {
  largestSvgPreview,
  svgDisplayPixels,
  SvgPreviewDisplay,
  svgPreviewEdge,
  svgSourceWarmupEdge,
} from './preview-display.js';

function SvgCanvasView({ id, object, geometry, payload }: CanvasObjectViewProps) {
  const display = useContext(SvgPreviewDisplay);
  const value = payload?.value;
  const raw = value && typeof value === 'object' && 'source' in value ? value.source : undefined;
  const source = typeof raw === 'string' ? raw : undefined;
  if (display && id) {
    const pixels = svgDisplayPixels(geometry.width, geometry.height, display.zoom);
    const edge = svgPreviewEdge(pixels);
    const images = display.images.get(id);
    const preview = images?.find((image) => image.edge >= edge) ?? images?.at(-1);
    if (preview) {
      return (
        <CachedSvgObject
          id={id}
          label={object.label}
          preview={preview.url}
          edge={preview.edge}
          source={source}
          preferSource={
            display.selectedId === id ||
            pixels > largestSvgPreview ||
            (preview.edge < edge && display.unavailable.get(id)?.has(edge) === true)
          }
          warmSource={pixels > svgSourceWarmupEdge}
          onError={display.onError}
        />
      );
    }
  }

  return <SvgObject source={source} label={object.label} />;
}

export const svgExtension = {
  kind: 'svg',
  capabilities: { content: 'native', move: true, resize: true, rotate: true, connect: true },
  placement: { kind: 'svg', label: 'SVG 图解', width: 1280, height: 720 },
  View: SvgCanvasView,
} satisfies CanvasObjectExtension;
