export interface HtmlPageEntry {
  readonly headRevision?: bigint;
  readonly pageId: string;
  readonly title: string;
  readonly updatedAtMillis: bigint;
  readonly entryVersion: bigint;
  readonly pinned: boolean;
  readonly canManage: boolean;
  readonly folderId?: string;
}

export interface HtmlPageSnapshot {
  readonly starter?: boolean;
  readonly entry: HtmlPageEntry;
  readonly revision: bigint;
  readonly source: string;
}

export interface CreateHtmlPageInput {
  readonly starter?: boolean;
  readonly commandId: string;
  readonly title: string;
  readonly source: string;
  readonly folderId?: string;
  readonly projectId?: string;
  readonly tagIds?: readonly string[];
}

export interface GetHtmlPageInput {
  readonly pageId: string;
  readonly revision?: bigint;
}

export interface SaveHtmlPageInput {
  readonly pageId: string;
  readonly commandId: string;
  readonly expectedRevision: bigint;
  readonly source: string;
}

export type HtmlPageOperation =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | { readonly kind: 'move'; readonly folderId?: string }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

export interface ManageHtmlPageInput {
  readonly pageId: string;
  readonly commandId: string;
  readonly expectedEntryVersion: bigint;
  readonly operation: HtmlPageOperation;
}

export interface HtmlPageRevision {
  readonly revision: bigint;
  readonly updatedAtMillis: bigint;
}

export interface HtmlPageRevisions {
  readonly revisions: readonly HtmlPageRevision[];
  readonly nextBeforeRevision?: bigint;
}

export interface ListHtmlPageRevisionsInput {
  readonly pageId: string;
  readonly beforeRevision?: bigint;
  readonly pageSize: number;
}

export interface HtmlPageContextTarget {
  readonly nodeId: string;
  readonly selector: string;
  readonly tag: string;
  readonly excerpt: string;
}

export interface HtmlPageService {
  exportHtml?(
    input: GetHtmlPageInput & { readonly revision: bigint },
    signal?: AbortSignal,
  ): Promise<{
    readonly filename: string;
    readonly mimeType: string;
    readonly content: Uint8Array;
  }>;
  getThumbnail?(input: GetHtmlPageInput, signal?: AbortSignal): Promise<string | undefined>;
  create(input: CreateHtmlPageInput, signal?: AbortSignal): Promise<HtmlPageSnapshot>;
  get(input: GetHtmlPageInput, signal?: AbortSignal): Promise<HtmlPageSnapshot>;
  save(input: SaveHtmlPageInput, signal?: AbortSignal): Promise<HtmlPageSnapshot>;
  manage(input: ManageHtmlPageInput, signal?: AbortSignal): Promise<HtmlPageEntry>;
  listRevisions(
    input: ListHtmlPageRevisionsInput,
    signal?: AbortSignal,
  ): Promise<HtmlPageRevisions>;
}

export type HtmlPagePost = (
  path: string,
  body: Uint8Array,
  signal?: AbortSignal,
) => Promise<Uint8Array>;
