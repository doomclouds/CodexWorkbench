import type { CanvasFrame } from './canvas-frame.js';
import { placementFromPort } from './canvas-adjacent.js';
import {
  connectionTarget,
  connectorDraft,
  inkFrame,
  placementDraft,
  resolveCanvasConnection,
} from './canvas-creation.js';
import type { CanvasProjection, InkGesture } from './canvas-creation.js';
import { snapObjectMove } from './canvas-move-snapping.js';
import { rotateConnection } from './connectors/geometry.js';
import type {
  CanvasConnection,
  CanvasConnectionEndpoint,
  CanvasObject,
  CanvasObjectChange,
  CanvasPenStyle,
  CanvasPlacement,
  CanvasPoint,
  CanvasTool,
  CanvasViewport,
} from './contracts.js';
import { previewTransform } from './gestures/index.js';
import type { TransformGesture, TransformModifiers } from './gestures/index.js';
import { snapInkPoint } from './ink/geometry.js';
import { changeGeometry, projectObject } from './scene/index.js';
import { panViewport, screenToBoard } from './viewport/index.js';
import type { CanvasViewportSize } from './viewport/index.js';

interface PlacementGesture {
  kind: 'place';
  interactionId: string;
  placement: CanvasPlacement;
}

interface ConnectionGesture {
  kind: 'create-connection';
  interactionId: string;
  start: CanvasConnectionEndpoint;
  style?: CanvasPenStyle;
  sourceVersion?: number;
  clickOnly?: boolean;
}

interface EndpointGesture {
  kind: 'edit-connection';
  interactionId: string;
  target: Extract<CanvasObject, { kind: 'connector' }>;
  handle: 'start' | 'end' | number;
  bends?: readonly CanvasPoint[];
}

interface TransformAction {
  kind: 'transform';
  transform: TransformGesture;
  duplicate: boolean;
}

export type PointerAction =
  | { kind: 'pan'; reported?: boolean }
  | { kind: 'marquee'; selection: readonly string[] }
  | TransformAction
  | PlacementGesture
  | InkGesture
  | ConnectionGesture
  | EndpointGesture;

export interface PointerSession {
  pointerId: number;
  pointerType: string;
  origin: CanvasPoint;
  start: CanvasPoint;
  viewport: CanvasViewport;
  tool: CanvasTool;
  action: PointerAction;
}

interface FrameProjection extends CanvasProjection {
  size: CanvasViewportSize;
}

const dragThreshold = 4;
const mousePreviewThreshold = 2;
const moveThreshold = 5;
const placementThreshold = 5;

function offset(start: CanvasPoint, end: CanvasPoint) {
  return { x: end.x - start.x, y: end.y - start.y };
}

function distance(start: CanvasPoint, end: CanvasPoint) {
  return Math.hypot(end.x - start.x, end.y - start.y);
}

function dragThresholdFor(action: PointerAction) {
  const moving = action.kind === 'transform' && action.transform.kind === 'move';

  return moving ? moveThreshold : dragThreshold;
}

function canPreviewMove(action: PointerAction, pointerType: string): action is TransformAction {
  if (pointerType !== 'mouse' || action.kind !== 'transform') {
    return false;
  }

  return action.transform.kind === 'move' && !action.duplicate;
}

function marqueeBetween(start: CanvasPoint, end: CanvasPoint) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

function rotationChanges(changes: readonly CanvasObjectChange[], view: FrameProjection) {
  if (!changes.some(({ id }) => view.index.get(id)?.kind === 'connector')) {
    return changes;
  }

  const pending = new Map(view.pending);
  for (const change of changes) {
    pending.set(change.id, change);
  }
  const next = { ...view, pending };

  return changes.map((change) => {
    const current = projectObject(view.index, view.pending, change.id);
    if (current?.object.kind !== 'connector' || !current.connectorRoute) {
      return change;
    }

    const connection = rotateConnection(
      current.object.connection,
      current.geometry,
      change.geometry,
      current.connectorRoute.points,
    );
    const { geometry } = resolveCanvasConnection(connection, next);
    return {
      ...change,
      connection,
      geometry: { ...geometry, rotation: current.object.geometry.rotation },
    };
  });
}

