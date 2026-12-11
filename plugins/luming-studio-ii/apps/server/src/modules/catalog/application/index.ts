import type {
  CatalogHostRef,
  CatalogProject,
  ProjectPlacement,
  WorkPlacement,
  CatalogPurpose,
  ProjectPageRequest,
  ProjectPage,
  ProjectLookup,
  ResolvedProject,
  PurposeRequest,
  PurposeResult,
} from '../domain/index.js';

export type {
  CatalogHostRef,
  CatalogProject,
  CatalogPurpose,
  WorkPlacement,
  ProjectPageRequest,
  ProjectPage,
  ProjectLookup,
  ResolvedProject,
  PurposeRequest,
  PurposeResult,
} from '../domain/index.js';
import type {
  DeleteFolderCommand,
  RestoreFolderCommand,
  PurgeFolderCommand,
  FolderPurgePreview,
  FolderPurgeReceipt,
  DeletedFoldersLookup,
  FolderDeletePreview,
  FolderDeleteResult,
  DeletedCatalogFolder,
} from '../ports/index.js';
import { CatalogLibraryError, catalogTimestamp, normalizeBoardTitle } from '../domain/index.js';
import type {
  CatalogBoardSummary,
  CatalogCreatedReceipt,
  CatalogFolder,
  CatalogOrder,
  CatalogPosition,
  CatalogReceipt,
  CatalogScope,
  CatalogThumbnailRequest,
  CatalogThumbnailResult,
  CatalogTrashedBoard,
  ProjectScope,
  CatalogWorkItem,
} from '../domain/index.js';
import type {
  CatalogLookup,
  CatalogRepository,
  CatalogWorkTagsLookup,
  WorkbenchPreferences,
} from '../ports/index.js';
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
  type CatalogFolderListRequest,
  type CatalogFolderPage,
  type CreateCatalogFolderRequest,
  type MoveCatalogBoardRequest,
  type MoveCatalogBoardResult,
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
export type { DuplicateBoardCommand } from './duplicate-board.js';
export type {
  CatalogBoardSummary,
  CatalogFolder,
  CatalogReceipt,
  CatalogRejectionReason,
  CatalogTrashedBoard,
  CatalogWork,
} from '../domain/index.js';
export type { ManageBoardCommand, PurgeBoardsCommand } from './management.js';
export type {
  DeletedCatalogFolder,
  FolderPurgePreview,
  FolderPurgeReceipt,
  PurgeFolderCommand,
  WorkbenchPreferences,
} from '../ports/index.js';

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

export interface CatalogPage {
  readonly boards: readonly CatalogBoardSummary[];
  readonly nextCursor?: string;
}

export interface CatalogTrashPage {
  readonly boards: readonly CatalogTrashedBoard[];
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

interface CatalogWorkTagsRequest {
  readonly projectId: CatalogWorkTagsLookup['projectId'];
  readonly workKind: CatalogWorkTagsLookup['workKind'];
  readonly workId: CatalogWorkTagsLookup['workId'];
  readonly pageSize: number;
  readonly offset?: number;
}

export interface CreateBoardCommand extends ProjectPlacement {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
}

export interface CatalogApplication {
  listProjects(actor: CatalogActor, request: ProjectPageRequest): ProjectPage;
  resolveProject(actor: CatalogActor, request: ProjectLookup): ResolvedProject;
  syncProject(actor: CatalogActor, hostRef: CatalogHostRef): CatalogProject;
  managePurpose(actor: CatalogActor, request: PurposeRequest): PurposeResult;
  previewFolderDelete(
    actor: CatalogActor,
    request: { readonly folderId: string },
  ): FolderDeletePreview;
  deleteFolder(actor: CatalogActor, request: DeleteFolderCommand): FolderDeleteResult;
  restoreFolder(actor: CatalogActor, request: RestoreFolderCommand): CatalogFolder;
  previewFolderPurge(
    actor: CatalogActor,
    request: { readonly batchId: string },
  ): FolderPurgePreview;
  purgeFolder(actor: CatalogActor, request: PurgeFolderCommand): FolderPurgeReceipt;
  listDeletedFolders(
    actor: CatalogActor,
    request: DeletedFoldersLookup & { readonly cursor?: string },
  ): { batches: DeletedCatalogFolder[]; nextOffset?: number; nextCursor?: string };

