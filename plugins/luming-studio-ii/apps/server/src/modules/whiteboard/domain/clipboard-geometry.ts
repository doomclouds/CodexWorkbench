import { exportConnector } from './vector-geometry/export-geometry.js';
import { geometryInWorld, hasValidConnectorGeometry } from './geometry-edits.js';
import type { BoardObject, ConnectorEndpoint, MoveDelta, Point } from './model.js';
import { translateObject } from './movement.js';

interface ObjectCopy {
  readonly ids: ReadonlyMap<string, string>;
  readonly groups: ReadonlyMap<string, string>;
  readonly delta: MoveDelta;
}

export interface DuplicateGeometryScope extends ObjectCopy {
  readonly kind: 'duplicate';
}

export interface ClipboardGeometryScope extends ObjectCopy {
  readonly kind: 'paste';
  readonly geometry: ReadonlyMap<string, BoardObject>;
  readonly attachableObjects: ReadonlySet<string>;
}

type CopyScope = DuplicateGeometryScope | ClipboardGeometryScope;

function copiedEndpoint(
  source: ConnectorEndpoint,
  translated: ConnectorEndpoint,
  resolved: Point | undefined,
  scope: CopyScope,
): ConnectorEndpoint {
  const { attachment } = source;
  if (!attachment) {
    return translated;
  }

  const copy = scope.ids.get(attachment.objectId);
  const base = resolved ?? source.point;
  const point = { x: base.x + scope.delta.dx, y: base.y + scope.delta.dy };
  if (copy !== undefined) {
    return { point, attachment: { ...attachment, objectId: copy } };
  }

  const keep = scope.kind === 'duplicate' || scope.attachableObjects.has(attachment.objectId);

  return keep ? source : { point };
}

export function copyBoardObject(
  source: BoardObject,
  objectId: string,
  scope: CopyScope,
): BoardObject | undefined {
  const moved = translateObject({ ...source, geometryVersion: 0n }, scope.delta);
  if (!moved || !geometryInWorld(moved.geometry)) {
    return undefined;
  }

  const copy: BoardObject = {
    ...moved,
    objectId,
    geometryVersion: 0n,
    payloadVersion: source.payloadVersion === undefined ? undefined : 0n,
    groupId: source.groupId === undefined ? undefined : scope.groups.get(source.groupId),
    parentId: source.parentId === undefined ? undefined : scope.ids.get(source.parentId),
  };
  const { detail } = moved;
  if (source.detail?.kind !== 'connector' || detail?.kind !== 'connector') {
    return copy;
  }

  const connector =
    scope.kind === 'paste' ? exportConnector(source.detail, scope.geometry) : undefined;
  const start = copiedEndpoint(source.detail.start, detail.start, connector?.points[0], scope);
  const end = copiedEndpoint(source.detail.end, detail.end, connector?.points.at(-1), scope);
  const next = { ...detail, start, end };

  return hasValidConnectorGeometry(next) ? { ...copy, detail: next } : undefined;
}
