import type {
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

interface HtmlPageCreate extends HtmlPageWriteContext {
  readonly kind: 'create';
  readonly createPageId: () => string;
  readonly title: string;
  readonly folderId?: string;
  readonly source: string;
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

export interface HtmlPageRepository {
  get(actorId: string, pageId: string, revision?: bigint): HtmlPageSnapshot | undefined;
  listRevisions(
    actorId: string,
    pageId: string,
    beforeRevision: bigint | undefined,
    pageSize: number,
  ): HtmlPageRevisionPage | undefined;
  write(command: HtmlPageWrite): HtmlPageWriteResult;
}
