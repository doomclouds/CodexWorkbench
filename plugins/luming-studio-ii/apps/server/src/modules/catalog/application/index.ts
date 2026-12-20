import type { ProjectPlacement, WorkPlacement, CatalogPurpose } from '../domain/index.js';

import type {
  DeleteFolderCommand,
  RestoreFolderCommand,
  PurgeFolderCommand,
  DeletedFoldersLookup,
  DeletedCatalogFolder,
} from '../ports/index.js';
import { CatalogLibraryError, catalogTimestamp, normalizeBoardTitle } from '../domain/index.js';
import type {
  CatalogBoardSummary,
  CatalogCreatedReceipt,
  CatalogOrder,
  CatalogPosition,
  CatalogReceipt,
  CatalogScope,
  CatalogTrashedBoard,
  ProjectScope,
  CatalogWorkItem,
} from '../domain/index.js';
import type { CatalogLookup, CatalogRepository, CatalogWorkTagsLookup } from '../ports/index.js';
import { createCatalogThumbnailReader } from './catalog-thumbnail.js';
import {
  CatalogQueryError,
  readCatalogCursor,
  readDeletedFoldersCursor,
  writeCatalogCursor,
  writeDeletedFoldersCursor,
} from './cursor.js';
import { duplicateBoard, type DuplicateBoardCommand } from './duplicate-board.js';
import {
  createFolder,
  hasFolder,
  listFolder,
  moveBoardToFolder,
  renameFolder,
  requireFolderId,
} from './folders.js';
import {
  manageBoard,
  purgeBoards,
  type ManageBoardCommand,
  type PurgeBoardsCommand,
} from './management.js';
import { validateCatalogPagination } from './pagination.js';

export { CatalogQueryError } from './cursor.js';
export { createCatalogChangeEvents, type CatalogChangeEvents } from './change-events.js';

export type {
  CatalogBoardSummary,
  CatalogReceipt,
  CatalogRejectionReason,
  CatalogWork,
} from '../domain/index.js';
export type { ManageBoardCommand } from './management.js';
export type { DeletedCatalogFolder, WorkbenchPreferences } from '../ports/index.js';

export interface CatalogActor {
  readonly id: string;
  readonly creationAuthorId?: string;
}

export interface CatalogListRequest {
  readonly query: string;
  readonly order: CatalogOrder;
  readonly pageSize: number;
  readonly cursor?: string;
  readonly pinnedOnly?: boolean;
  readonly offset?: number;
  readonly maxPurposesPerWork?: number;
}

interface CatalogPage<T> {
  readonly boards: readonly T[];
  readonly nextCursor?: string;
}

export interface CatalogWorksRequest extends CatalogListRequest, ProjectScope {
  readonly purposeIds?: readonly string[];
  readonly trashed?: boolean;
}

export interface CatalogWorksPage {
  readonly items: readonly CatalogWorkItem[];
  readonly nextCursor?: string;
}

interface CatalogWorkTagsRequest extends Pick<
  CatalogWorkTagsLookup,
  'projectId' | 'workKind' | 'workId'
> {
  readonly pageSize: number;
  readonly offset?: number;
}

export interface CreateBoardCommand extends ProjectPlacement {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
}

export type CatalogApplication = ReturnType<typeof createCatalogApplication>;

interface CatalogServices {
  readonly newBoardId: () => string;
  readonly now: () => number;
  readonly fingerprint: (value: string) => string;
  readonly onBoardRenamed?: (boardId: string, actorId: string) => void;
}

const maxQueryLength = 512;
const initialEntryVersion = 1n;

export function isCatalogLibraryError(error: unknown): error is CatalogLibraryError {
  return error instanceof CatalogLibraryError;
}

function catalogLookup(
  actor: CatalogActor,
  request: CatalogListRequest,
  view?: CatalogScope['view'],
  workFilters?: ProjectScope,
  workFilterFingerprint?: string,
): CatalogLookup {
  const { order, pageSize, cursor, offset, maxPurposesPerWork } = request;
  const query = request.query.trim();
  if (query.length > maxQueryLength) {
    throw new CatalogQueryError('The catalog search query is too long.');
  }
  if (order !== 'recent' && order !== 'title') {
    throw new CatalogQueryError('The catalog sort order is invalid.');
  }

  validateCatalogPagination(pageSize, offset);
  const purposeLimit = maxPurposesPerWork ?? 1;
  if (!Number.isInteger(purposeLimit) || purposeLimit < 1 || purposeLimit > 512) {
    throw new CatalogQueryError('The catalog tag projection is invalid.');
  }
  if (offset !== undefined && cursor !== undefined) {
    throw new CatalogQueryError('The catalog offset and cursor are mutually exclusive.');
  }

  const scope = { actorId: actor.id, query, order, view, ...(workFilters && { workFilters }) };
  const pinnedScope = request.pinnedOnly ? { ...scope, pinnedOnly: true } : scope;
  const after =
    cursor === undefined
      ? undefined
      : readCatalogCursor(cursor, pinnedScope, workFilterFingerprint);

  return {
    ...pinnedScope,
    limit: pageSize + 1,
    after,
    offset,
    ...(maxPurposesPerWork !== undefined && { maxPurposesPerWork }),
  };
}

