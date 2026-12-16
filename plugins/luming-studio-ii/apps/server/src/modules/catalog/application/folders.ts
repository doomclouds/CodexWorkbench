import { normalizeBoardTitle } from '../domain/index.js';
import type { CatalogFolder, CatalogFolderContents, CatalogHostRef } from '../domain/index.js';
import type { CatalogRepository, CatalogWriter } from '../ports/index.js';
import { CatalogQueryError } from './cursor.js';
import { maxCatalogOffset, validateCatalogPagination } from './pagination.js';

export interface CatalogFolderListRequest {
  readonly projectId?: string;
  readonly folderId?: string;
  readonly includeHtmlPages?: boolean;
  readonly includeWorkbooks?: boolean;
  readonly includeDocuments?: boolean;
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
  readonly projectId?: string;
  readonly boardId: string;
  readonly folderId?: string;
  readonly hostRef?: CatalogHostRef;
}

export type MoveCatalogBoardResult =
  | {
      readonly kind: 'moved';
      readonly boardId: string;
      readonly folderId?: string;
      readonly projectId?: string;
    }
  | { readonly kind: 'notFound' | 'forbidden' };

const folderIdentifier = /^[A-Za-z0-9_-]{1,128}$/u;

export function requireFolderId(value: string): string {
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
    ...(request.projectId !== undefined && { projectId: requireFolderId(request.projectId) }),
    ...(request.includeHtmlPages && { includeHtmlPages: true }),
    ...(request.includeWorkbooks && { includeWorkbooks: true }),
    ...(request.includeDocuments && { includeDocuments: true }),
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
  const parentFolderId = optionalFolderId(request.parentFolderId ?? request.projectId);
  const name = requireFolderName(request.name);

  return repository.write((writer) => {
    if (!hasFolder(writer, actorId, parentFolderId)) {
      return undefined;
    }

    const placement = parentFolderId
      ? writer.preparePlacement(actorId, { projectId: request.projectId }, parentFolderId)
      : {};
    const folder = {
      folderId,
      name,
      ...(placement.projectId && { projectId: placement.projectId }),
    };
    const existing = writer.readFolder(actorId, folderId);
    if (existing) {
      if (existing.parentFolderId !== parentFolderId) {
        throw new CatalogQueryError('The catalog folder identifier already has another parent.');
      }

      return {
        ...folder,
        name: existing.name,
        ...(existing.projectId && { projectId: existing.projectId }),
      };
    }

    writer.saveFolder(actorId, { folderId, parentFolderId, name });

    return folder;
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
    if (existing.projectId === folderId) {
      throw new CatalogQueryError('Project names follow the host.');
    }

    if (existing.name !== name) {
      writer.renameFolder(actorId, { folderId, name });
    }

    const { projectId } = writer.preparePlacement(actorId, {}, folderId);
    return { folderId, name, ...(projectId && { projectId }) };
  });
}

export function moveBoardToFolder(
  repository: CatalogRepository,
  actorId: string,
  { boardId, folderId: target, projectId, hostRef }: MoveCatalogBoardRequest,
): MoveCatalogBoardResult {
  const folderId = target || projectId || undefined;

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

    const placement = writer.assertMove(actorId, boardId, folderId, projectId, hostRef);
    writer.placeBoard(actorId, boardId, placement.folderId);

    return { kind: 'moved', boardId, ...placement };
  });
}
