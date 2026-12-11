import type { DocumentBlock } from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import type { WorkDownload } from '../work-download/index.js';

export interface DocumentSnapshot {
  readonly documentId: string;
  readonly title: string;
  readonly updatedAtMillis: bigint;
  readonly entryVersion: bigint;
  readonly revision: bigint;
  readonly blocks: readonly DocumentBlock[];
}

interface DocumentTarget {
  readonly documentId: string;
}

interface SavedDocumentTarget extends DocumentTarget {
  readonly revision?: bigint;
}

interface DocumentRevision {
  readonly revision: bigint;
  readonly updatedAtMillis: bigint;
}

interface DocumentRevisionPage {
  readonly revisions: readonly DocumentRevision[];
  readonly nextBeforeRevision?: bigint;
}

interface DocumentManageInput extends DocumentTarget {
  readonly commandId: string;
  readonly expectedEntryVersion: bigint;
}

type DocumentOperation =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | { readonly kind: 'move'; readonly folderId?: string; readonly projectId?: string }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

export type DocumentExportFormat = 'docx' | 'markdown' | 'html';

export interface DocumentService {
  create(
    input: {
      readonly title: string;
      readonly commandId: string;
      readonly folderId?: string;
      readonly blocks?: readonly DocumentBlock[];
    },
    signal?: AbortSignal,
  ): Promise<DocumentSnapshot>;
  get(input: SavedDocumentTarget, signal?: AbortSignal): Promise<DocumentSnapshot>;
  save(
    input: DocumentTarget & {
      readonly blocks: readonly DocumentBlock[];
      readonly commandId: string;
      readonly expectedRevision: bigint;
    },
    signal?: AbortSignal,
  ): Promise<DocumentSnapshot>;
  rename(
    input: DocumentManageInput & { readonly title: string },
    signal?: AbortSignal,
  ): Promise<DocumentSnapshot>;
  manage(
    input: DocumentManageInput & { readonly operation: DocumentOperation },
    signal?: AbortSignal,
  ): Promise<void>;
  listRevisions(
    input: DocumentTarget & { readonly beforeRevision?: bigint; readonly pageSize?: number },
    signal?: AbortSignal,
  ): Promise<DocumentRevisionPage>;
  export(
    input: SavedDocumentTarget & { readonly format: DocumentExportFormat },
    signal?: AbortSignal,
  ): Promise<WorkDownload>;
}
