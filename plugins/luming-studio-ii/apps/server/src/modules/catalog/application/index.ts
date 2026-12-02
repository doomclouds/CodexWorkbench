import { catalogTimestamp, normalizeBoardTitle } from '../domain/index.js';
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
  CatalogWorkItem,
} from '../domain/index.js';
import type { CatalogLookup, CatalogRepository, WorkbenchPreferences } from '../ports/index.js';
import { createCatalogThumbnailReader } from './catalog-thumbnail.js';
import { CatalogQueryError, readCatalogCursor, writeCatalogCursor } from './cursor.js';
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
export type { WorkbenchPreferences } from '../ports/index.js';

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
}

export interface CatalogPage {
  readonly boards: readonly CatalogBoardSummary[];
  readonly nextCursor?: string;
}

export interface CatalogTrashPage {
  readonly boards: readonly CatalogTrashedBoard[];
  readonly nextCursor?: string;
}

export interface CatalogWorksRequest extends CatalogListRequest {
  readonly trashed?: boolean;
}

export interface CatalogWorksPage {
  readonly items: readonly CatalogWorkItem[];
  readonly nextCursor?: string;
}

export interface CreateBoardCommand {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
}

export interface CatalogApplication {
  listBoards(actor: CatalogActor, request: CatalogListRequest): CatalogPage;
  listTrashedBoards(actor: CatalogActor, request: CatalogListRequest): CatalogTrashPage;
  listWorks(actor: CatalogActor, request: CatalogWorksRequest): CatalogWorksPage;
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
}

const maxQueryLength = 512;
const initialEntryVersion = 1n;

function catalogLookup(
  actor: CatalogActor,
  request: CatalogListRequest,
  view?: CatalogScope['view'],
): CatalogLookup {
  const { order, pageSize, cursor, offset } = request;
  const query = request.query.trim();
  if (query.length > maxQueryLength) {
    throw new CatalogQueryError('The catalog search query is too long.');
  }
  if (order !== 'recent' && order !== 'title') {
    throw new CatalogQueryError('The catalog sort order is invalid.');
  }

  validateCatalogPagination(pageSize, offset);
  if (offset !== undefined && cursor !== undefined) {
    throw new CatalogQueryError('The catalog offset and cursor are mutually exclusive.');
  }

  const scope = { actorId: actor.id, query, order, view };
  const pinnedScope = request.pinnedOnly ? { ...scope, pinnedOnly: true } : scope;
  const after = cursor === undefined ? undefined : readCatalogCursor(cursor, pinnedScope);

  return { ...pinnedScope, limit: pageSize + 1, after, offset };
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

function workPosition(item: CatalogWorkItem): CatalogPosition {
  const work = item.kind === 'board' ? item.board : item.htmlPage;
  const id = item.kind === 'board' ? item.board.boardId : item.htmlPage.pageId;

  return {
    boardId: item.kind + ':' + id,
    title: work.title,
    pinned: work.pinned,
    updatedAtMillis: work.updatedAtMillis,
    trashedAtMillis: item.trashedAtMillis,
  };
}

function listWorks(
  repository: CatalogRepository,
  actor: CatalogActor,
  request: CatalogWorksRequest,
): CatalogWorksPage {
  const { pageSize, trashed } = request;
  const lookup = catalogLookup(actor, request, trashed ? 'works-trash' : 'works');
  const found = repository.listWorks(lookup);
  const items = found.slice(0, pageSize);
  const last = items.at(-1);
  const nextCursor =
    last && found.length > pageSize ? writeCatalogCursor(lookup, workPosition(last)) : undefined;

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

  return repository.write((creation) => {
    const stored = creation.getReceipt(actor.id, commandId);
    if (stored) {
      const { receipt, duplicateSourceId } = stored;
      const originalCreation = duplicateSourceId === undefined && receipt.kind === 'created';
      const replay =
        originalCreation && receipt.board.title === title && receipt.folderId === folderId;

      return replay ? receipt : { kind: 'rejected', commandId, reason: 'commandIdReuse' };
    }
    if (title === undefined) {
      return { kind: 'rejected', commandId, reason: 'invalidTitle' };
    }
    if (!hasFolder(creation, actor.id, folderId)) {
      return { kind: 'rejected', commandId, reason: 'folderNotFound' };
    }

    const created = newBoard(services, commandId, title, folderId);
    creation.saveBoard(actor.id, created, actor.creationAuthorId);

    return created;
  });
}

export function createCatalogApplication(
  repository: CatalogRepository,
  services: CatalogServices,
): CatalogApplication {
  const readThumbnail = createCatalogThumbnailReader(repository);

  return {
    listBoards: (actor, request) => listBoards(repository, actor, request),
    listTrashedBoards: (actor, request) => listTrashedBoards(repository, actor, request),
    listWorks: (actor, request) => listWorks(repository, actor, request),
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
