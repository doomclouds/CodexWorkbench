import type {
  CatalogHostRef,
  CatalogContentEntry,
  CatalogEntryChange,
} from '../../catalog/domain/index.js';

export interface DocumentPlacement {
  readonly folderId?: string;
  readonly projectId?: string;
  readonly hostRef?: CatalogHostRef;
}

export interface DocumentEntry extends CatalogContentEntry {
  readonly documentId: string;
  readonly headRevision: bigint;
}

export interface DocumentSnapshot {
  readonly entry: DocumentEntry;
  readonly revision: bigint;
  readonly blocksJson: string;
}

export type DocumentChange = CatalogEntryChange;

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
