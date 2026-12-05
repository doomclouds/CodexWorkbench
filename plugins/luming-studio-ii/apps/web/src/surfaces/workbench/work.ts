import type { CatalogWork } from '../../data/catalog/index.js';

export function workKey(work: CatalogWork) {
  return work.kind === 'board' ? 'board:' + work.board.boardId : 'htmlPage:' + work.page.pageId;
}

export function ambiguousProjectNames(
  locations: readonly { readonly projectId?: string; readonly projectName?: string }[],
) {
  const first = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { projectName, projectId } of locations) {
    if (!projectName || !projectId) {
      continue;
    }

    const knownId = first.get(projectName);
    if (knownId && knownId !== projectId) {
      ambiguous.add(projectName);
    } else {
      first.set(projectName, projectId);
    }
  }

  return ambiguous;
}

export function projectDisplayName(
  projectName: string,
  projectId: string | undefined,
  ambiguous: ReadonlySet<string> | undefined,
) {
  return projectId && ambiguous?.has(projectName)
    ? projectName + ' · ' + projectId.slice(0, 8)
    : projectName;
}
