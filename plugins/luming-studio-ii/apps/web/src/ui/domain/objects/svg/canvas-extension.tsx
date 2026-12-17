import { useContext } from 'react';
import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import { CachedSvgObject } from './CachedSvgObject.js';
import { SvgObject } from './SvgObject.js';
import {
  selectSvgPreview,
  svgDisplayEdge,
  SvgPreviewDisplay,
  svgPreviewEdge,
  svgSourceDisplayEdge,
  svgSourceWarmupEdge,
} from './preview-display.js';

function SvgCanvasView({ id, object, geometry, payload }: CanvasObjectViewProps) {
  const display = useContext(SvgPreviewDisplay);
  const value = payload?.value;
  const raw = value && typeof value === 'object' && 'source' in value ? value.source : undefined;
  const source = typeof raw === 'string' ? raw : undefined;
  if (display && id) {
    const size = svgDisplayEdge(geometry.width, geometry.height, display.zoom);
    const edge = svgPreviewEdge(size);
    const preview = selectSvgPreview(display.images.get(id), edge);
    if (preview) {
      const selected = display.selectedId === id;
      const showDetails = display.presenting || size >= svgSourceDisplayEdge;
      const previewMissing = preview.edge < edge && display.unavailable.get(id)?.has(edge) === true;
      const preferSource = selected || showDetails || previewMissing;
      const warmSource = size >= svgSourceWarmupEdge;
      const needsSource = preferSource || warmSource || preview.replaceWithSource;

      return (
        <CachedSvgObject
          id={id}
          label={object.label}
          preview={preview.url}
          edge={preview.edge}
          source={source}
          preferSource={preferSource}
          replacePreview={preview.replaceWithSource}
          warmSource={warmSource}
          deferSource={display.zooming && !selected && Boolean(source && needsSource)}
          onError={display.onError}
        />
      );
    }
  }

  return <SvgObject source={source} label={object.label} />;
}

export const svgExtension = {
  kind: 'svg',
  capabilities: {
    content: 'native',
    editOnlyWhenSelected: true,
    rendersMultiSelection: false,
    move: true,
    resize: true,
    rotate: true,
    connect: true,
  },
  placement: { kind: 'svg', label: 'SVG 图解', width: 1280, height: 720 },
  View: SvgCanvasView,
} satisfies CanvasObjectExtension;
