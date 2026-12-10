export type WorkbookScalar = string | number | boolean | null;

export type WorkbookCell =
  | WorkbookScalar
  | {
      readonly formula: string;
      readonly value: WorkbookScalar;
    };

export type WorkbookChartType = 'column' | 'bar' | 'line' | 'pie';

export interface WorkbookChartRange {
  readonly startRow: number;
  readonly endRow: number;
  readonly startColumn: number;
  readonly endColumn: number;
}

export type WorkbookNoteRange = WorkbookChartRange;

export interface WorkbookNoteTarget {
  readonly sheetId: string;
  readonly ranges: readonly WorkbookNoteRange[];
}

export interface WorkbookNote extends WorkbookNoteTarget {
  readonly noteId: string;
  readonly workbookId: string;
  readonly revision: bigint;
  readonly text: string;
  readonly createdAtMillis: bigint;
}

export interface WorkbookChartPosition {
  readonly row: number;
  readonly column: number;
  readonly offsetX?: number | undefined;
  readonly offsetY?: number | undefined;
}

export interface WorkbookChart {
  readonly id: string;
  readonly title: string;
  readonly type: WorkbookChartType;
  readonly source: WorkbookChartRange;
  readonly position: WorkbookChartPosition;
}

export interface WorkbookColumn {
  readonly columnId: string;
  readonly name: string;
}

export interface WorkbookSheet {
  readonly sheetId: string;
  readonly name: string;
  readonly columns: readonly WorkbookColumn[];
  readonly rowCount: number;
  readonly nativeJson?: string | undefined;
  readonly charts?: readonly WorkbookChart[] | undefined;
}

export interface Workbook {
  readonly workbookId: string;
  readonly title: string;
  readonly revision: bigint;
  readonly entryVersion: bigint;
  readonly pinned: boolean;
  readonly sheets: readonly WorkbookSheet[];
  readonly updatedAtMillis: bigint;
  readonly projectId?: string | undefined;
  readonly folderId?: string | undefined;
  readonly tagIds: readonly string[];
  readonly trashedAtMillis?: bigint | undefined;
}

export interface WorkbookRow {
  readonly rowId: string;
  readonly values: readonly WorkbookCell[];
}

export interface WorkbookSheetSnapshot extends Omit<WorkbookSheet, 'rowCount'> {
  readonly rows: readonly WorkbookRow[];
}

export interface WorkbookRange {
  readonly revision: bigint;
  readonly sheetId: string;
  readonly rowOffset: number;
  readonly columnOffset: number;
  readonly totalRows: number;
  readonly columns: readonly WorkbookColumn[];
  readonly rows: readonly WorkbookRow[];
  readonly nextRowOffset?: number | undefined;
}

export interface CreateWorkbookSheet {
  readonly name: string;
  readonly columnNames: readonly string[];
  readonly rows: readonly (readonly WorkbookCell[])[];
}

export interface CreateWorkbookInput {
  readonly commandId: string;
  readonly title: string;
  readonly projectId?: string | undefined;
  readonly folderId?: string | undefined;
  readonly tagIds?: readonly string[] | undefined;
  readonly sheets?: readonly CreateWorkbookSheet[] | undefined;
}

interface WorkbookIdentity {
  readonly workbookId: string;
}

interface VersionedWorkbook extends WorkbookIdentity {
  readonly revision: bigint;
}

export interface WorkbookNoteService {
  create(
    input: VersionedWorkbook &
      WorkbookNoteTarget & {
        readonly text: string;
        readonly commandId: string;
      },
    signal?: AbortSignal,
  ): Promise<WorkbookNote>;
  list(
    input: WorkbookIdentity & { readonly offset?: number },
    signal?: AbortSignal,
  ): Promise<{ readonly notes: readonly WorkbookNote[]; readonly nextOffset?: number | undefined }>;
}

interface WorkbookRangeInput extends VersionedWorkbook {
  readonly sheetId: string;
  readonly rowOffset: number;
  readonly rowLimit: number;
  readonly columnOffset: number;
  readonly columnLimit: number;
}

interface CellEdit {
  readonly rowId: string;
  readonly columnId: string;
  readonly value: WorkbookCell;
}

export type UpdateWorkbookOperation =
  | { readonly kind: 'replaceSheets'; readonly sheets: readonly WorkbookSheetSnapshot[] }
  | ({ readonly kind: 'addSheet' } & CreateWorkbookSheet)
  | { readonly kind: 'setCells'; readonly sheetId: string; readonly cells: readonly CellEdit[] }
  | {
      readonly kind: 'appendRows';
      readonly sheetId: string;
      readonly rows: CreateWorkbookSheet['rows'];
    }
  | {
      readonly kind: 'appendColumns';
      readonly sheetId: string;
      readonly columnNames: readonly string[];
    }
  | {
      readonly kind: 'renameColumn';
      readonly sheetId: string;
      readonly columnId: string;
      readonly name: string;
    }
  | { readonly kind: 'renameSheet'; readonly sheetId: string; readonly name: string };

export interface UpdateWorkbookInput extends WorkbookIdentity {
  readonly commandId: string;
  readonly expectedRevision: bigint;
  readonly operation: UpdateWorkbookOperation;
}

export type ManageWorkbookOperation =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | {
      readonly kind: 'move';
      readonly projectId?: string | undefined;
      readonly folderId?: string | undefined;
    }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

export interface ManageWorkbookInput extends WorkbookIdentity {
  readonly commandId: string;
  readonly expectedEntryVersion: bigint;
  readonly operation: ManageWorkbookOperation;
}

export interface WorkbookDownload {
  readonly filename: string;
  readonly mimeType: string;
  readonly content: Uint8Array;
}

export interface WorkbookRevisions {
  readonly latestRevision: bigint;
  readonly revisions: readonly {
    readonly revision: bigint;
    readonly updatedAtMillis?: bigint | undefined;
  }[];
  readonly nextBeforeRevision?: bigint | undefined;
}

export interface WorkbookService {
  readonly notes?: WorkbookNoteService;
  create(input: CreateWorkbookInput, signal?: AbortSignal): Promise<Workbook>;
  get(
    input: WorkbookIdentity & { readonly revision?: bigint },
    signal?: AbortSignal,
  ): Promise<Workbook>;
  listRevisions(
    input: WorkbookIdentity & { readonly beforeRevision?: bigint; readonly pageSize: number },
    signal?: AbortSignal,
  ): Promise<WorkbookRevisions>;
  readRange(input: WorkbookRangeInput, signal?: AbortSignal): Promise<WorkbookRange>;
  update(input: UpdateWorkbookInput, signal?: AbortSignal): Promise<Workbook>;
  manage(input: ManageWorkbookInput, signal?: AbortSignal): Promise<Workbook | undefined>;
  export(
    input: VersionedWorkbook & { readonly format?: 'xlsx' | 'html' },
    signal?: AbortSignal,
  ): Promise<WorkbookDownload>;
}

export type WorkbookPost = (
  path: string,
  body: Uint8Array,
  signal?: AbortSignal,
) => Promise<Uint8Array>;
