import type { BoardObject } from '../domain/index.js';

export function geometryLocked(
  object: BoardObject | undefined,
  lookup: (id: string) => BoardObject | undefined,
  unlocking?: ReadonlySet<string>,
): boolean {
  const visited = new Set<string>();
  let current = object;
  while (current) {
    const remainsLocked = current.locked && !unlocking?.has(current.objectId);
    if (remainsLocked || visited.has(current.objectId)) {
      return true;
    }

    visited.add(current.objectId);
    current = current.parentId === undefined ? undefined : lookup(current.parentId);
  }

  return false;
}
