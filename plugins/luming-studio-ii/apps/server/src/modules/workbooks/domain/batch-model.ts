import type { WorkbookCell, WorkbookChart } from './model.js';

export interface WorkbookNumberStyle {
  readonly kind: 'general' | 'text' | 'number' | 'currency' | 'percent' | 'date';
  readonly decimalPlaces?: number | undefined;
  readonly currencySymbol?: string | undefined;
}

export interface WorkbookBorderStyle {
  readonly preset:
    | 'none'
    | 'all'
    | 'outside'
    | 'inside'
    | 'top'
    | 'bottom'
    | 'left'
    | 'right'
    | 'horizontal'
    | 'vertical'
    | 'diagonal';
  readonly color?: string | undefined;
  readonly lineStyle?: 'thin' | 'dotted' | 'dashed' | 'medium' | 'thick' | undefined;
}

export interface WorkbookRangeFormat {
  readonly numberFormat?: WorkbookNumberStyle | undefined;
  readonly fontFamily?: string | undefined;
  readonly fontSize?: number | undefined;
  readonly bold?: boolean | undefined;
  readonly italic?: boolean | undefined;
  readonly underline?: boolean | undefined;
  readonly textColor?: string | undefined;
  readonly fillColor?: string | undefined;
  readonly horizontalAlign?: 'left' | 'center' | 'right' | undefined;
  readonly verticalAlign?: 'top' | 'center' | 'bottom' | undefined;
  readonly wrap?: 'clip' | 'overflow' | 'wrap' | undefined;
  readonly border?: WorkbookBorderStyle | undefined;
}

export interface WorkbookChartPatch {
  readonly id: string;
  readonly title?: string | undefined;
  readonly type?: WorkbookChart['type'] | undefined;
  readonly source?: WorkbookChart['source'] | undefined;
  readonly position?: WorkbookChart['position'] | undefined;
}

export type WorkbookChartOperation =
  | { readonly kind: 'create'; readonly chart: WorkbookChart }
  | { readonly kind: 'update'; readonly chart: WorkbookChartPatch }
  | { readonly kind: 'delete'; readonly chartId: string };

export type WorkbookValidationOperation =
  | { readonly kind: 'list'; readonly values: readonly string[]; readonly rejectInvalid: boolean }
  | { readonly kind: 'clear' };

type RangeRow = readonly WorkbookCell[];
type RangeRows = readonly RangeRow[];

type WorkbookEditOperation =
  | {
      readonly kind: 'writeRange';
      readonly address: string;
      readonly rows: RangeRows;
    }
  | { readonly kind: 'formatRange'; readonly address: string; readonly style: WorkbookRangeFormat }
  | {
      readonly kind: 'validation';
      readonly address: string;
      readonly operation: WorkbookValidationOperation;
    }
  | { readonly kind: 'freeze'; readonly rows: number; readonly columns: number }
  | {
      readonly kind: 'dimension';
      readonly axis: 'row' | 'column';
      readonly start: number;
      readonly end: number;
      readonly pixels: number;
    }
  | { readonly kind: 'chart'; readonly operation: WorkbookChartOperation };

export type WorkbookBatchEdit = { readonly sheetId: string } & WorkbookEditOperation;

export interface WorkbookAddressRange {
  readonly firstRow: number;
  readonly lastRow: number;
  readonly firstColumn: number;
  readonly lastColumn: number;
}
