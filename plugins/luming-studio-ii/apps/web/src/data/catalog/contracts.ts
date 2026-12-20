import type { UnaryPost } from '../rpc/unary.js';

export type CatalogSortOrder = 'recent' | 'title';

export const defaultCatalogTagColor = '#64748B';

export interface CatalogPurpose {
  readonly purposeId: string;
  readonly name: string;
  readonly retired: boolean;
  readonly version: bigint;
  readonly color?: string;
  readonly affectedWorks?: number;
}

export interface CatalogProject {
  readonly projectId: string;
  readonly name: string;
  readonly archived: boolean;
  readonly hostRef?: {
    readonly hostId: string;
    readonly projectId: string;
    readonly path?: string;
  };
}

export interface CatalogPurposeInput {
  readonly action:
    | 'create'
    | 'update'
    | 'attach'
    | 'detach'
    | 'previewRetire'
    | 'retire'
    | 'undoRetire';
  readonly projectId: string;
  readonly purposeId?: string;
  readonly name?: string;
  readonly color?: string;
  readonly commandId?: string;
  readonly expectedVersion?: bigint;
  readonly workId?: string;
  readonly workKind?: CatalogWork['kind'];
}

export interface CatalogProjectService {
  resolve(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<{ project?: CatalogProject; purposes: readonly CatalogPurpose[] }>;
  list(
    input: { includeArchived: boolean; pageSize: number; offset?: number },
    signal?: AbortSignal,
  ): Promise<{ projects: readonly CatalogProject[]; nextOffset?: number }>;
  managePurpose(
    input: CatalogPurposeInput,
    signal?: AbortSignal,
  ): Promise<{
    purpose?: CatalogPurpose;
    affectedWorks: number;
    created?: boolean;
    purposes: readonly CatalogPurpose[];
    catalogCursor?: string;
  }>;
}

interface CatalogListing {
  readonly title: string;
  readonly updatedAtMillis?: bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
  readonly folderId?: string;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly purposes?: readonly CatalogPurpose[];
}

export interface CatalogBoardSummary extends CatalogListing {
  readonly boardId: string;
  readonly canManage?: boolean;
  readonly previewRevision?: bigint;
}

export interface CatalogHtmlPageSummary extends CatalogListing {
  readonly headRevision?: bigint;
  readonly pageId: string;
  readonly canManage: boolean;
}

interface CatalogWorkbookPreviewRow {
  readonly values: readonly string[];
}

interface CatalogWorkbookPreview {
  readonly sheetName: string;
  readonly columns: readonly string[];
  readonly rows: readonly CatalogWorkbookPreviewRow[];
}

export interface CatalogWorkbookSummary extends Omit<CatalogHtmlPageSummary, 'pageId'> {
  readonly workbookId: string;
  readonly preview?: CatalogWorkbookPreview;
}

export interface CatalogDocumentPreviewLine {
  readonly kind: 'heading' | 'text' | 'table' | 'figure';
  readonly text: string;
}

export interface CatalogDocumentSummary extends Omit<CatalogHtmlPageSummary, 'pageId'> {
  readonly documentId: string;
  readonly preview?: { readonly lines: readonly CatalogDocumentPreviewLine[] };
}

export type CatalogWork =
  | { readonly kind: 'board'; readonly board: CatalogBoardSummary }
  | { readonly kind: 'htmlPage'; readonly page: CatalogHtmlPageSummary }
  | { readonly kind: 'workbook'; readonly workbook: CatalogWorkbookSummary }
  | { readonly kind: 'document'; readonly documentEntry: CatalogDocumentSummary };

export type CatalogWorkItem = CatalogWork & { readonly trashedAtMillis?: bigint };

export interface CatalogWorkPage {
  readonly items: readonly CatalogWorkItem[];
  readonly nextCursor?: string;
  readonly catalogCursor?: string;
}

export type CatalogHtmlPageOperation =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

interface CatalogManageHtmlPage {
  readonly pageId: string;
  readonly commandId: string;
  readonly expectedEntryVersion: bigint;
  readonly operation: CatalogHtmlPageOperation;
}

export interface CatalogHtmlPageActions {
  readonly manage: (input: CatalogManageHtmlPage, signal?: AbortSignal) => Promise<unknown>;
}

export interface CatalogWorkbookActions {
  readonly manage: (
    input: Omit<CatalogManageHtmlPage, 'pageId'> & { readonly workbookId: string },
    signal?: AbortSignal,
  ) => Promise<unknown>;
}

export interface CatalogDocumentActions {
  readonly manage: (
    input: Omit<CatalogManageHtmlPage, 'pageId'> & { readonly documentId: string },
    signal?: AbortSignal,
  ) => Promise<unknown>;
}

export type CatalogTagFilter =
  | { readonly ids: readonly string[]; readonly match: 'all' | 'any' }
  | { readonly untaggedOnly: true };

export interface CatalogListRequest {
  readonly folderId?: string;
  readonly includeDescendants?: boolean;
  readonly includeWorkbooks?: boolean;
  readonly includeDocuments?: boolean;
  readonly projectId?: string;
  readonly tagFilter?: CatalogTagFilter;
  readonly workKind?: CatalogWork['kind'];
  readonly unassignedOnly?: boolean;
  readonly query: string;
  readonly order: CatalogSortOrder;
  readonly pageSize: number;
  readonly cursor?: string;
  readonly pinnedOnly?: boolean;
}

export interface CatalogThumbnailRequest {
  readonly boardId: string;
  readonly revision: bigint;
  readonly trashed: boolean;
}

export type ReadCatalogThumbnail = (
  request: CatalogThumbnailRequest,
  signal?: AbortSignal,
) => Promise<string | undefined>;

export interface CatalogPage {
  readonly boards: readonly CatalogBoardSummary[];
  readonly nextCursor?: string;
  readonly catalogCursor?: string;
}

export type ObserveCatalogVisibility = (listener: (visible: boolean) => void) => () => void;

export interface CatalogCreateRequest {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string;
  readonly projectId?: string;
  readonly tagIds?: readonly string[];
}

export interface CatalogDuplicateRequest {
  readonly commandId: string;
  readonly sourceBoardId: string;
}

export type CatalogRejectionReason =
  | 'invalidTitle'
  | 'commandIdReuse'
  | 'forbidden'
  | 'entryVersionChanged'
  | 'stateChanged'
  | 'invalidCommand'
  | 'folderNotFound'
  | 'unknown';

export type CatalogReceipt =
  | {
      readonly kind: 'created';
      readonly commandId: string;
      readonly board: CatalogBoardSummary;
      readonly folderId?: string;
    }
  | {
      readonly kind: 'rejected';
      readonly commandId: string;
      readonly reason: CatalogRejectionReason;
    };

export type CatalogPost = UnaryPost;

export interface CatalogFolder {
  readonly projectId?: string;
  readonly folderId: string;
  readonly name: string;
}

export type CatalogFolderItem =
  | { readonly kind: 'folder'; readonly folder: CatalogFolder; readonly hasChildFolders?: boolean }
  | CatalogWork;

export interface CatalogFolderPage {
  readonly path: readonly CatalogFolder[];
  readonly items: readonly CatalogFolderItem[];
  readonly nextOffset?: number;
}

export interface CatalogFolderService {
  listFolder(
    request: {
      readonly folderId?: string;
      readonly pageSize: number;
      readonly offset?: number;
      readonly includeHtmlPages?: boolean;
      readonly includeWorkbooks?: boolean;
      readonly includeDocuments?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<CatalogFolderPage>;
  createFolder(
    request: { readonly folderId: string; readonly parentFolderId?: string; readonly name: string },
    signal?: AbortSignal,
  ): Promise<CatalogFolder>;
  renameFolder(
    request: { readonly folderId: string; readonly name: string },
    signal?: AbortSignal,
  ): Promise<CatalogFolder>;
  moveBoardToFolder(
    request: { readonly boardId: string; readonly folderId?: string },
    signal?: AbortSignal,
  ): Promise<void>;
}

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

export interface FolderPurgeReceipt {
  readonly batchId: string;
  readonly counts: FolderContentCounts;
}

export interface FolderPurgePreview extends FolderPurgeReceipt {
  readonly version: string;
  readonly works: readonly {
    readonly title: string;
    readonly kind: CatalogWork['kind'];
    readonly folderPath: readonly string[];
  }[];
}

export interface CatalogFolderLifecycle {
  preview(folderId: string, signal?: AbortSignal): Promise<FolderDeletePreview>;
  delete(
    input: {
      folderId: string;
      recursive: boolean;
      expectedVersion: string;
      commandId: string;
    },
    signal?: AbortSignal,
  ): Promise<FolderDeleteResult>;
  list(
    input: { pageSize: number; cursor?: string; offset?: number; projectId?: string },
    signal?: AbortSignal,
  ): Promise<{
    batches: readonly DeletedCatalogFolder[];
    nextCursor?: string;
    nextOffset?: number;
  }>;
  restore(
    input: { batchId: string; commandId: string },
    signal?: AbortSignal,
  ): Promise<CatalogFolder>;
  previewPurge(input: { batchId: string }, signal?: AbortSignal): Promise<FolderPurgePreview>;
  purge(
    input: { batchId: string; expectedVersion: string; commandId: string },
    signal?: AbortSignal,
  ): Promise<FolderPurgeReceipt>;
}

export interface BoardCatalogService {
  readonly projects?: CatalogProjectService;
  readonly folderLifecycle?: CatalogFolderLifecycle;
  readonly folders?: CatalogFolderService;
  readonly observeOnline?: (listener: () => void) => () => void;
  listBoards(request: CatalogListRequest, signal?: AbortSignal): Promise<CatalogPage>;
  listWorks?(request: CatalogListRequest, signal?: AbortSignal): Promise<CatalogWorkPage>;
  watchChanges?(cursor: string, onChange: (cursor: string) => void, signal: AbortSignal): void;
  readonly getBoardThumbnail?: ReadCatalogThumbnail;
  createBoard(request: CatalogCreateRequest, signal?: AbortSignal): Promise<CatalogReceipt>;
  duplicateBoard?(request: CatalogDuplicateRequest, signal?: AbortSignal): Promise<CatalogReceipt>;
  getReceipt(commandId: string, signal?: AbortSignal): Promise<CatalogReceipt | undefined>;
}

export interface TrashedBoardSummary {
  readonly board: CatalogBoardSummary;
  readonly trashedAtMillis: bigint;
}

export interface TrashedCatalogPage {
  readonly boards: readonly TrashedBoardSummary[];
  readonly nextCursor?: string;
}

type CatalogManageOperation =
  | { readonly kind: 'rename'; readonly title: string }
  | { readonly kind: 'pin'; readonly pinned: boolean }
  | { readonly kind: 'trash' }
  | { readonly kind: 'restore' };

export interface CatalogManageRequest {
  readonly commandId: string;
  readonly boardId: string;
  readonly expectedEntryVersion: bigint;
  readonly operation: CatalogManageOperation;
}

export interface CatalogPurgeTarget {
  readonly boardId: string;
  readonly expectedEntryVersion: bigint;
}

export interface CatalogPurgeRequest {
  readonly commandId: string;
  readonly targets: readonly CatalogPurgeTarget[];
}

export type CatalogManagementRejectionReason = CatalogRejectionReason;

export type CatalogPurgeItemResult =
  | { readonly boardId: string; readonly deleted: true }
  | {
      readonly boardId: string;
      readonly deleted: false;
      readonly reason: CatalogManagementRejectionReason;
    };

export type CatalogManagementReceipt =
  | { readonly kind: 'changed'; readonly commandId: string; readonly board: CatalogBoardSummary }
  | {
      readonly kind: 'purged';
      readonly commandId: string;
      readonly items: readonly CatalogPurgeItemResult[];
    }
  | {
      readonly kind: 'rejected';
      readonly commandId: string;
      readonly reason: CatalogManagementRejectionReason;
    };

export interface CatalogManagementService {
  listTrashedBoards(request: CatalogListRequest, signal?: AbortSignal): Promise<TrashedCatalogPage>;
  listTrashedWorks?(request: CatalogListRequest, signal?: AbortSignal): Promise<CatalogWorkPage>;
  manageBoard(
    request: CatalogManageRequest,
    signal?: AbortSignal,
  ): Promise<CatalogManagementReceipt>;
  purgeBoards(
    request: CatalogPurgeRequest,
    signal?: AbortSignal,
  ): Promise<CatalogManagementReceipt>;
  getReceipt(
    commandId: string,
    signal?: AbortSignal,
  ): Promise<CatalogManagementReceipt | undefined>;
}
