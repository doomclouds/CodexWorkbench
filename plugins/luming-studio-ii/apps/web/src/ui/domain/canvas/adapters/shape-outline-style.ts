import type { CanvasObjectDraft } from '../contracts.js';

type ShapeAppearance = Pick<
  CanvasObjectDraft,
  'fill' | 'stroke' | 'strokeWidth' | 'dashed' | 'hollow'
>;

const transparentStroke = /^(?:transparent|#[\da-f]{3}0|#[\da-f]{6}00)$/iu;
export const defaultShapeStrokeWidth = 1.4;

export function hasDefaultShapeOutline({
  fill,
  stroke,
  strokeWidth,
  dashed,
  hollow,
}: ShapeAppearance) {
  return (
    fill?.toLowerCase() === '#efefef' &&
    transparentStroke.test(stroke ?? '') &&
    (strokeWidth ?? defaultShapeStrokeWidth) > 0 &&
    !dashed &&
    !hollow
  );
}

export function defaultShapeOutlineWidth(zoom: number) {
  return Math.max(defaultShapeStrokeWidth, 1 / zoom);
}
