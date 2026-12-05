export type CatalogSortOrder = 'recent' | 'title';

export interface CatalogBoardSummary {
  readonly boardId: string;
  readonly title: string;
  readonly updatedAtMillis?: bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
  readonly canManage?: boolean;
  readonly previewRevision?: bigint;
}

export interface CatalogHtmlPageSummary {
  readonly headRevision?: bigint;
  readonly pageId: string;
  readonly title: string;
  readonly updatedAtMillis?: bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
  readonly canManage: boolean;
  readonly folderId?: string;
}

export type CatalogWork =
  | { readonly kind: 'board'; readonly board: CatalogBoardSummary }
  | { readonly kind: 'htmlPage'; readonly page: CatalogHtmlPageSummary };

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

export interface CatalogListRequest {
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

export type CatalogPost = (
  path: string,
  body: Uint8Array,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

export interface CatalogFolder {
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

export interface BoardCatalogService {
  readonly folders?: CatalogFolderService;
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