  listBoards(actor: CatalogActor, request: CatalogListRequest): CatalogPage;
  listTrashedBoards(actor: CatalogActor, request: CatalogListRequest): CatalogTrashPage;
  listWorks(actor: CatalogActor, request: CatalogWorksRequest): CatalogWorksPage;
  listWorkTags(
    actor: CatalogActor,
    request: CatalogWorkTagsRequest,
  ): { tags: readonly CatalogPurpose[]; nextOffset?: number } | undefined;
  listFolder(actor: CatalogActor, request: CatalogFolderListRequest): CatalogFolderPage | undefined;
  createFolder(actor: CatalogActor, request: CreateCatalogFolderRequest): CatalogFolder | undefined;
  renameFolder(actor: CatalogActor, request: CatalogFolder): CatalogFolder | undefined;
  moveBoardToFolder(actor: CatalogActor, request: MoveCatalogBoardRequest): MoveCatalogBoardResult;
  getBoardThumbnail(actor: CatalogActor, request: CatalogThumbnailRequest): CatalogThumbnailResult;
  createBoard(actor: CatalogActor, command: CreateBoardCommand): CatalogReceipt;
  duplicateBoard(actor: CatalogActor, command: DuplicateBoardCommand): CatalogReceipt;
  manageBoard(actor: CatalogActor, command: ManageBoardCommand): CatalogReceipt;
  purgeBoards(actor: CatalogActor, command: PurgeBoardsCommand): CatalogReceipt;
  getReceipt(actor: CatalogActor, commandId: string): CatalogReceipt | undefined;
  readPreferences(actor: CatalogActor): WorkbenchPreferences;
  updatePreferences(actor: CatalogActor, changes: WorkbenchPreferences): void;
}

interface CatalogServices {
  readonly newBoardId: () => string;
  readonly now: () => number;
  readonly fingerprint: (value: string) => string;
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

function listBoards(
  repository: CatalogRepository,
  actor: CatalogActor,
  request: CatalogListRequest,
): CatalogPage {
  const { pageSize } = request;
  const lookup = catalogLookup(actor, request);
  const found = repository.listBoards(lookup);
  const boards = found.slice(0, pageSize);
  const lastBoard = boards.at(-1);
  const nextCursor =
    lastBoard && found.length > pageSize ? writeCatalogCursor(lookup, lastBoard) : undefined;

  return { boards, nextCursor };
}

function listTrashedBoards(
  repository: CatalogRepository,
  actor: CatalogActor,
  request: CatalogListRequest,
): CatalogTrashPage {
  const { pageSize } = request;
  const lookup = catalogLookup(actor, request, 'trash');
  const found = repository.listTrashedBoards(lookup);
  const boards = found.slice(0, pageSize);
  const lastBoard = boards.at(-1);
  const nextCursor =
    lastBoard && found.length > pageSize
      ? writeCatalogCursor(lookup, {
          ...lastBoard.board,
          trashedAtMillis: lastBoard.trashedAtMillis,
        })
      : undefined;

  return { boards, nextCursor };
}

function workSummary(work: CatalogWorkItem) {
  if (work.kind === 'board') {
    return work.board;
  }
  if (work.kind === 'document') {
    return work.document;
  }

  return work.kind === 'htmlPage' ? work.htmlPage : work.workbook;
}

function contentWorkId(work: Exclude<ReturnType<typeof workSummary>, CatalogBoardSummary>) {
  if ('documentId' in work) {
    return work.documentId;
  }

  return 'pageId' in work ? work.pageId : work.workbookId;
}

function workPosition(item: CatalogWorkItem): CatalogPosition {
  const work = workSummary(item);
  const id = 'boardId' in work ? work.boardId : contentWorkId(work);

  return {
    boardId: item.kind + ':' + id,
    title: work.title,
    pinned: work.pinned,
    updatedAtMillis: work.updatedAtMillis,
    trashedAtMillis: item.trashedAtMillis,
  };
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

function catalogWorkFilters(request: CatalogWorksRequest): ProjectScope | undefined {
  const { projectId, unassignedOnly } = request;
  if (projectId !== undefined && (!projectId.trim() || unassignedOnly)) {
    throw new CatalogQueryError('The catalog project filter is invalid.');
  }

  const tags = catalogTagFilter(request);
  const kinds = [...new Set(request.kinds)].sort();
  const includeWorkbooks = request.includeWorkbooks || kinds.includes('workbook');
  const includeDocuments = request.includeDocuments || kinds.includes('document');
  const includeExtraKinds = includeWorkbooks || includeDocuments;
  const hasWorkFilters = tags || kinds.length || includeExtraKinds;
  if (!projectId && !unassignedOnly && !hasWorkFilters) {
    return undefined;
  }

  return {
    ...(projectId && { projectId }),
    ...(unassignedOnly && { unassignedOnly: true }),
    ...(tags && { tagFilter: tags }),
    ...(kinds.length && { kinds }),
    ...(includeWorkbooks && { includeWorkbooks }),
    ...(includeDocuments && { includeDocuments }),
  };
}

function compatibleWorkFilterKey({
  projectId,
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
  const { pageSize, trashed } = request;
  const workFilters = catalogWorkFilters(request);
  const workFilterFingerprint = workFilters && fingerprint(compatibleWorkFilterKey(workFilters));
  const lookup = catalogLookup(
    actor,
    request,
    trashed ? 'works-trash' : 'works',
    workFilters,
    workFilterFingerprint,
  );
  const found = repository.listWorks(lookup);
  const items = found.slice(0, pageSize);
  const last = items.at(-1);
  const nextCursor =
    last && found.length > pageSize
      ? writeCatalogCursor(lookup, workPosition(last), workFilterFingerprint)
      : undefined;

  return { items, nextCursor };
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

export function createCatalogApplication(
  repository: CatalogRepository,
  services: CatalogServices,
): CatalogApplication {
  const readThumbnail = createCatalogThumbnailReader(repository);

  return {
    previewFolderDelete: (actor, request) =>
      repository.folderLifecycle.previewFolderDelete(actor.id, request.folderId),
    deleteFolder: (actor, request) =>
      repository.folderLifecycle.deleteFolder(actor.id, request, services.now()),
    restoreFolder: (actor, request) =>
      repository.folderLifecycle.restoreFolder(actor.id, request, services.now()),
    previewFolderPurge: (actor, request) =>
      repository.folderLifecycle.previewFolderPurge(actor.id, request.batchId),
    purgeFolder: (actor, request) => repository.folderLifecycle.purgeFolder(actor.id, request),
    listDeletedFolders: (actor, { cursor, projectId, pageSize, offset }) => {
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
    listProjects: (actor, request) => repository.listProjects(actor.id, request),
    resolveProject: (actor, request) => repository.resolveProject(actor.id, request),
    syncProject: (actor, hostRef) => repository.syncProject(actor.id, hostRef),
    managePurpose: (actor, request) => repository.managePurpose(actor.id, request),
    listBoards: (actor, request) => listBoards(repository, actor, request),
    listTrashedBoards: (actor, request) => listTrashedBoards(repository, actor, request),
    listWorks: (actor, request) => listWorks(repository, actor, request, services.fingerprint),
    listWorkTags: (actor, { pageSize, offset = 0, ...work }) => {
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
    listFolder: (actor, request) => listFolder(repository, actor.id, request),
    createFolder: (actor, request) => createFolder(repository, actor.id, request),
    renameFolder: (actor, request) => renameFolder(repository, actor.id, request),
    moveBoardToFolder: (actor, request) => moveBoardToFolder(repository, actor.id, request),
    getBoardThumbnail: (actor, request) => readThumbnail(actor.id, request),
    createBoard: (actor, command) => createBoard(repository, services, actor, command),
    duplicateBoard: (actor, command) =>
      duplicateBoard(repository, actor.id, command, (commandId, title) =>
        newBoard(services, commandId, title),
      ),
    manageBoard: (actor, command) => manageBoard(repository, actor.id, command, services.now),
    purgeBoards: (actor, command) => purgeBoards(repository, actor.id, command),
    getReceipt: (actor, commandId) => repository.getReceipt(actor.id, commandId),
    readPreferences: (actor) => repository.readPreferences(actor.id),
    updatePreferences: (actor, changes) => repository.updatePreferences(actor.id, changes),
  };
}
