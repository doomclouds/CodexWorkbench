export type {
  CatalogHostRef,
  CatalogProject,
  CatalogPurpose,
  ProjectLookup,
  ProjectPage,
  ProjectPageRequest,
  ProjectPlacement,
  ProjectScope,
  PurposeRequest,
  PurposeResult,
  ResolvedProject,
  WorkPlacement,
} from './projects.js';
import type { WorkPlacement, ProjectScope } from './projects.js';

export { CatalogLibraryError } from './library-error.js';

export type CatalogOrder = 'recent' | 'title';

export { renderCatalogThumbnail } from './thumbnail.js';
export type {
  CatalogThumbnail,
  CatalogThumbnailObject,
  CatalogThumbnailRequest,
  CatalogThumbnailResult,
  CatalogThumbnailScene,
} from './thumbnail.js';

export interface CatalogBoardSummary extends WorkPlacement {
  readonly boardId: string;
  readonly title: string;
  readonly updatedAtMillis?: bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
  readonly canManage: boolean;
  readonly previewRevision?: bigint;
}

export interface CatalogFolder {
  readonly projectId?: string;
  readonly folderId: string;
  readonly name: string;
}

export interface CatalogContentEntry extends WorkPlacement {
  readonly title: string;
  readonly updatedAtMillis: bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
}

export type CatalogEntryChange =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | { readonly kind: 'move'; readonly folderId?: string; readonly projectId?: string }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

interface CatalogContentSummary extends CatalogContentEntry {
  readonly headRevision?: bigint;
  readonly canManage: boolean;
}

export interface CatalogHtmlPageSummary extends CatalogContentSummary {
  readonly pageId: string;
}

export interface CatalogWorkbookSummary extends CatalogContentSummary {
  readonly workbookId: string;
}

export interface CatalogDocumentSummary extends CatalogContentSummary {
  readonly documentId: string;
  readonly preview?: readonly CatalogDocumentPreviewLine[] | undefined;
}

export interface CatalogDocumentPreviewLine {
  readonly kind: 'heading' | 'text' | 'table' | 'figure';
  readonly text: string;
}

export type CatalogWorkKind = CatalogWork['kind'];

export type CatalogWork =
  | { readonly kind: 'board'; readonly board: CatalogBoardSummary }
  | { readonly kind: 'htmlPage'; readonly htmlPage: CatalogHtmlPageSummary }
  | { readonly kind: 'workbook'; readonly workbook: CatalogWorkbookSummary }
  | { readonly kind: 'document'; readonly document: CatalogDocumentSummary };

export type CatalogWorkItem = CatalogWork & { readonly trashedAtMillis?: bigint };

export type CatalogFolderItem =
  | { readonly kind: 'folder'; readonly folder: CatalogFolder; readonly hasChildFolders: boolean }
  | CatalogWork;

export interface CatalogFolderContents {
  readonly path: readonly CatalogFolder[];
  readonly items: readonly CatalogFolderItem[];
}

export interface CatalogManagedBoard {
  readonly parentRemoved?: boolean;
  readonly board: CatalogBoardSummary;
  readonly trashedAtMillis?: bigint;
}

export interface CatalogTrashedBoard {
  readonly board: CatalogBoardSummary;
  readonly trashedAtMillis: bigint;
}

export interface CatalogCreatedReceipt {
  readonly kind: 'created';
  readonly commandId: string;
  readonly board: CatalogBoardSummary;
  readonly folderId?: string;
}

export interface CatalogRejectedReceipt {
  readonly kind: 'rejected';
  readonly commandId: string;
  readonly reason: CatalogRejectionReason;
}

export type CatalogRejectionReason =
  | 'invalidTitle'
  | 'commandIdReuse'
  | 'forbidden'
  | 'entryVersionChanged'
  | 'stateChanged'
  | 'invalidCommand'
  | 'folderNotFound';

export interface CatalogChangedReceipt {
  readonly kind: 'changed';
  readonly commandId: string;
  readonly board: CatalogBoardSummary;
}

export type CatalogPurgeItem =
  | { readonly boardId: string; readonly deleted: true }
  | { readonly boardId: string; readonly deleted: false; readonly reason: CatalogRejectionReason };

export interface CatalogPurgedReceipt {
  readonly kind: 'purged';
  readonly commandId: string;
  readonly items: readonly CatalogPurgeItem[];
}

export type CatalogManagementReceipt =
  | CatalogChangedReceipt
  | CatalogPurgedReceipt
  | CatalogRejectedReceipt;

export type CatalogReceipt = CatalogCreatedReceipt | CatalogManagementReceipt;

export type CatalogPosition = Pick<
  CatalogBoardSummary,
  'boardId' | 'title' | 'updatedAtMillis' | 'pinned'
> & { readonly trashedAtMillis?: bigint };

export interface CatalogScope {
  readonly workFilters?: ProjectScope;
  readonly actorId: string;
  readonly query: string;
  readonly order: CatalogOrder;
  readonly view?: 'trash' | 'works' | 'works-trash';
  readonly pinnedOnly?: boolean;
}

const maxTitleLength = 200;
const defaultBoardTitle = '未命名白板';
const invalidTitleCharacters = /[\p{Cc}\p{Cs}]/u;

export function normalizeBoardTitle(title: string): string | undefined {
  const normalized = title.trim();
  if (normalized.length > maxTitleLength || invalidTitleCharacters.test(normalized)) {
    return undefined;
  }

  return normalized || defaultBoardTitle;
}

export function duplicateBoardTitle(title: string): string | undefined {
  const suffix = ' 副本';
  const source = title
    .trim()
    .slice(0, maxTitleLength - suffix.length)
    .replace(/\p{Cs}$/u, '');

  return normalizeBoardTitle(source.trimEnd() + suffix);
}

export function catalogTimestamp(now: number): bigint {
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new Error('The clock returned an invalid catalog timestamp.');
  }

  return BigInt(now);
}