function transformFrame(
  action: TransformAction,
  point: CanvasPoint,
  viewport: CanvasViewport,
  modifiers: TransformModifiers,
  view: FrameProjection,
  localOnly = false,
): CanvasFrame {
  const snap = localOnly ? undefined : snapObjectMove(action.transform, point, viewport, view);
  const aim = snap ? { x: point.x + snap.offset.x, y: point.y + snap.offset.y } : point;
  const intent = previewTransform(action.transform, aim, modifiers);
  if (!intent) {
    return { viewport };
  }

  const changes =
    intent.kind === 'rotate'
      ? rotationChanges(intent.changes, view)
      : intent.changes.map((change) => changeGeometry(change, intent, view.index));

  if (localOnly && intent.kind === 'move') {
    return { viewport, localMove: { ...intent, changes } };
  }

  if (action.duplicate && intent.kind === 'move') {
    const { interactionId, delta } = intent;

    return {
      viewport,
      guides: snap?.guides,
      draft: { kind: 'duplicate', interactionId, delta, sources: changes },
    };
  }

  return { viewport, guides: snap?.guides, preview: { ...intent, changes } };
}

function connectionFrame(
  action: ConnectionGesture,
  point: CanvasPoint,
  viewport: CanvasViewport,
  modifiers: TransformModifiers,
  view: FrameProjection,
): CanvasFrame {
  const { start, interactionId } = action;
  const { endpoint, ports, activePort } = connectionTarget(
    point,
    viewport.zoom,
    view,
    start.attachment?.objectId,
  );
  const end =
    modifiers.shiftKey && !endpoint.attachment
      ? { point: snapInkPoint(start.point, point) }
      : endpoint;

  return {
    viewport,
    ports,
    activePort,
    draft: {
      kind: 'create',
      interactionId,
      object: connectorDraft({ start, end }, view, action.style),
    },
  };
}

function editConnectionFrame(
  { target, handle, bends, interactionId }: EndpointGesture,
  point: CanvasPoint,
  viewport: CanvasViewport,
  view: FrameProjection,
): CanvasFrame {
  const current = target.connection;
  const other = handle === 'start' ? current.end : current.start;
  const targetPort =
    typeof handle === 'string'
      ? connectionTarget(point, viewport.zoom, view, other.attachment?.objectId)
      : undefined;
  const connection: CanvasConnection =
    targetPort && typeof handle === 'string'
      ? { ...current, [handle]: targetPort.endpoint }
      : {
          ...current,
          relativeBends: undefined,
          bends: bends?.map((bend, index) => (index === handle ? point : bend)),
        };
  const change = {
    id: target.id,
    expectedVersion: target.version,
    geometry: resolveCanvasConnection(connection, view).geometry,
    connection,
  };

  return {
    viewport,
    ports: targetPort?.ports,
    activePort: targetPort?.activePort,
    preview: { kind: 'connect', interactionId, changes: [change] },
  };
}

export function gestureFrame(
  session: PointerSession,
  screen: CanvasPoint,
  modifiers: TransformModifiers,
  view: FrameProjection,
  final = false,
): CanvasFrame {
  const { action, start, viewport } = session;
  if (action.kind === 'pan') {
    return { viewport: panViewport(viewport, offset(start, screen)), panning: true };
  }
  if (action.kind === 'ink') {
    return inkFrame(action, viewport);
  }

  const point = screenToBoard(screen, viewport);
  const anchor = screenToBoard(start, viewport);
  const travel = distance(start, screen);
  if (action.kind === 'place') {
    const end = travel >= placementThreshold ? point : undefined;
    const object = placementDraft(action.placement, anchor, end, modifiers.shiftKey);

    return { viewport, draft: { kind: 'create', interactionId: action.interactionId, object } };
  }
  if (travel < dragThresholdFor(action)) {
    if (!final && travel >= mousePreviewThreshold && canPreviewMove(action, session.pointerType)) {
      return transformFrame(action, point, viewport, modifiers, view, true);
    }

    if (final && action.kind === 'create-connection' && action.sourceVersion !== undefined) {
      const from = action.start.attachment;
      if (from?.port) {
        return {
          viewport,
          draft: placementFromPort(
            view,
            from.objectId,
            from.port,
            action.interactionId,
            action.style,
          ),
        };
      }
    }

    return { viewport };
  }

  switch (action.kind) {
    case 'marquee':
      return { viewport, marquee: marqueeBetween(anchor, point) };
    case 'transform':
      return transformFrame(action, point, viewport, modifiers, view);
    case 'create-connection':
      return action.clickOnly
        ? { viewport }
        : connectionFrame(action, point, viewport, modifiers, view);
    case 'edit-connection':
      return editConnectionFrame(action, point, viewport, view);
  }
}
