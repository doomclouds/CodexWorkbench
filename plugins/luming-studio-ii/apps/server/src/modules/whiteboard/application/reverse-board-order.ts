import { sameReversalValue } from './reverse-board-fields.js';

interface OrderChange {
  readonly current: readonly string[];
  readonly desired: readonly string[];
  readonly expected?: readonly string[];
  readonly existing: ReadonlySet<string>;
}

function reverseExplicitOrder({ current, desired, expected = [], existing }: OrderChange) {
  const originallyPresent = new Set(expected);
  const live = new Set(current);
  const actual = current.filter((id) => originallyPresent.has(id));
  if (
    !sameReversalValue(
      actual,
      expected.filter((id) => live.has(id)),
    )
  ) {
    return undefined;
  }

  const replacement = desired.filter((id) => live.has(id) && existing.has(id));
  const sequence = replacement.values();
  const order: string[] = [];
  for (const id of current) {
    if (originallyPresent.has(id)) {
      const next = sequence.next().value;
      if (next !== undefined) {
        order.push(next);
      }
    } else if (existing.has(id)) {
      order.push(id);
    }
  }

  return reinsertRestoredObjects({ current: [...order, ...sequence], desired, existing });
}

function reinsertRestoredObjects({ current, desired, existing }: OrderChange) {
  return restoreMissingLayers(
    current.filter((id) => existing.has(id)),
    desired.filter((id) => existing.has(id)),
    (id) => id,
  );
}

export function restoreMissingLayers<T>(
  current: readonly T[],
  desired: readonly T[],
  key: (item: T) => string,
): T[] {
  const live = new Set(current.map(key));
  const restored = new Map<string | undefined, T[]>();
  let anchor: string | undefined;
  for (const item of desired) {
    const id = key(item);
    if (live.has(id)) {
      anchor = id;
      continue;
    }

    const related = restored.get(anchor) ?? [];
    related.push(item);
    restored.set(anchor, related);
  }

  const result = restored.get(undefined) ?? [];
  for (const item of current) {
    result.push(item, ...(restored.get(key(item)) ?? []));
  }

  return result;
}

export function planReverseOrder(change: OrderChange) {
  return change.expected ? reverseExplicitOrder(change) : reinsertRestoredObjects(change);
}
