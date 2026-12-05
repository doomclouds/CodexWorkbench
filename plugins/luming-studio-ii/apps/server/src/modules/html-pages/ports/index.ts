import type {
  ProjectPlacement,
  HtmlPageChange,
  HtmlPageEntry,
  HtmlPageRejection,
  HtmlPageRevision,
  HtmlPageSnapshot,
} from '../domain/index.js';

export type {
  HtmlPageChange,
  HtmlPageEntry,
  HtmlPageRejection,
  HtmlPageRevision,
  HtmlPageSnapshot,
} from '../domain/index.js';

export interface HtmlPageRevisionPage {
  readonly revisions: readonly HtmlPageRevision[];
  readonly nextBeforeRevision?: bigint;
}

interface HtmlPageWriteContext {
  readonly actorId: string;
  readonly commandId: string;
  readonly fingerprint: string;
  readonly atMillis: bigint;
}

interface HtmlPageCreate extends HtmlPageWriteContext, ProjectPlacement {
  readonly kind: 'create';
  readonly createPageId: () => string;
  readonly title: string;
  readonly folderId?: string;
  readonly source: string;
  readonly starter?: boolean;
}

interface HtmlPageSave extends HtmlPageWriteContext {
  readonly kind: 'save';
  readonly pageId: string;
  readonly expectedRevision: bigint;
  readonly source: string;
}

interface HtmlPageManage extends HtmlPageWriteContext {
  readonly kind: 'manage';
  readonly pageId: string;
  readonly expectedEntryVersion: bigint;
  readonly change: HtmlPageChange;
}

export type HtmlPageWrite = HtmlPageCreate | HtmlPageSave | HtmlPageManage;

export interface HtmlPageRejected {
  readonly kind: 'rejected';
  readonly reason: HtmlPageRejection;
}

export type HtmlPageWriteResult =
  | HtmlPageRejected
  | {
      readonly kind: 'committed' | 'replayed';
      readonly entry: HtmlPageEntry;
      readonly body?: { readonly revision: bigint; readonly source: string };
    };

export interface HtmlNoteDetails {
  scroll?: { x: number; y: number } | undefined;
  targets: { nodeId: string; selector: string; tag: string; excerpt: string }[];
  text: string;
  steps: string;
  viewportWidth: number;
  viewportHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface HtmlNote extends HtmlNoteDetails {
  pageId: string;
  noteId: string;
  revision: bigint;
  createdAtMillis: bigint;
  resolved: boolean;
}
export type NoteCommand = HtmlPageWriteContext & { pageId: string; noteId: string } & (
    | { kind: 'create'; revision: bigint; details: HtmlNoteDetails }
    | { kind: 'resolve' }
  );
export interface DeleteNoteCommand extends HtmlPageWriteContext {
  pageId: string;
  noteId: string;
}
export type HtmlNoteCursor = Pick<HtmlNote, 'createdAtMillis' | 'noteId'>;
export interface HtmlNotePage {
  notes: HtmlNote[];
  nextOffset?: number;
  nextCursor?: HtmlNoteCursor;
}
export interface HtmlPageRepository {
  deleteNote(command: DeleteNoteCommand): { noteId: string } | HtmlPageRejected;
  writeNote(command: NoteCommand): HtmlNote | HtmlPageRejected;
  getNote(actorId: string, pageId: string, noteId: string): { note: HtmlNote } | undefined;
  listNotes(
    actorId: string,
    pageId: string,
    offset: number,
    cursor?: HtmlNoteCursor,
  ): HtmlNotePage | undefined;
  get(actorId: string, pageId: string, revision?: bigint): HtmlPageSnapshot | undefined;
  listRevisions(
    actorId: string,
    pageId: string,
    beforeRevision: bigint | undefined,
    pageSize: number,
  ): HtmlPageRevisionPage | undefined;
  write(command: HtmlPageWrite): HtmlPageWriteResult;
}
