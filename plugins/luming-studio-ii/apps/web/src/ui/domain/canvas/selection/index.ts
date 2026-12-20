import { connectionHitRadius, hitConnection } from '../connectors/geometry.js';
import type { CanvasObject, CanvasObjectChange, CanvasPoint, CanvasRect } from '../contracts.js';
import { hitInk } from '../ink/geometry.js';
import type { ProjectedCanvasObject, SceneIndex } from '../scene/index.js';
import {
  createSceneIndex,
  isObjectLocked,
  projectedObjectBounds,
  projectObject,
  queryScene,
} from '../scene/index.js';
import { containsPoint, rectsIntersect } from '../viewport/index.js';
import { crossesSectionEdge, hitsSectionEdge, withinSection } from './geometry.js';

export function sameIds(previous: readonly string[] | undefined, next: readonly string[]) {
  return previous?.length === next.length && previous.every((id, index) => id === next[index]);
}

export function canvasHitBounds(point: CanvasPoint, zoom: number): CanvasRect {
  const radius = connectionHitRadius(zoom);

  return {
    x: point.x - radius,
    y: point.y - radius,
    width: radius * 2,
    height: radius * 2,
  };
}

function hitsObject(
  { object, geometry, connectorRoute, geometryExtension }: ProjectedCanvasObject,
  point: CanvasPoint,
  zoom: number,
) {
  if (geometryExtension?.hitTest) {
    return geometryExtension.hitTest({ object, geometry, point, zoom });
  }
  if (object.kind === 'ink') {
    return hitInk(object.ink, geometry, point, zoom);
  }
  if (object.kind === 'connector') {
    return connectorRoute !== undefined && hitConnection(connectorRoute, point, zoom);
  }
  if (object.kind === 'section' && object.transparent) {
    return hitsSectionEdge(point, geometry, zoom);
  }

  return containsPoint(point, geometry);
}

export function hitTest(
  objects: readonly ProjectedCanvasObject[],
  point: CanvasPoint,
  zoom = 1,
): string | undefined {
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    const entry = objects[index];
    if (entry && hitsObject(entry, point, zoom)) {
      return entry.object.id;
    }
  }

  return undefined;
}

export function hitTestScene(
  index: SceneIndex,
  point: CanvasPoint,
  zoom: number,
  changes: ReadonlyMap<string, CanvasObjectChange>,
) {
  return hitTest(queryScene(index, canvasHitBounds(point, zoom), changes), point, zoom);
}

function marqueeHits(entry: ProjectedCanvasObject, rect: CanvasRect) {
  const { object, geometry } = entry;
  if (object.kind === 'connector' || !rectsIntersect(projectedObjectBounds(entry), rect)) {
    return false;
  }
  if (object.kind === 'section' && object.transparent) {
    return crossesSectionEdge(geometry, rect);
  }

  return true;
}

export function marqueeSelection(
  objects: readonly ProjectedCanvasObject[],
  rect: CanvasRect,
  initialSelection?: readonly string[],
): readonly string[] {
  const selected = new Set(initialSelection);
  for (const entry of objects) {
    if (marqueeHits(entry, rect)) {
      selected.add(entry.object.id);
    }
  }

  return [...selected];
}

export function selectObject(
  selection: readonly string[],
  id: string,
  toggle: boolean,
  index?: SceneIndex,
): readonly string[] {
  const groupId = index?.get(id)?.groupId;
  const members = groupId === undefined ? [id] : (index?.groupMembers(groupId) ?? [id]);
  if (!toggle) {
    return members;
  }

  const selected = new Set(selection);
  const remove = selected.has(id);
  for (const member of members) {
    if (remove) {
      selected.delete(member);
    } else {
      selected.add(member);
    }
  }

  return [...selected];
}

export function expandMoveIds(
  index: SceneIndex,
  selection: readonly string[],
  changes: ReadonlyMap<string, CanvasObjectChange> = new Map(),
): readonly string[] {
  return expandIds(index, selection, changes, 'none');
}

export function expandCanvasSelection(
  objects: readonly CanvasObject[],
  ids: readonly string[],
  scope: 'move' | 'copy' = 'move',
): readonly string[] {
  return expandIds(createSceneIndex(objects), ids, new Map(), scope === 'copy' ? 'direct' : 'none');
}

export function expandSelectionIds(
  index: SceneIndex,
  selection: readonly string[],
  changes: ReadonlyMap<string, CanvasObjectChange> = new Map(),
): readonly string[] {
  return expandIds(index, selection, changes, 'all');
}

function expandIds(
  index: SceneIndex,
  selection: readonly string[],
  changes: ReadonlyMap<string, CanvasObjectChange>,
  locked: 'none' | 'direct' | 'all',
): readonly string[] {
  const pending = new Set(selection);
  const direct = locked === 'direct' ? new Set(selection) : undefined;
  const seenGroups = new Set<string>();
  const included: string[] = [];
  let allQueued = false;
  for (const id of pending) {
    const entry = projectObject(index, changes, id);
    const includeLocked = locked === 'all' || direct?.has(id);
    if (!entry || (!includeLocked && isObjectLocked(index, id))) {
      continue;
    }

    included.push(id);
    addIds(index.childrenOf(id));
    const { groupId, kind } = entry.object;
    if (groupId !== undefined && !seenGroups.has(groupId)) {
      seenGroups.add(groupId);
      addIds(index.groupMembers(groupId));
    }
    if (kind !== 'section' || allQueued) {
      continue;
    }

    if (pending.size >= index.objectIds.length && index.objectIds.every((id) => pending.has(id))) {
      allQueued = true;
      continue;
    }

    for (const candidate of queryScene(index, projectedObjectBounds(entry), changes)) {
      if (!pending.has(candidate.object.id) && withinSection(candidate, entry.geometry)) {
        pending.add(candidate.object.id);
      }
    }
  }

  return included;

  function addIds(ids: readonly string[]) {
    for (const id of ids) {
      pending.add(id);
    }
  }
}
