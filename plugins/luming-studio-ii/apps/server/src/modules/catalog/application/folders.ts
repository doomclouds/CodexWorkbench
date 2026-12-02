import { normalizeBoardTitle } from '../domain/index.js';
import type { CatalogFolder, CatalogFolderContents } from '../domain/index.js';
import type { CatalogRepository, CatalogWriter } from '../ports/index.js';
import { CatalogQueryError } from './cursor.js';
import { maxCatalogOffset, validateCatalogPagination } from './pagination.js';

export interface CatalogFolderListRequest {
  readonly folderId?: string;
  readonly includeHtmlPages?: boolean;
  readonly pageSize: number;
  readonly offset?: number;
}

export interface CatalogFolderPage extends CatalogFolderContents {
  readonly nextOffset?: number;
}

export interface CreateCatalogFolderRequest extends CatalogFolder {
  readonly parentFolderId?: string;
}

export interface MoveCatalogBoardRequest {
  readonly boardId: string;
  readonly folderId?: string;
}

export type MoveCatalogBoardResult =
  | ({ readonly kind: 'moved' } & MoveCatalogBoardRequest)
  | { readonly kind: 'notFound' | 'forbidden' };

const folderIdentifier = /^[A-Za-z0-9_-]{1,128}$/u;

function requireFolderId(value: string): string {
  if (!folderIdentifier.test(value)) {
    throw new CatalogQueryError('The catalog folder identifier is invalid.');
  }

  return value;
}

function optionalFolderId(value: string | undefined): string | undefined {
  return value ? requireFolderId(value) : undefined;
}

function requireFolderName(value: string): string {
  const trimmed = value.trim();
  const name = trimmed && normalizeBoardTitle(trimmed);
  if (!name) {
    throw new CatalogQueryError('The catalog folder name is invalid.');
  }

  return name;
}

export function hasFolder(writer: CatalogWriter, actorId: string, folderId?: string): boolean {
  return (
    folderId === undefined ||
    (folderIdentifier.test(folderId) && Boolean(writer.readFolder(actorId, folderId)))
  );
}

export function listFolder(
  repository: CatalogRepository,
  actorId: string,
  request: CatalogFolderListRequest,
): CatalogFolderPage | undefined {
  const { pageSize, offset = 0 } = request;
  validateCatalogPagination(pageSize, offset);
  const listing = repository.listFolder({
    actorId,
    folderId: optionalFolderId(request.folderId),
    ...(request.includeHtmlPages && { includeHtmlPages: true }),
    limit: pageSize + 1,
    offset,
  });

  if (!listing) {
    return undefined;
  }

  const next = offset + pageSize;
  const hasMore = listing.items.length > pageSize && next <= maxCatalogOffset;

  return {
    path: listing.path,
    items: listing.items.slice(0, pageSize),
    nextOffset: hasMore ? next : undefined,
  };
}

export function createFolder(
  repository: CatalogRepository,
  actorId: string,
  request: CreateCatalogFolderRequest,
): CatalogFolder | undefined {
  const folderId = requireFolderId(request.folderId);
  const parentFolderId = optionalFolderId(request.parentFolderId);
  const name = requireFolderName(request.name);

  return repository.write((writer) => {
    const existing = writer.readFolder(actorId, folderId);
    if (existing) {
      if (existing.parentFolderId !== parentFolderId) {
        throw new CatalogQueryError('The catalog folder identifier already has another parent.');
      }

      return { folderId, name: existing.name };
    }
    if (!hasFolder(writer, actorId, parentFolderId)) {
      return undefined;
    }

    writer.saveFolder(actorId, { folderId, parentFolderId, name });

    return { folderId, name };
  });
}

export function renameFolder(
  repository: CatalogRepository,
  actorId: string,
  request: CatalogFolder,
): CatalogFolder | undefined {
  const folderId = requireFolderId(request.folderId);
  const name = requireFolderName(request.name);

  return repository.write((writer) => {
    const existing = writer.readFolder(actorId, folderId);
    if (!existing) {
      return undefined;
    }

    if (existing.name !== name) {
      writer.renameFolder(actorId, { folderId, name });
    }

    return { folderId, name };
  });
}

export function moveBoardToFolder(
  repository: CatalogRepository,
  actorId: string,
  { boardId, folderId: target }: MoveCatalogBoardRequest,
): MoveCatalogBoardResult {
  const folderId = target || undefined;

  return repository.write((writer) => {
    const board = writer.getActiveBoard(actorId, boardId);
    if (!board) {
      return { kind: 'notFound' };
    }
    if (!board.canManage) {
      return { kind: 'forbidden' };
    }
    if (!hasFolder(writer, actorId, folderId)) {
      return { kind: 'notFound' };
    }

    writer.placeBoard(actorId, boardId, folderId);

    return { kind: 'moved', boardId, folderId };
  });
}
