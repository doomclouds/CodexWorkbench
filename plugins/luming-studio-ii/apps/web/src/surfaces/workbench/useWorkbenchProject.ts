import { useEffect, useMemo, useReducer, useState } from 'react';
import type {
  CatalogDirectory,
  CatalogDirectorySnapshot,
  CatalogProject,
  CatalogProjectService,
  CatalogPurpose,
  CatalogTagFilter,
  CatalogWork,
} from '../../data/catalog/index.js';

export function shareProjectReads(service: CatalogProjectService): CatalogProjectService {
  type ProjectRead = {
    readonly controller: AbortController;
    readonly result: ReturnType<CatalogProjectService['resolve']>;
    readers: number;
  };
  const reads = new Map<string, ProjectRead>();

  return {
    ...service,
    async resolve(projectId, signal) {
      signal?.throwIfAborted();
      let read = reads.get(projectId);
      if (!read) {
        const controller = new AbortController();
        const result = service.resolve(projectId, controller.signal).finally(() => {
          if (reads.get(projectId) === read) {
            reads.delete(projectId);
          }
        });
        read = { controller, result, readers: 0 };
        reads.set(projectId, read);
      }
      const shared = read;
      shared.readers += 1;

      function cancel() {
        shared.readers -= 1;
        if (shared.readers === 0 && reads.get(projectId) === shared) {
          reads.delete(projectId);
          shared.controller.abort();
        }
      }

      signal?.addEventListener('abort', cancel, { once: true });
      try {
        return await shared.result;
      } finally {
        signal?.removeEventListener('abort', cancel);
      }
    },
  };
}

interface ProjectInfo {
  readonly projectId: string;
  readonly project?: CatalogProject;
  readonly purposes: readonly CatalogPurpose[];
  readonly error?: string;
}

function useWorkbenchProject(
  service: CatalogProjectService | undefined,
  directory: CatalogDirectory,
  projectId?: string,
) {
  const [info, setInfo] = useState<ProjectInfo>();
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (service && projectId) {
      return directory.subscribeChanges?.(reload);
    }
  }, [directory, service, projectId]);
  useEffect(() => {
    if (!service || !projectId) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    service
      .resolve(projectId, signal)
      .then(({ project, purposes }) => {
        if (!signal.aborted) {
          setInfo({ projectId, project, purposes, error: project ? undefined : '项目不存在。' });
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          setInfo({
            projectId,
            purposes: [],
            error: cause instanceof Error ? cause.message : '无法读取项目标签。',
          });
        }
      });

    return () => controller.abort();
  }, [service, projectId, revision]);

  return { info: info?.projectId === projectId ? info : undefined, reload };
}

type TagMatch = 'all' | 'any';
export type SearchRange = 'folder' | 'subtree' | 'project';

export interface FilterSelection {
  readonly range?: SearchRange;
  readonly projectId?: string;
  readonly tags: readonly CatalogPurpose[];
  readonly match: TagMatch;
  readonly untaggedOnly?: boolean;
  readonly workKind?: CatalogWork['kind'];
}

const noFilters: FilterSelection = { tags: [], match: 'all' };

function tagFiltersMatch(left?: CatalogTagFilter, right?: CatalogTagFilter) {
  if (!left || !right) {
    return left === right;
  }
  if ('untaggedOnly' in left || 'untaggedOnly' in right) {
    return 'untaggedOnly' in left && 'untaggedOnly' in right;
  }

  return (
    left.match === right.match &&
    left.ids.length === right.ids.length &&
    left.ids.every((id) => right.ids.includes(id))
  );
}

