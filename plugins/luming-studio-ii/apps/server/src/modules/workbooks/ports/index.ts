import type {
  WorkbookEntryChange,
  WorkbookNote,
  WorkbookSheet,
  WorkbookSnapshot,
} from '../domain/index.js';

interface WriteContext {
  readonly actorId: string;
  readonly commandId: string;
  readonly fingerprint: string;
  readonly atMillis: bigint;
}

export interface CreateWorkbook extends WriteContext {
  readonly title: string;
  readonly folderId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly tagIds: readonly string[];
  readonly initialize: () => {
    readonly workbookId: string;
    readonly sheets: readonly WorkbookSheet[];
  };
}

export interface WriteWorkbook extends WriteContext {
  readonly workbookId: string;
  readonly expectedRevision: bigint;
  readonly update: (sheets: readonly WorkbookSheet[]) => readonly WorkbookSheet[];
}

export interface ManageWorkbook extends WriteContext {
  readonly workbookId: string;
  readonly expectedEntryVersion: bigint;
  readonly change: WorkbookEntryChange;
}

export interface CreateWorkbookNote extends WriteContext {
  readonly note: Omit<WorkbookNote, 'createdAtMillis'>;
}

export interface WorkbookNotePage {
  readonly notes: readonly WorkbookNote[];
  readonly nextOffset?: number;
}

interface WorkbookRevision {
  readonly revision: bigint;
  readonly updatedAtMillis?: bigint | undefined;
}

interface WorkbookRevisionPage {
  readonly latestRevision: bigint;
  readonly revisions: readonly WorkbookRevision[];
  readonly nextBeforeRevision?: bigint | undefined;
}

export interface WorkbookRepository {
  create(command: CreateWorkbook): WorkbookSnapshot;
  get(actorId: string, workbookId: string, revision?: bigint): WorkbookSnapshot;
  listRevisions(
    actorId: string,
    workbookId: string,
    before: bigint | undefined,
    pageSize: number,
  ): WorkbookRevisionPage;
  update(command: WriteWorkbook): WorkbookSnapshot;
  manage(command: ManageWorkbook): WorkbookSnapshot;
  createNote(command: CreateWorkbookNote): WorkbookNote;
  getNote(actorId: string, workbookId: string, noteId: string): WorkbookNote;
  listNotes(
    actorId: string,
    workbookId: string,
    sheetId: string | undefined,
    offset: number,
  ): WorkbookNotePage;
  deleteNote(actorId: string, workbookId: string, noteId: string): void;
}
