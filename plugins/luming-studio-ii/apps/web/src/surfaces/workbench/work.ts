import { FileCode2, FileText, Share2, Table2 } from 'lucide-react';
import { catalogWorkKey, type CatalogWork } from '../../data/catalog/index.js';

export const workKindIcons = {
  board: Share2,
  htmlPage: FileCode2,
  workbook: Table2,
  document: FileText,
};

export function workKey(work: CatalogWork) {
  return catalogWorkKey(work);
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
