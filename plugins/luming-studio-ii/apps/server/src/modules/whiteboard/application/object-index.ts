interface Identified {
  readonly objectId: string;
}

export function objectIds(items: readonly Identified[]): string[] {
  return items.map(({ objectId }) => objectId);
}

export function byObjectId<T extends Identified>(items: readonly T[]) {
  return new Map(items.map((item) => [item.objectId, item]));
}

export function byRelationId<T extends { readonly parentId?: string; readonly groupId?: string }>(
  items: readonly T[],
  field: 'parentId' | 'groupId',
) {
  const related = new Map<string, T[]>();
  for (const item of items) {
    const id = item[field];
    if (id === undefined) {
      continue;
    }

    const entries = related.get(id);
    if (entries) {
      entries.push(item);
    } else {
      related.set(id, [item]);
    }
  }

  return related;
}
