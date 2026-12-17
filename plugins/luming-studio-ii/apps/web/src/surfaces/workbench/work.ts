import { FileCode2, FileText, Share2, Table2 } from 'lucide-react';
import type { PointerEvent } from 'react';
import { catalogWorkLabels, type CatalogWork } from '../../data/catalog/index.js';

export interface EditorModules {
  readonly workbook: () => void;
  readonly document: (withText: boolean) => void;
}

export function editorPress(work: CatalogWork, modules?: EditorModules) {
  if (!modules || (work.kind !== 'document' && work.kind !== 'workbook')) {
    return;
  }

  return (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || event.pointerType !== 'mouse') {
      return;
    }

    if (work.kind === 'workbook') {
      const button = event.currentTarget;
      requestAnimationFrame(() => {
        if (button.matches(':active:hover')) {
          modules.workbook();
        }
      });
    } else {
      const lines = work.documentEntry.preview?.lines;
      modules.document(lines?.some((line) => line.kind === 'text') ?? false);
    }
  };
}

export const workKindIcons = {
  board: Share2,
  htmlPage: FileCode2,
  workbook: Table2,
  document: FileText,
};

type CreateWork = (folderId?: string) => void;
export interface WorkCreators {
  readonly board: CreateWork;
  readonly htmlPage?: CreateWork;
  readonly workbook?: CreateWork;
  readonly document?: CreateWork;
}

export function creationOptions(creators: WorkCreators, folderId?: string) {
  const kinds = ['board', 'document', 'workbook', 'htmlPage'] as const;

  return kinds.flatMap((kind) => {
    const create = creators[kind];
    if (!create) {
      return [];
    }

    const title = catalogWorkLabels[kind];
    const label = kind === 'htmlPage' ? '新建 ' + title : '新建' + title;
    return [{ kind, title, label, Icon: workKindIcons[kind], create: () => create(folderId) }];
  });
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