export function useWorkbenchFilters(
  directory: CatalogDirectory,
  projectId: string | undefined,
  unassignedOnly: boolean | undefined,
  service: CatalogProjectService | undefined,
  saved?: FilterSelection,
  onChange?: (changes: { selection: FilterSelection }) => void,
  selectedFolderId?: string,
  browsingFolders?: boolean,
) {
  const { info, reload } = useWorkbenchProject(service, directory, projectId);
  const [localSelection, setLocalSelection] = useState<FilterSelection>(noFilters);
  const selection = saved ?? localSelection;
  const setSelection = onChange
    ? (next: FilterSelection) => onChange({ selection: next })
    : setLocalSelection;
  const active = selection.projectId === projectId ? selection : noFilters;
  const folderSelected = Boolean(selectedFolderId && selectedFolderId !== projectId);
  const range = folderSelected ? (active.range ?? 'folder') : undefined;
  const folderId = range && range !== 'project' ? selectedFolderId : undefined;
  const includeDescendants = range === 'subtree' || undefined;
  const { workKind, untaggedOnly } = active;
  const availableTags = useMemo(
    () => (info?.error ? undefined : info?.purposes.filter((tag) => !tag.retired)),
    [info],
  );
  const tags = useMemo(
    () =>
      active.tags.map(
        (tag) => info?.purposes.find((item) => item.purposeId === tag.purposeId) ?? tag,
      ),
    [active.tags, info],
  );
  const match = active.tags.length > 1 ? active.match : 'all';
  const tagFilter = useMemo<CatalogTagFilter | undefined>(() => {
    if (untaggedOnly) {
      return { untaggedOnly: true };
    }

    return active.tags.length ? { ids: active.tags.map((tag) => tag.purposeId), match } : undefined;
  }, [active.tags, match, untaggedOnly]);

  useEffect(() => {
    directory.setLibraryFilter?.(
      {
        projectId,
        unassignedOnly,
        workKind,
        tagFilter,
        folderId,
        includeDescendants,
      },
      browsingFolders && selectedFolderId ? 'folder' : undefined,
    );
  }, [
    directory,
    projectId,
    tagFilter,
    unassignedOnly,
    workKind,
    folderId,
    includeDescendants,
    browsingFolders,
    selectedFolderId,
  ]);

  function update(next: Partial<FilterSelection>) {
    setSelection({ ...active, projectId, tags, match, ...next });
  }

  function removeTag(tagId: string) {
    const remaining = tags.filter((tag) => tag.purposeId !== tagId);
    update({ tags: remaining, match: remaining.length > 1 ? match : 'all' });
  }

  function toggleTag(tag: CatalogPurpose) {
    if (tags.some((selected) => selected.purposeId === tag.purposeId)) {
      removeTag(tag.purposeId);
    } else {
      update({ tags: [...tags, tag], untaggedOnly: false });
    }
  }

  function selectWorkTag(nextProjectId: string, tag: CatalogPurpose) {
    if (nextProjectId === projectId) {
      toggleTag(tag);
      return;
    }
    setSelection({ ...noFilters, projectId: nextProjectId, tags: [tag], workKind });
  }

  const fallback = unassignedOnly ? '未归入项目' : '全部作品';
  return {
    range,
    setRange: (next: SearchRange) => update({ range: next }),
    project: info?.project,
    active: Boolean(workKind || tags.length || untaggedOnly),
    scopeName: projectId ? (info?.project?.name ?? '当前项目') : fallback,
    error: info?.error,
    retry: reload,
    clearQuery: () => directory.setQuery(''),
    clearAll() {
      setSelection({ ...noFilters, projectId });
      directory.setQuery('');
    },
    tags,
    availableTags,
    untaggedOnly: Boolean(untaggedOnly),
    match,
    workKind,
    removeTag,
    toggleTag,
    selectWorkTag,
    clearTags: () => update({ tags: [], match: 'all', untaggedOnly: false }),
    toggleUntagged: () => update({ tags: [], match: 'all', untaggedOnly: !untaggedOnly }),
    setMatch: (next: TagMatch) => update({ match: next }),
    setWorkKind: (kind?: CatalogWork['kind']) => update({ workKind: kind }),
    changeProject: (nextProjectId?: string, keepFormat = false) =>
      setSelection({
        ...noFilters,
        projectId: nextProjectId,
        workKind: keepFormat ? workKind : undefined,
      }),
    matches: (snapshot: CatalogDirectorySnapshot) =>
      snapshot.folderId === folderId &&
      snapshot.includeDescendants === includeDescendants &&
      snapshot.projectId === projectId &&
      snapshot.unassignedOnly === unassignedOnly &&
      snapshot.workKind === workKind &&
      tagFiltersMatch(snapshot.tagFilter, tagFilter),
  };
}
