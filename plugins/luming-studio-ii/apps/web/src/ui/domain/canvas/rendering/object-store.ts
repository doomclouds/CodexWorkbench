import { useMemo, useState } from 'react';
import type { CanvasObject, CanvasObjectPayload } from '../contracts.js';
import type { ProjectedCanvasObject } from '../scene/index.js';

interface ObjectSnapshot {
  readonly preview?: ProjectedCanvasObject;
  readonly payload?: CanvasObjectPayload;
  readonly zoom?: number;
}

interface LayerUpdate {
  readonly original: CanvasObject;
  readonly entry: ProjectedCanvasObject;
}

interface ObjectSources {
  readonly updates?: ReadonlyMap<string, LayerUpdate>;
  readonly previews?: ReadonlyMap<string, ProjectedCanvasObject>;
  readonly payloads?: ReadonlyMap<string, CanvasObjectPayload>;
  readonly zooms?: ReadonlyMap<string, number>;
}

type ObjectLayer = readonly ProjectedCanvasObject[];

function sameProjection(previous?: ProjectedCanvasObject, next?: ProjectedCanvasObject) {
  if (!previous || !next) {
    return previous === next;
  }

  return (
    previous.object === next.object &&
    previous.geometry === next.geometry &&
    previous.connectorRoute === next.connectorRoute
  );
}

function changedObjects(base: ObjectLayer, objects: ObjectLayer) {
  if (base.length !== objects.length) {
    return;
  }

  const updates = new Map<string, LayerUpdate>();
  for (const [position, entry] of objects.entries()) {
    const previous = base[position]!;
    const { object } = entry;
    const before = previous.object;
    if (sameProjection(previous, entry)) {
      continue;
    }

    const replaced = object.id !== before.id || object.kind !== before.kind;
    const accessChanged = object.locked !== before.locked || object.parentId !== before.parentId;
    const needsLayer = object.kind === 'section' || object.kind === 'ink';
    if (replaced || accessChanged || needsLayer) {
      return;
    }

    updates.set(object.id, { original: before, entry });
    if (updates.size * 2 > objects.length) {
      return;
    }
  }

  return updates;
}

export function useObjectLayer(objects: ObjectLayer, raster: boolean) {
  const [base, setBase] = useState(objects);
  const updates = useMemo(
    () => (raster || base === objects ? undefined : changedObjects(base, objects)),
    [base, objects, raster],
  );

  if (!updates && base !== objects) {
    setBase(objects);
  }

  return { layer: updates ? base : objects, updates };
}

function collectChanges<Value>(
  changed: Set<string>,
  previous?: ReadonlyMap<string, Value>,
  next?: ReadonlyMap<string, Value>,
) {
  if (previous === next) {
    return;
  }

  for (const [id, value] of next ?? []) {
    if (previous?.get(id) !== value) {
      changed.add(id);
    }
  }
  for (const id of previous?.keys() ?? []) {
    if (!next?.has(id)) {
      changed.add(id);
    }
  }
}

export type CanvasObjectStore = ReturnType<typeof createCanvasObjectStore>;

export function createCanvasObjectStore(initial: ObjectSources) {
  let current = initial;
  const listeners = new Map<string, Set<() => void>>();

  function forObject(id: string, original: CanvasObject) {
    let snapshot: ObjectSnapshot = {};
    function read() {
      const update = current.updates?.get(id);
      const preview =
        current.previews?.get(id) ?? (update?.original === original ? update.entry : undefined);
      const payload = current.payloads?.get(id);
      const zoom = current.zooms?.get(id);
      if (
        !sameProjection(snapshot.preview, preview) ||
        snapshot.payload !== payload ||
        snapshot.zoom !== zoom
      ) {
        snapshot = { preview, payload, zoom };
      }

      return snapshot;
    }

    function subscribe(listener: () => void) {
      const subscribers = listeners.get(id) ?? new Set();
      subscribers.add(listener);
      listeners.set(id, subscribers);

      return () => {
        subscribers.delete(listener);
        if (subscribers.size === 0) {
          listeners.delete(id);
        }
      };
    }

    return { read, subscribe };
  }

  function update(next: ObjectSources) {
    const changed = new Set<string>();
    collectChanges(changed, current.updates, next.updates);
    collectChanges(changed, current.previews, next.previews);
    collectChanges(changed, current.payloads, next.payloads);
    collectChanges(changed, current.zooms, next.zooms);
    current = next;
    for (const id of changed) {
      listeners.get(id)?.forEach((notify) => notify());
    }
  }

  return { forObject, update };
}
