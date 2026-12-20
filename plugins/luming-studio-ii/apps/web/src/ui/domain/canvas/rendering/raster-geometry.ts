import type { ResolvedConnection } from '../connectors/geometry.js';
import {
  connectionCircleRadius,
  connectionLineWidth,
  connectionPathData,
  connectorArrowPoints,
} from '../connectors/path.js';
import type { CanvasConnection, CanvasGeometry, CanvasShape } from '../contracts.js';
import type { ProjectedCanvasObject } from '../scene/index.js';
import {
  defaultShapeOutlineWidth,
  defaultShapeStrokeWidth,
  hasDefaultShapeOutline,
} from '../adapters/shape-outline-style.js';

export type RasterPalette = {
  fill: string;
  stroke: string;
  outline: string;
  connector: string;
  surface: string;
};

const rasterShapes = ['rounded', 'rect', 'ellipse', 'diamond'] as const;

type RasterShape = (typeof rasterShapes)[number];

const supportedShapes = new Set<CanvasShape>(rasterShapes);
const literalColor = /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|transparent)$/iu;
const roundedCorner = 7;
const connectorOverviewZoom = 0.5;
const minimumConnectorPixels = 0.7;
const shapePaths = new WeakMap<ProjectedCanvasObject, Path2D>();
const connectorPaths = new WeakMap<ProjectedCanvasObject, ConnectorPaint>();

function supportsColor(color: string | undefined) {
  return color === undefined || literalColor.test(color);
}

function isRasterShape(shape: CanvasShape): shape is RasterShape {
  return supportedShapes.has(shape);
}

function supportsGeometry({ x, y, width, height, rotation }: CanvasGeometry) {
  const finitePosition = Number.isFinite(x) && Number.isFinite(y);
  const finiteDimensions = Number.isFinite(width) && Number.isFinite(height);
  const supportedDimensions = finiteDimensions && width > 0 && height > 0;

  return rotation === 0 && finitePosition && supportedDimensions;
}

function supportsConnector(geometry: CanvasGeometry, route: ResolvedConnection | undefined) {
  if (!route) {
    return false;
  }

  const { x, y, width, height } = geometry;
  const positionMatches = route.geometry.x === x && route.geometry.y === y;
  const dimensionsMatch = route.geometry.width === width && route.geometry.height === height;
  const sameGeometry = positionMatches && dimensionsMatch;
  const validStroke = Number.isFinite(route.strokeWidth) && route.strokeWidth > 0;
  const validPoints =
    route.points.length > 1 &&
    route.points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));

  return sameGeometry && validStroke && validPoints;
}

export function canRasterizeGeometry(entry: ProjectedCanvasObject): boolean {
  const { object, geometry, connectorRoute, geometryExtension } = entry;
  const supportedStroke = !object.dashed && supportsColor(object.stroke);
  if (geometryExtension || !supportedStroke || !supportsGeometry(geometry)) {
    return false;
  }

  if (object.kind === 'shape') {
    const strokeWidth = object.strokeWidth ?? defaultShapeStrokeWidth;
    const validStroke = Number.isFinite(strokeWidth) && strokeWidth >= 0;

    return isRasterShape(object.shape ?? 'rounded') && supportsColor(object.fill) && validStroke;
  }

  return object.kind === 'connector' && supportsConnector(geometry, connectorRoute);
}

function shapePath(entry: ProjectedCanvasObject, shape: RasterShape) {
  const cached = shapePaths.get(entry);
  if (cached) {
    return cached;
  }

  const { x, y, width, height } = entry.geometry;
  const path = new Path2D();
  switch (shape) {
    case 'ellipse':
      path.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
      break;
    case 'diamond':
      path.moveTo(x + width / 2, y);
      path.lineTo(x + width, y + height / 2);
      path.lineTo(x + width / 2, y + height);
      path.lineTo(x, y + height / 2);
      path.closePath();
      break;
    case 'rect':
      path.rect(x, y, width, height);
      break;
    case 'rounded':
      path.roundRect(x, y, width, height, {
        x: Math.min(roundedCorner, width / 2),
        y: Math.min(roundedCorner, height / 2),
      });
      break;
  }
  shapePaths.set(entry, path);

  return path;
}

interface HeadPaint {
  readonly path: Path2D;
  readonly circle: boolean;
}

