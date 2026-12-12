export type WorkbookScalar = string | number | boolean | null;

export const maxWorkbookRows = 10_000;
export const maxWorkbookColumns = 128;

export interface WorkbookFormulaCell {
  readonly formula: string;
  readonly value: WorkbookScalar;
}

export type WorkbookCell = WorkbookScalar | WorkbookFormulaCell;

export interface WorkbookColumn {
  readonly columnId: string;
  readonly name: string;
}

export interface WorkbookRow {
  readonly rowId: string;
  readonly values: readonly WorkbookCell[];
}

export interface WorkbookRange {
  readonly startRow: number;
  readonly endRow: number;
  readonly startColumn: number;
  readonly endColumn: number;
}

export interface WorkbookChart {
  readonly id: string;
  readonly title: string;
  readonly type: 'column' | 'bar' | 'line' | 'pie';
  readonly source: WorkbookRange;
  readonly position: {
    readonly row: number;
    readonly column: number;
    readonly offsetX?: number | undefined;
    readonly offsetY?: number | undefined;
  };
}

export interface WorkbookSheet {
  readonly sheetId: string;
  readonly name: string;
  readonly columns: readonly WorkbookColumn[];
  readonly rows: readonly WorkbookRow[];
  readonly nativeJson?: string | undefined;
  readonly charts?: readonly WorkbookChart[] | undefined;
}
