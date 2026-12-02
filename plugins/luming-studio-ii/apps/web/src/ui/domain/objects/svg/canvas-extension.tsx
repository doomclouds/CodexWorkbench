import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import { SvgObject } from './SvgObject.js';

function SvgCanvasView({ object, payload }: CanvasObjectViewProps) {
  const value = payload?.value;
  const source = value && typeof value === 'object' && 'source' in value ? value.source : undefined;

  return (
    <SvgObject source={typeof source === 'string' ? source : undefined} label={object.label} />
  );
}

export const svgExtension = {
  kind: 'svg',
  capabilities: { content: 'native', move: true, resize: true, rotate: true, connect: true },
  placement: { kind: 'svg', label: 'SVG 图解', width: 1280, height: 720 },
  View: SvgCanvasView,
} satisfies CanvasObjectExtension;