function catalogPage<T>(
  lookup: CatalogLookup,
  found: readonly T[],
  position: (item: T) => CatalogPosition,
  filterKey?: string,
) {
  const pageSize = lookup.limit - 1;
  const items = found.slice(0, pageSize);
  const last = items.at(-1);
  const nextCursor =
    last && found.length > pageSize
      ? writeCatalogCursor(lookup, position(last), filterKey)
      : undefined;

  return { items, nextCursor };
}

function workPosition(item: CatalogWorkItem): CatalogPosition {
  const { kind, trashedAtMillis } = item;
  const position = (id: string, summary: Omit<CatalogPosition, 'boardId'>) => ({
    boardId: kind + ':' + id,
    title: summary.title,
    pinned: summary.pinned,
    updatedAtMillis: summary.updatedAtMillis,
    trashedAtMillis,
  });

  switch (item.kind) {
    case 'board':
      return position(item.board.boardId, item.board);
    case 'htmlPage':
      return position(item.htmlPage.pageId, item.htmlPage);
    case 'workbook':
      return position(item.workbook.workbookId, item.workbook);
    case 'document':
      return position(item.document.documentId, item.document);
  }
}

function catalogTagFilter({
  projectId,
  purposeIds,
  tagFilter,
}: CatalogWorksRequest): ProjectScope['tagFilter'] {
  if (tagFilter && purposeIds !== undefined) {
    throw new CatalogQueryError('Tag and legacy purpose filters are mutually exclusive.');
  }

  const filter =
    tagFilter ?? (purposeIds?.length ? { ids: purposeIds, match: 'any' as const } : undefined);

  if (!filter) {
    return undefined;
  }
  if (!projectId) {
    throw new CatalogQueryError('A tag filter requires a project.');
  }
  if ('untaggedOnly' in filter) {
    return filter;
  }

  const { ids, match } = filter;
  if (tagFilter && (!ids.length || ids.some((id) => !id.trim()))) {
    throw new CatalogQueryError('A tag filter requires at least one valid tag ID.');
  }

  return { ids: [...new Set(ids)].sort(), match };
}

function catalogFolderFilter({ folderId, includeDescendants }: CatalogWorksRequest) {
  if (folderId !== undefined) {
    return {
      folderId: requireFolderId(folderId),
      ...(includeDescendants && { includeDescendants: true }),
    };
  }
  if (includeDescendants) {
    throw new CatalogQueryError('Selecting descendants requires a folder.');
  }

  return undefined;
}

function catalogWorkFilters(request: CatalogWorksRequest): ProjectScope | undefined {
  const { projectId, unassignedOnly } = request;
  if (projectId !== undefined && (!projectId.trim() || unassignedOnly)) {
    throw new CatalogQueryError('The catalog project filter is invalid.');
  }

  const tags = catalogTagFilter(request);
  const folder = catalogFolderFilter(request);
  const kinds = [...new Set(request.kinds)].sort();
  const includeWorkbooks = request.includeWorkbooks || kinds.includes('workbook');
  const includeDocuments = request.includeDocuments || kinds.includes('document');
  const includeExtraKinds = includeWorkbooks || includeDocuments;
  const hasWorkFilters = folder || tags || kinds.length || includeExtraKinds;
  if (!projectId && !unassignedOnly && !hasWorkFilters) {
    return undefined;
  }

  return {
    ...(projectId && { projectId }),
    ...folder,
    ...(unassignedOnly && { unassignedOnly: true }),
    ...(tags && { tagFilter: tags }),
    ...(kinds.length && { kinds }),
    ...(includeWorkbooks && { includeWorkbooks }),
    ...(includeDocuments && { includeDocuments }),
  };
}

