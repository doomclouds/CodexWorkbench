import type {
  DocumentChange,
  DocumentEntry,
  DocumentPlacement,
  DocumentSnapshot,
} from '../domain/index.js';

interface DocumentCommand {
  readonly actorId: string;
  readonly commandId: string;
  readonly fingerprint: string;
  readonly at: bigint;
}

export interface CreateDocument extends DocumentCommand, DocumentPlacement {
  readonly documentId: string;
  readonly title: string;
  readonly blocksJson: string;
}

export interface WriteDocument extends DocumentCommand {
  readonly documentId: string;
  readonly expectedRevision: bigint;
  readonly blocksJson: string;
}

export interface ManageDocument extends DocumentCommand {
  readonly documentId: string;
  readonly expectedEntryVersion: bigint;
  readonly change: DocumentChange;
}

export interface DocumentRevision {
  readonly revision: bigint;
  readonly updatedAtMillis: bigint;
}

export interface DocumentRepository {
  create(command: CreateDocument): DocumentSnapshot;
  get(actorId: string, documentId: string, revision?: bigint): DocumentSnapshot;
  update(command: WriteDocument): DocumentSnapshot;
  manage(command: ManageDocument): DocumentEntry | undefined;
  listRevisions(
    actorId: string,
    documentId: string,
    before: bigint | undefined,
    pageSize: number,
  ): readonly DocumentRevision[];
}
