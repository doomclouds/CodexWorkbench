import type { DocumentBlock } from '../../data/documents/index.js';

type Blocks = readonly DocumentBlock[];
type Task = Extract<DocumentBlock, { readonly kind: 'task' }>;

function removeBlockReferences(block: DocumentBlock, removed: string): DocumentBlock {
  if (block.kind !== 'task') {
    return block;
  }

  const { relatedBlockIds, dependsOn } = block;
  if (!relatedBlockIds?.includes(removed) && !dependsOn?.includes(removed)) {
    return block;
  }

  return {
    ...block,
    ...(relatedBlockIds && { relatedBlockIds: relatedBlockIds.filter((id) => id !== removed) }),
    ...(dependsOn && { dependsOn: dependsOn.filter((id) => id !== removed) }),
  };
}

export interface BlockDeletion {
  readonly block: DocumentBlock;
  readonly earlier: readonly string[];
  readonly later: readonly string[];
  readonly references: readonly { before: Task; after: Task }[];
}

export function deleteDocumentBlock(blocks: Blocks, id: string) {
  return blocks.filter((block) => block.id !== id).map((block) => removeBlockReferences(block, id));
}

export function captureBlockDeletion(blocks: Blocks, id: string): BlockDeletion | undefined {
  const index = blocks.findIndex((block) => block.id === id);
  const block = blocks[index];
  if (!block) {
    return;
  }

  const references = [];
  for (const item of blocks) {
    if (item.kind !== 'task' || item.id === id) {
      continue;
    }

    const after = removeBlockReferences(item, id);
    if (after !== item && after.kind === 'task') {
      references.push({ before: item, after });
    }
  }

  return {
    block,
    earlier: blocks
      .slice(0, index)
      .map((item) => item.id)
      .reverse(),
    later: blocks.slice(index + 1).map((item) => item.id),
    references,
  };
}

function sameList(a?: readonly string[], b?: readonly string[]) {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.length === b.length &&
      a.every((id, index) => id === b[index]))
  );
}

export function restoreBlockDeletion(blocks: Blocks, deletion: BlockDeletion): Blocks | undefined {
  const { block, references, earlier, later } = deletion;
  if (blocks.some((current) => current.id === block.id)) {
    return;
  }

  const restored = blocks.map((current) => {
    const change = references.find(({ before }) => before.id === current.id);
    if (!change || current.kind !== 'task') {
      return current;
    }

    const { before, after } = change;
    const result = { ...current };
    for (const field of ['dependsOn', 'relatedBlockIds'] as const) {
      if (before[field] !== after[field]) {
        if (!sameList(current[field], after[field])) {
          return undefined;
        }

        Object.assign(result, { [field]: before[field] });
      }
    }
    return result;
  });

  if (restored.some((item) => item === undefined)) {
    return;
  }

  const next = restored as DocumentBlock[];
  const previousId = earlier.find((id) => blocks.some((item) => item.id === id));
  const followingId = later.find((id) => blocks.some((item) => item.id === id));
  let insertion = next.length;
  if (followingId) {
    insertion = blocks.findIndex((item) => item.id === followingId);
  } else if (previousId) {
    insertion = blocks.findIndex((item) => item.id === previousId) + 1;
  }
  next.splice(insertion, 0, block);
  return next;
}