function compatibleWorkFilterKey({
  projectId,
  folderId,
  includeDescendants,
  unassignedOnly,
  tagFilter,
  kinds,
  includeWorkbooks,
  includeDocuments,
}: ProjectScope): string {
  const filter =
    tagFilter && 'match' in tagFilter && tagFilter.match === 'any'
      ? { purposeIds: tagFilter.ids }
      : { tagFilter };

  return JSON.stringify({
    projectId,
    folderId,
    includeDescendants,
    unassignedOnly,
    ...filter,
    kinds,
    includeWorkbooks,
    includeDocuments,
  });
}

function listWorks(
  repository: CatalogRepository,
  actor: CatalogActor,
  request: CatalogWorksRequest,
  fingerprint: CatalogServices['fingerprint'],
): CatalogWorksPage {
  const { trashed } = request;
  const workFilters = catalogWorkFilters(request);
  const workFilterFingerprint = workFilters && fingerprint(compatibleWorkFilterKey(workFilters));
  const lookup = catalogLookup(
    actor,
    request,
    trashed ? 'works-trash' : 'works',
    workFilters,
    workFilterFingerprint,
  );

  return catalogPage(lookup, repository.listWorks(lookup), workPosition, workFilterFingerprint);
}

function newBoard(
  services: CatalogServices,
  commandId: string,
  title: string,
  folderId?: string,
): CatalogCreatedReceipt {
  return {
    kind: 'created',
    commandId,
    ...(folderId !== undefined && { folderId }),
    board: {
      boardId: services.newBoardId(),
      title,
      updatedAtMillis: catalogTimestamp(services.now()),
      pinned: false,
      entryVersion: initialEntryVersion,
      canManage: true,
    },
  };
}

function createBoard(
  repository: CatalogRepository,
  services: CatalogServices,
  actor: CatalogActor,
  command: CreateBoardCommand,
): CatalogReceipt {
  const { commandId } = command;
  const folderId = command.folderId || undefined;
  const title = normalizeBoardTitle(command.title);
  const ref = command.hostRef;
  const tagIds = [...new Set(command.tagIds ?? [])].sort();
  const scoped = Boolean(command.projectId || ref || command.purposeNames?.length || tagIds.length);
  const signature = scoped
    ? JSON.stringify([
        folderId,
        command.projectId,
        ref?.hostId,
        ref?.projectId,
        [...new Set(command.purposeNames ?? [])].sort(),
        ...(tagIds.length ? [tagIds] : []),
      ])
    : undefined;

  return repository.write((creation) => {
    const stored = creation.getReceipt(actor.id, commandId);
    if (stored) {
      const { receipt, duplicateSourceId } = stored;
      const originalCreation = duplicateSourceId === undefined && receipt.kind === 'created';
      const replay =
        originalCreation &&
        receipt.board.title === title &&
        stored.signature === signature &&
        (signature !== undefined || receipt.folderId === folderId);

      return replay ? receipt : { kind: 'rejected', commandId, reason: 'commandIdReuse' };
    }
    if (title === undefined) {
      return { kind: 'rejected', commandId, reason: 'invalidTitle' };
    }
    if (!hasFolder(creation, actor.id, folderId)) {
      return { kind: 'rejected', commandId, reason: 'folderNotFound' };
    }

    const placement: WorkPlacement =
      scoped || folderId ? creation.preparePlacement(actor.id, command, folderId) : {};
    const base = newBoard(services, commandId, title, placement.folderId ?? folderId);
    const created = placement.projectId
      ? { ...base, board: { ...base.board, ...placement } }
      : base;
    creation.saveBoard(actor.id, created, actor.creationAuthorId);
    if (placement.projectId) {
      const savedPlacement = creation.saveCreationPlacement(actor.id, created, signature ?? '');
      return { ...created, board: { ...created.board, ...savedPlacement } };
    }

    return created;
  });
}

