interface Identified {
  readonly objectId: string;
}

export function objectIds(items: readonly Identified[]): string[] {
  return items.map(({ objectId }) => objectId);
}

export function byObjectId<T extends Identified>(items: readonly T[]) {
  return new Map(items.map((item) => [item.objectId, item]));
}
