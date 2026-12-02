import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { CatalogApplication } from '../../modules/catalog/application/index.js';
import { WhiteboardAccessError } from '../../modules/whiteboard/application/index.js';
import { HttpRequestError, requireId } from './request.js';
import { unaryRoute, type HttpActor, type RouteEntry } from './unary-route.js';

function requireLocalFolderActor(actor: HttpActor): void {
  if (actor.kind === 'agent' || actor.guestScope !== undefined) {
    throw new WhiteboardAccessError();
  }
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

export function createCatalogFolderRoutes(application: CatalogApplication): readonly RouteEntry[] {
  const { listFolder, createFolder, renameFolder, moveBoardToFolder } = BoardCatalogService.method;

  return [
    unaryRoute(listFolder, (actor, request) => {
      requireLocalFolderActor(actor);
      const result = requireAvailableFolder(application.listFolder(actor, request));

      return {
        path: [...result.path],
        items: result.items.map((item) => ({
          item:
            item.kind === 'folder'
              ? { case: 'folder' as const, value: item.folder }
              : { case: 'board' as const, value: item.board },
        })),
        nextOffset: result.nextOffset,
      };
    }),
    unaryRoute(createFolder, (actor, request) => {
      requireLocalFolderActor(actor);
      const folder = requireExistingFolder(application.createFolder(actor, request));

      return { folder };
    }),
    unaryRoute(renameFolder, (actor, request) => {
      requireLocalFolderActor(actor);
      const folder = requireExistingFolder(application.renameFolder(actor, request));

      return { folder };
    }),
    unaryRoute(moveBoardToFolder, (actor, { boardId, folderId }) => {
      requireLocalFolderActor(actor);
      const result = application.moveBoardToFolder(actor, {
        boardId: requireId(boardId),
        folderId,
      });

      if (result.kind === 'forbidden') {
        throw new WhiteboardAccessError();
      }
      if (result.kind !== 'moved') {
        throw new HttpRequestError(404, 'The catalog board or folder was not found.');
      }

      return { boardId: result.boardId, folderId: result.folderId };
    }),
  ];
}