export function createCatalogApplication(repository: CatalogRepository, services: CatalogServices) {
  function forActor<Args extends unknown[], Result>(
    operation: (actorId: string, ...args: Args) => Result,
  ) {
    return (actor: CatalogActor, ...args: Args) => operation(actor.id, ...args);
  }

  return {
    previewFolderDelete: (actor: CatalogActor, request: { readonly folderId: string }) =>
      repository.folderLifecycle.previewFolderDelete(actor.id, request.folderId),
    deleteFolder: (actor: CatalogActor, request: DeleteFolderCommand) =>
      repository.folderLifecycle.deleteFolder(actor.id, request, services.now()),
    restoreFolder: (actor: CatalogActor, request: RestoreFolderCommand) =>
      repository.folderLifecycle.restoreFolder(actor.id, request, services.now()),
    previewFolderPurge: (actor: CatalogActor, request: { readonly batchId: string }) =>
      repository.folderLifecycle.previewFolderPurge(actor.id, request.batchId),
    purgeFolder: (actor: CatalogActor, request: PurgeFolderCommand) =>
      repository.folderLifecycle.purgeFolder(actor.id, request),
    listDeletedFolders: (
      actor: CatalogActor,
      { cursor, projectId, pageSize, offset }: DeletedFoldersLookup & { readonly cursor?: string },
    ): { batches: DeletedCatalogFolder[]; nextOffset?: number; nextCursor?: string } => {
      validateCatalogPagination(pageSize, offset);
      if (cursor !== undefined && offset !== undefined) {
        throw new CatalogQueryError('Specify a deleted folders cursor or offset.');
      }

      const scopeProjectId = projectId || undefined;
      const position =
        cursor === undefined
          ? undefined
          : readDeletedFoldersCursor(cursor, actor.id, scopeProjectId);
      const { batches, nextOffset, nextPosition } = repository.folderLifecycle.listDeletedFolders(
        actor.id,
        { projectId: scopeProjectId, pageSize, offset },
        position,
      );

      return {
        batches,
        nextOffset,
        nextCursor:
          nextPosition && writeDeletedFoldersCursor(actor.id, scopeProjectId, nextPosition),
      };
    },
    listProjects: forActor(repository.listProjects.bind(repository)),
    resolveProject: forActor(repository.resolveProject.bind(repository)),
    syncProject: forActor(repository.syncProject.bind(repository)),
    managePurpose: forActor(repository.managePurpose.bind(repository)),
    listBoards(actor: CatalogActor, request: CatalogListRequest): CatalogPage<CatalogBoardSummary> {
      const lookup = catalogLookup(actor, request);
      const { items, nextCursor } = catalogPage(
        lookup,
        repository.listBoards(lookup),
        (board) => board,
      );

      return { boards: items, nextCursor };
    },
    listTrashedBoards(
      actor: CatalogActor,
      request: CatalogListRequest,
    ): CatalogPage<CatalogTrashedBoard> {
      const lookup = catalogLookup(actor, request, 'trash');
      const { items, nextCursor } = catalogPage(
        lookup,
        repository.listTrashedBoards(lookup),
        ({ board, trashedAtMillis }) => ({ ...board, trashedAtMillis }),
      );

      return { boards: items, nextCursor };
    },
    listWorks: (actor: CatalogActor, request: CatalogWorksRequest) =>
      listWorks(repository, actor, request, services.fingerprint),
    listWorkTags: (
      actor: CatalogActor,
      { pageSize, offset = 0, ...work }: CatalogWorkTagsRequest,
    ): { tags: readonly CatalogPurpose[]; nextOffset?: number } | undefined => {
      validateCatalogPagination(pageSize, offset);
      if (pageSize > 20) {
        throw new CatalogQueryError('The work tag page size exceeds 20.');
      }

      const found = repository.listWorkTags({
        ...work,
        actorId: actor.id,
        limit: pageSize + 1,
        offset,
      });

      return (
        found && {
          tags: found.slice(0, pageSize),
          nextOffset: found.length > pageSize ? offset + pageSize : undefined,
        }
      );
    },
    listFolder: forActor(listFolder.bind(null, repository)),
    createFolder: forActor(createFolder.bind(null, repository)),
    renameFolder: forActor(renameFolder.bind(null, repository)),
    moveBoardToFolder: forActor(moveBoardToFolder.bind(null, repository)),
    getBoardThumbnail: forActor(createCatalogThumbnailReader(repository)),
    createBoard: (actor: CatalogActor, command: CreateBoardCommand) =>
      createBoard(repository, services, actor, command),
    duplicateBoard: (actor: CatalogActor, command: DuplicateBoardCommand) =>
      duplicateBoard(repository, actor.id, command, (commandId, title) =>
        newBoard(services, commandId, title),
      ),
    manageBoard: (actor: CatalogActor, command: ManageBoardCommand): CatalogReceipt => {
      const receipt = manageBoard(repository, actor.id, command, services.now);
      if (command.operation.kind === 'rename' && receipt.kind === 'changed') {
        services.onBoardRenamed?.(receipt.board.boardId, actor.id);
      }
      return receipt;
    },
    purgeBoards: (actor: CatalogActor, command: PurgeBoardsCommand): CatalogReceipt =>
      purgeBoards(repository, actor.id, command),
    getReceipt: forActor(repository.getReceipt.bind(repository)),
    readPreferences: forActor(repository.readPreferences.bind(repository)),
    updatePreferences: forActor(repository.updatePreferences.bind(repository)),
  };
}