interface ConnectorPaint {
  readonly line: Path2D;
  readonly heads: readonly HeadPaint[];
}

function connectorHead(
  route: ResolvedConnection,
  head: NonNullable<CanvasConnection['startHead']>,
  atStart: boolean,
) {
  if (head === 'none') {
    return;
  }

  const { points, strokeWidth } = route;
  const tip = atStart ? points[0] : points.at(-1);
  if (!tip) {
    return;
  }

  const path = new Path2D();
  if (head === 'circle') {
    const radius = (connectionCircleRadius * strokeWidth) / connectionLineWidth;
    path.arc(tip.x, tip.y, radius, 0, Math.PI * 2);

    return { path, circle: true };
  }

  const arrow = connectorArrowPoints(points, atStart, strokeWidth);
  if (!arrow) {
    return;
  }

  path.moveTo(arrow[0].x, arrow[0].y);
  path.lineTo(arrow[1].x, arrow[1].y);
  path.lineTo(arrow[2].x, arrow[2].y);

  return { path, circle: false };
}

function connectorPaint(
  entry: ProjectedCanvasObject,
  route: ResolvedConnection,
  connection: CanvasConnection,
) {
  const cached = connectorPaths.get(entry);
  if (cached) {
    return cached;
  }

  const paint = {
    line: new Path2D(connectionPathData(route.points)),
    heads: [
      connectorHead(route, connection.startHead ?? 'none', true),
      connectorHead(route, connection.endHead ?? 'arrow', false),
    ].filter((head) => head !== undefined),
  };
  connectorPaths.set(entry, paint);

  return paint;
}

export function paintRasterGeometry(
  ctx: CanvasRenderingContext2D,
  entries: readonly ProjectedCanvasObject[],
  zoom: number,
  palette: RasterPalette,
): void {
  let fillColor: string | undefined;
  let strokeColor: string | undefined;
  let strokeWidth = 0;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 4;
  ctx.setLineDash([]);

  function fill(path: Path2D, color: string) {
    if (fillColor !== color) {
      ctx.fillStyle = color;
      fillColor = color;
    }
    ctx.fill(path);
  }

  function stroke(path: Path2D, color: string, width: number) {
    if (strokeColor !== color) {
      ctx.strokeStyle = color;
      strokeColor = color;
    }
    if (strokeWidth !== width) {
      ctx.lineWidth = width;
      strokeWidth = width;
    }
    ctx.stroke(path);
  }

  function drawConnector(
    entry: ProjectedCanvasObject,
    route: ResolvedConnection,
    connection: CanvasConnection,
    ink: string,
  ) {
    const { line, heads } = connectorPaint(entry, route, connection);
    const width = route.strokeWidth;
    const overview = zoom > 0 && zoom < connectorOverviewZoom;
    const visibleWidth = overview ? Math.max(width, minimumConnectorPixels / zoom) : width;
    const hasInk = ink !== 'transparent';
    ctx.lineCap = 'round';
    if (hasInk) {
      stroke(line, ink, visibleWidth);
    }
    ctx.lineJoin = 'round';
    for (const { path, circle } of heads) {
      if (circle) {
        fill(path, palette.surface);
      }
      if (hasInk) {
        stroke(path, ink, width);
      }
    }
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
  }

  for (const entry of entries) {
    const { object, connectorRoute } = entry;
    if (object.kind === 'shape') {
      const shape = object.shape ?? 'rounded';
      if (!isRasterShape(shape)) {
        continue;
      }

      const path = shapePath(entry, shape);
      const defaultOutline = hasDefaultShapeOutline(object);
      const width = defaultOutline
        ? defaultShapeOutlineWidth(zoom)
        : (object.strokeWidth ?? defaultShapeStrokeWidth);
      const ink = defaultOutline ? palette.outline : (object.stroke ?? palette.stroke);
      if (!object.hollow && object.fill !== 'transparent') {
        fill(path, object.fill ?? palette.fill);
      }
      if (width > 0 && ink !== 'transparent') {
        stroke(path, ink, width);
      }
    } else if (object.kind === 'connector' && connectorRoute) {
      drawConnector(entry, connectorRoute, object.connection, object.stroke ?? palette.connector);
    }
  }
  ctx.restore();
}
