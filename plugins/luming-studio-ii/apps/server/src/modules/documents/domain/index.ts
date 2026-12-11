import type { CatalogHostRef, WorkPlacement } from '../../catalog/domain/index.js';

export interface DocumentPlacement {
  readonly folderId?: string;
  readonly projectId?: string;
  readonly hostRef?: CatalogHostRef;
}

export interface DocumentEntry extends WorkPlacement {
  readonly documentId: string;
  readonly title: string;
  readonly updatedAtMillis: bigint;
  readonly entryVersion: bigint;
  readonly headRevision: bigint;
  readonly pinned: boolean;
  readonly folderId?: string;
}

export interface DocumentSnapshot {
  readonly entry: DocumentEntry;
  readonly revision: bigint;
  readonly blocksJson: string;
}

export type DocumentChange =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | { readonly kind: 'move'; readonly folderId?: string; readonly projectId?: string }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

export type DocumentErrorCode =
  | 'invalid'
  | 'notFound'
  | 'versionConflict'
  | 'commandConflict'
  | 'invalidLifecycle'
  | 'tooLarge';

export class DocumentError extends Error {
  constructor(
    readonly code: DocumentErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
