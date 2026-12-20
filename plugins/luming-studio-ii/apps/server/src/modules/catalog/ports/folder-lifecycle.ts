import type { CatalogFolder, CatalogWorkKind } from '../domain/index.js';

export interface FolderContentCounts {
  readonly folders: number;
  readonly boards: number;
  readonly htmlPages: number;
  readonly workbooks: number;
  readonly documents?: number;
}

export interface FolderDeletePreview {
  readonly folder: CatalogFolder;
  readonly parentFolderId?: string;
  readonly direct: FolderContentCounts;
  readonly recursive: FolderContentCounts;
  readonly version: string;
  readonly conflicts: readonly string[];
}

export interface DeletedCatalogFolder {
  readonly batchId: string;
  readonly folder: CatalogFolder;
  readonly parentFolderId?: string;
  readonly recursive: boolean;
  readonly counts: FolderContentCounts;
  readonly trashedAtMillis: bigint;
  readonly originalProjectId?: string;
  readonly originalProjectName?: string;
  readonly originalPath: readonly CatalogFolder[];
}

export type FolderDeleteResult = DeletedCatalogFolder | { readonly purgedBatchId: string };

export interface DeleteFolderCommand {
  readonly folderId: string;
  readonly commandId: string;
  readonly expectedVersion: string;
  readonly recursive: boolean;
}

export interface RestoreFolderCommand {
  readonly batchId: string;
  readonly commandId: string;
}

export interface PurgeFolderCommand extends RestoreFolderCommand {
  readonly expectedVersion: string;
}

export interface FolderPurgeReceipt {
  readonly batchId: string;
  readonly counts: FolderContentCounts;
}

export interface FolderPurgePreview extends FolderPurgeReceipt {
  readonly version: string;
  readonly works: readonly {
    readonly title: string;
    readonly kind: CatalogWorkKind;
    readonly folderPath: readonly string[];
  }[];
}

export interface DeletedFoldersLookup {
  readonly projectId?: string;
  readonly pageSize: number;
  readonly offset?: number;
}

export interface DeletedFoldersPosition {
  readonly batchId: string;
  readonly trashedAtMillis: bigint;
}

export interface DeletedFoldersPage {
  readonly batches: DeletedCatalogFolder[];
  readonly nextOffset?: number;
  readonly nextPosition?: DeletedFoldersPosition;
}

export interface FolderLifecycleRepository {
  previewFolderDelete(actorId: string, folderId: string): FolderDeletePreview;
  deleteFolder(actorId: string, command: DeleteFolderCommand, now: number): FolderDeleteResult;
  restoreFolder(actorId: string, command: RestoreFolderCommand, now: number): CatalogFolder;
  previewFolderPurge(actorId: string, batchId: string): FolderPurgePreview;
  purgeFolder(actorId: string, command: PurgeFolderCommand): FolderPurgeReceipt;
  listDeletedFolders(
    actorId: string,
    lookup: DeletedFoldersLookup,
    position?: DeletedFoldersPosition,
  ): DeletedFoldersPage;
}
