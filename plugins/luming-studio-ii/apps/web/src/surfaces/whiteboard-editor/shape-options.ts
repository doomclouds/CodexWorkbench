import type { CanvasShape } from '../../ui/domain/canvas/index.js';

export const shapeOptions = [
  ['rounded', '圆角矩形'],
  ['rect', '矩形'],
  ['ellipse', '椭圆'],
  ['diamond', '菱形'],
  ['pill', '胶囊'],
  ['hexagon', '六边形'],
  ['parallelogram', '平行四边形'],
  ['database', '数据库'],
  ['queue', '队列'],
  ['document', '文档'],
  ['cloud', '云'],
  ['person', '人物'],
] as const satisfies readonly (readonly [CanvasShape, string])[];
