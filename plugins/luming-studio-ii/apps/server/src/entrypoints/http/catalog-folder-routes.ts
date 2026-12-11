import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  CatalogDocumentPreviewLineKind,
  type CatalogWorkbookPreviewSchema,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type {
  CatalogApplication,
  CatalogBoardSummary,
  CatalogWork,
} from '../../modules/catalog/application/index.js';
import { WhiteboardAccessError } from '../../modules/whiteboard/application/index.js';
import { HttpRequestError, requireId } from './request.js';
import { unaryRoute, type HttpActor, type RouteEntry } from './unary-route.js';

export function requireLocalCatalogActor(actor: HttpActor): void {
  if (actor.kind === 'agent' || actor.guestScope !== undefined) {
    throw new WhiteboardAccessError();
  }
}

export function toBoardSummary(board: CatalogBoardSummary) {
  return { ...board, purposes: [...(board.purposes ?? [])] };
}

type WorkbookPreview = MessageInitShape<typeof CatalogWorkbookPreviewSchema>;
type WorkbookTarget = Extract<CatalogWork, { kind: 'workbook' }>['workbook'];

const documentPreviewKind = {
  heading: CatalogDocumentPreviewLineKind.HEADING,
  text: CatalogDocumentPreviewLineKind.TEXT,
  table: CatalogDocumentPreviewLineKind.TABLE,
  figure: CatalogDocumentPreviewLineKind.FIGURE,
} as const;

export type CatalogWorkbookPreviewReader = (
  actorId: string,
  targets: readonly WorkbookTarget[],
) => ReadonlyMap<string, WorkbookPreview>;

export function catalogWorkbookPreviews(
  reader: CatalogWorkbookPreviewReader | undefined,
  actorId: string,
  works: readonly (CatalogWork | { readonly kind: 'folder' })[],
) {
  const targets = works.flatMap((work) => (work.kind === 'workbook' ? [work.workbook] : []));
  return reader?.(actorId, targets);
}

export function toCatalogWorkCase(
  work: CatalogWork,
  previews?: ReadonlyMap<string, WorkbookPreview>,
) {
  if (work.kind === 'board') {
    return { case: 'board' as const, value: toBoardSummary(work.board) };
  }
  if (work.kind === 'workbook') {
    return {
      case: 'workbook' as const,
      value: {
        ...work.workbook,
        purposes: [...(work.workbook.purposes ?? [])],
        preview: previews?.get(work.workbook.workbookId),
      },
    };
  }

  if (work.kind === 'document') {
    const { preview, ...document } = work.document;
    return {
      case: 'document' as const,
      value: {
        ...document,
        purposes: [...(document.purposes ?? [])],
        preview: preview && {
          lines: preview.map(({ kind, text }) => ({ kind: documentPreviewKind[kind], text })),
        },
      },
    };
  }

  return {
    case: 'htmlPage' as const,
    value: { ...work.htmlPage, purposes: [...(work.htmlPage.purposes ?? [])] },
  };
}

function requireAvailableFolder<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new WhiteboardAccessError();
  }

  return value;
}

function requireExistingFolder<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new HttpRequestError(404, 'The catalog folder was not found.');
  }

  return value;
}

export function createCatalogFolderRoutes(
  application: CatalogApplication,
  readPreviews?: CatalogWorkbookPreviewReader,
): readonly RouteEntry[] {
  const { listFolder, createFolder, renameFolder, moveBoardToFolder } = BoardCatalogService.method;

  return [
    unaryRoute(listFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      const result = requireAvailableFolder(application.listFolder(actor, request));
      const previews = request.includeWorkbookPreviews
        ? catalogWorkbookPreviews(readPreviews, actor.id, result.items)
        : undefined;

      return {
        path: [...result.path],
        items: result.items.map((item) =>
          item.kind === 'folder'
            ? {
                item: { case: 'folder' as const, value: item.folder },
                hasChildFolders: item.hasChildFolders,
              }
            : { item: toCatalogWorkCase(item, previews) },
        ),
        nextOffset: result.nextOffset,
      };
    }),
    unaryRoute(createFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      const folder = requireExistingFolder(application.createFolder(actor, request));

      return { folder };
    }),
    unaryRoute(renameFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      const folder = requireExistingFolder(application.renameFolder(actor, request));

      return { folder };
    }),
    unaryRoute(moveBoardToFolder, (actor, { boardId, folderId, projectId, hostRef }) => {
      requireLocalCatalogActor(actor);
      const result = application.moveBoardToFolder(actor, {
        boardId: requireId(boardId),
        folderId,
        projectId,
        hostRef,
      });

      if (result.kind === 'forbidden') {
        throw new WhiteboardAccessError();
      }
      if (result.kind !== 'moved') {
        throw new HttpRequestError(404, 'The catalog board or folder was not found.');
      }

      return { boardId: result.boardId, folderId: result.folderId, projectId: result.projectId };
    }),
  ];
}
