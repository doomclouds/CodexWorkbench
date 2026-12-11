import { create, type MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  BoardLifecycleAction,
  BoardSortOrder,
  CatalogCommandReceiptSchema,
  CatalogRejectionReason,
  CatalogTagMatch,
  type CatalogCommandReceipt,
  type CatalogTagFilter,
  type GetCatalogCommandReceiptResponseSchema,
  type ManageBoardRequest,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type {
  CatalogApplication,
  CatalogChangeEvents,
  CatalogReceipt,
  CatalogRejectionReason as ApplicationRejection,
  CatalogWorksRequest,
  ManageBoardCommand,
} from '../../modules/catalog/application/index.js';
import { WhiteboardAccessError } from '../../modules/whiteboard/application/index.js';
import {
  catalogWorkbookPreviews,
  createCatalogFolderRoutes,
  requireLocalCatalogActor,
  toBoardSummary,
  toCatalogWorkCase,
  type CatalogWorkbookPreviewReader,
} from './catalog-folder-routes.js';
import {
  catalogWorkKind,
  createFolderLifecycleRoutes,
  createProjectCatalogRoutes,
} from './catalog-library-routes.js';
import { createCatalogPreferenceRoutes } from './catalog-preferences.js';
import { HttpRequestError, requireId } from './request.js';
import { unaryRoute, type RouteEntry } from './unary-route.js';

type ReceiptResponseInit = MessageInitShape<typeof GetCatalogCommandReceiptResponseSchema>;
type ReceiptOutcomeInit = NonNullable<
  MessageInitShape<typeof CatalogCommandReceiptSchema>['outcome']
>;
type ManageOperation = ManageBoardCommand['operation'];

function readTagFilter(filter: CatalogTagFilter | undefined): CatalogWorksRequest['tagFilter'] {
  if (!filter) {
    return undefined;
  }

  const { ids, match, untaggedOnly } = filter;
  if (untaggedOnly && !ids.length && match === CatalogTagMatch.UNSPECIFIED) {
    return { untaggedOnly: true };
  }
  if (!untaggedOnly && (match === CatalogTagMatch.ALL || match === CatalogTagMatch.ANY)) {
    return { ids, match: match === CatalogTagMatch.ALL ? 'all' : 'any' };
  }

  throw new HttpRequestError(400, 'Choose all tags, any tags, or untagged works.');
}

const catalogRejections: Record<ApplicationRejection, CatalogRejectionReason> = {
  invalidTitle: CatalogRejectionReason.INVALID_TITLE,
  commandIdReuse: CatalogRejectionReason.COMMAND_ID_REUSE,
  forbidden: CatalogRejectionReason.FORBIDDEN,
  entryVersionChanged: CatalogRejectionReason.ENTRY_VERSION_CHANGED,
  stateChanged: CatalogRejectionReason.STATE_CHANGED,
  invalidCommand: CatalogRejectionReason.INVALID_COMMAND,
  folderNotFound: CatalogRejectionReason.FOLDER_NOT_FOUND,
};

function toSortOrder(order: BoardSortOrder): 'recent' | 'title' {
  switch (order) {
    case BoardSortOrder.UNSPECIFIED:
    case BoardSortOrder.RECENT:
      return 'recent';
    case BoardSortOrder.TITLE:
      return 'title';
    default:
      throw new HttpRequestError(400, 'Unsupported board sort order');
  }
}

function toReceiptOutcome(receipt: CatalogReceipt): ReceiptOutcomeInit {
  switch (receipt.kind) {
    case 'created':
      return { case: 'created', value: toBoardSummary(receipt.board) };
    case 'changed':
      return { case: 'changed', value: toBoardSummary(receipt.board) };
    case 'purged':
      return {
        case: 'purged',
        value: {
          items: receipt.items.map((item) => ({
            boardId: item.boardId,
            outcome: item.deleted
              ? { case: 'deleted', value: true }
              : { case: 'rejected', value: { reason: catalogRejections[item.reason] } },
          })),
        },
      };
    case 'rejected':
      return { case: 'rejected', value: { reason: catalogRejections[receipt.reason] } };
  }
}

function toCatalogReceipt(receipt: CatalogReceipt): CatalogCommandReceipt {
  return create(CatalogCommandReceiptSchema, {
    commandId: receipt.commandId,
    outcome: toReceiptOutcome(receipt),
    folderId: receipt.kind === 'created' ? receipt.folderId : undefined,
  });
}

function requireEntryVersion(value: bigint | undefined): bigint {
  if (value === undefined) {
    throw new HttpRequestError(400, 'Catalogue entry version is required');
  }

  return value;
}

function requireThumbnailRevision(revision: bigint | undefined): bigint {
  if (revision === undefined) {
    throw new HttpRequestError(400, 'The saved preview revision is required.');
  }

  return revision;
}

function toManageOperation(operation: ManageBoardRequest['operation']): ManageOperation {
  switch (operation.case) {
    case 'title':
      return { kind: 'rename', title: operation.value };
    case 'pinned':
      return { kind: 'pin', pinned: operation.value };
    case 'lifecycle':
      if (operation.value === BoardLifecycleAction.TRASH) {
        return { kind: 'trash' };
      }
      if (operation.value === BoardLifecycleAction.RESTORE) {
        return { kind: 'restore' };
      }

      throw new HttpRequestError(400, 'Unsupported catalogue lifecycle action');
    case undefined:
      throw new HttpRequestError(400, 'Catalogue operation is required');
  }
}

export const boardCreateRoutePath =
  '/' + BoardCatalogService.typeName + '/' + BoardCatalogService.method.createBoard.name;

export function createCatalogRoutes(
  application: CatalogApplication,
  changes?: CatalogChangeEvents,
  readPreviews?: CatalogWorkbookPreviewReader,
): readonly RouteEntry[] {
  const {
    listBoards,
    listTrashedBoards,
    listWorks,
    listWorkTags,
    getBoardThumbnail,
    createBoard,
    duplicateBoard,
    manageBoard,
    purgeBoards,
    getCatalogCommandReceipt,
  } = BoardCatalogService.method;

  return [
    ...createCatalogFolderRoutes(application, readPreviews),
    ...createProjectCatalogRoutes(application, changes),
    ...createFolderLifecycleRoutes(application),
    ...createCatalogPreferenceRoutes(application),
    unaryRoute(listBoards, (actor, request) => {
      const { query, order, pageSize, cursor, pinnedOnly, offset, maxPurposesPerWork } = request;
      const result = application.listBoards(actor, {
        query,
        order: toSortOrder(order),
        pageSize,
        cursor,
        pinnedOnly,
        offset,
        maxPurposesPerWork,
      });

      return {
        boards: result.boards.map(toBoardSummary),
        nextCursor: result.nextCursor,
        catalogCursor: changes?.cursor,
      };
    }),
    unaryRoute(listTrashedBoards, (actor, request) => {
      const { query, order, pageSize, cursor, pinnedOnly, offset, maxPurposesPerWork } = request;
      const result = application.listTrashedBoards(actor, {
        query,
        order: toSortOrder(order),
        pageSize,
        cursor,
        pinnedOnly,
        offset,
        maxPurposesPerWork,
      });

      return {
        boards: result.boards.map(({ board, trashedAtMillis }) => ({
          board: toBoardSummary(board),
          trashedAtMillis,
        })),
        nextCursor: result.nextCursor,
      };
    }),
    unaryRoute(listWorks, (actor, request) => {
      requireLocalCatalogActor(actor);
      const { query, order, pageSize, cursor, pinnedOnly, offset, trashed, maxPurposesPerWork } =
        request;
      const result = application.listWorks(actor, {
        query,
        order: toSortOrder(order),
        pageSize,
        cursor,
        pinnedOnly,
        offset,
        trashed,
        maxPurposesPerWork,
        projectId: request.projectId,
        unassignedOnly: request.unassignedOnly,
        kinds: request.kinds.map(catalogWorkKind),
        includeWorkbooks: request.includeWorkbooks,
        includeDocuments: request.includeDocuments,
        purposeIds: request.purposeIds.length ? request.purposeIds : undefined,
        tagFilter: readTagFilter(request.tagFilter),
      });
      const previews = request.includeWorkbookPreviews
        ? catalogWorkbookPreviews(readPreviews, actor.id, result.items)
        : undefined;

      return {
        items: result.items.map((work) => ({
          item: toCatalogWorkCase(work, previews),
          trashedAtMillis: work.trashedAtMillis,
        })),
        nextCursor: result.nextCursor,
        catalogCursor: changes?.cursor,
      };
    }),
    unaryRoute(listWorkTags, (actor, { projectId, workKind, workId, pageSize, offset }) => {
      requireLocalCatalogActor(actor);
      const result = application.listWorkTags(actor, {
        projectId: requireId(projectId),
        workKind: catalogWorkKind(workKind),
        workId: requireId(workId),
        pageSize,
        offset,
      });

      if (!result) {
        throw new HttpRequestError(404, 'The work was not found in the requested project.');
      }

      return { tags: [...result.tags], nextOffset: result.nextOffset };
    }),
    unaryRoute(getBoardThumbnail, (actor, { boardId, revision, trashed }) => {
      const result = application.getBoardThumbnail(actor, {
        boardId: requireId(boardId),
        revision: requireThumbnailRevision(revision),
        trashed,
      });

      if (result.kind === 'forbidden') {
        throw new WhiteboardAccessError();
      }

      return { thumbnail: result.kind === 'thumbnail' ? result.thumbnail : undefined };
    }),
    unaryRoute(createBoard, (actor, request) => {
      const agentWithoutAuthor = actor.kind === 'agent' && !actor.creationAuthorId;
      if (actor.guestScope !== undefined || agentWithoutAuthor) {
        throw new WhiteboardAccessError();
      }

      const receipt = application.createBoard(
        {
          id: actor.id,
          creationAuthorId: actor.kind === 'agent' ? actor.creationAuthorId : undefined,
        },
        {
          commandId: requireId(request.commandId),
          title: request.title,
          folderId: request.folderId,
          projectId: request.projectId,
          hostRef: request.hostRef,
          purposeNames: request.purposeNames,
          tagIds: request.tagIds,
        },
      );

      return { receipt: toCatalogReceipt(receipt) };
    }),
    unaryRoute(duplicateBoard, (actor, request) => {
      const receipt = application.duplicateBoard(actor, {
        commandId: requireId(request.commandId),
        sourceBoardId: requireId(request.sourceBoardId),
      });

      return { receipt: toCatalogReceipt(receipt) };
    }),
    unaryRoute(manageBoard, (actor, request) => {
      const receipt = application.manageBoard(actor, {
        commandId: requireId(request.commandId),
        boardId: requireId(request.boardId),
        expectedEntryVersion: requireEntryVersion(request.expectedEntryVersion),
        operation: toManageOperation(request.operation),
      });

      return { receipt: toCatalogReceipt(receipt) };
    }),
    unaryRoute(purgeBoards, (actor, request) => {
      const receipt = application.purgeBoards(actor, {
        commandId: requireId(request.commandId),
        targets: request.targets.map(({ boardId, expectedEntryVersion }) => ({
          boardId: requireId(boardId),
          expectedEntryVersion: requireEntryVersion(expectedEntryVersion),
        })),
      });

      return { receipt: toCatalogReceipt(receipt) };
    }),
    unaryRoute(getCatalogCommandReceipt, (actor, request): ReceiptResponseInit => {
      const commandId = requireId(request.commandId);
      const receipt = application.getReceipt(actor, commandId);

      return {
        result: receipt
          ? { case: 'receipt', value: toCatalogReceipt(receipt) }
          : { case: 'notRecorded', value: { commandId } },
      };
    }),
  ];
}
