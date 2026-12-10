import {
  update as formatValue,
  type Cell,
  type CellWithRowAndCol,
  type Sheet,
} from '@fortune-sheet/core';
import type {
  UpdateWorkbookOperation,
  Workbook,
  WorkbookCell,
  WorkbookChart,
  WorkbookScalar,
  WorkbookService,
  WorkbookSheetSnapshot,
} from './contracts.js';
import {
  inlineCellText,
  readNativeMetadata,
  restoreInlineCellFormat,
  saveNativeMetadata,
  styleCell,
} from './native-metadata.js';
import { readSheetRows } from './read-sheet.js';

const minimumGridRows = 40;
const minimumGridColumns = 20;
const maximumRows = 10_001;
const maximumColumns = 128;

type ReplaceSheets = Extract<UpdateWorkbookOperation, { readonly kind: 'replaceSheets' }>;
type ChartsBySheet = Readonly<Record<string, readonly WorkbookChart[]>>;

function formattedValue(format: string | undefined, value: Exclude<WorkbookScalar, null>) {
  if (typeof value !== 'number' || !format) {
    return String(value);
  }

  try {
    return formatValue(format, value);
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }

    return String(value);
  }
}

function cellValue(value: WorkbookCell, style?: Cell | null): Cell | null {
  const formula = value !== null && typeof value === 'object' ? value : undefined;
  const scalar = formula ? formula.value : (value as WorkbookScalar);
  const cell = { ...style };
  if (cell.ct?.t === 'inlineStr') {
    if (typeof scalar === 'string' && !formula) {
      cell.ct = restoreInlineCellFormat(cell.ct, scalar);
    } else {
      delete cell.ct;
    }
  }
  if (scalar !== null) {
    if (typeof scalar === 'string' && !formula) {
      cell.ct ??= { fa: '@', t: 's' };
    }

    cell.v = scalar;
    cell.m = formattedValue(cell.ct?.fa, scalar);
  }
  if (formula) {
    cell.f = formula.formula;
  }

  return Object.keys(cell).length ? cell : null;
}

function cellKey(row: number, column: number) {
  return row + ':' + column;
}

function addRow(
  cells: Map<string, CellWithRowAndCol>,
  row: number,
  values: readonly WorkbookCell[],
) {
  values.forEach((value, column) => {
    const key = cellKey(row, column);
    const cell = cellValue(value, cells.get(key)?.v);
    if (cell) {
      cells.set(key, { r: row, c: column, v: cell });
    }
  });
}

function legacyMetadata(sheet: WorkbookSheetSnapshot) {
  const columnlen = Object.fromEntries(
    sheet.columns.map(({ name }, column) => [
      column,
      Math.min(280, Math.max(112, name.length * 20 + 42)),
    ]),
  );

  return {
    config: { columnlen },
    frozen: { type: 'row' as const },
    celldata: sheet.columns.map((_, c) => ({
      r: 0,
      c,
      v: { bl: 1, bg: '#eaf1ef', fc: '#1b463e', ht: 1, vt: 0 },
    })),
  };
}

function gridDimensions(sheet: WorkbookSheetSnapshot, cells: readonly CellWithRowAndCol[]) {
  let rowCount = sheet.rows.length + 1;
  let columnCount = sheet.columns.length;
  for (const { r, c } of cells) {
    rowCount = Math.max(rowCount, r + 1);
    columnCount = Math.max(columnCount, c + 1);
  }

  return {
    row: Math.min(maximumRows, Math.max(minimumGridRows, rowCount + 10)),
    column: Math.min(maximumColumns, Math.max(minimumGridColumns, columnCount + 4)),
  };
}

export function buildNativeWorkbook(source: readonly WorkbookSheetSnapshot[]): Sheet[] {
  return source.map((sheet) => {
    const { celldata, ...settings } = sheet.nativeJson
      ? readNativeMetadata(sheet.nativeJson)
      : legacyMetadata(sheet);
    const cells = new Map<string, CellWithRowAndCol>(
      celldata?.map((cell) => [cellKey(cell.r, cell.c), cell]),
    );
    addRow(
      cells,
      0,
      sheet.columns.map(({ name }) => name),
    );
    sheet.rows.forEach(({ values }, index) => addRow(cells, index + 1, values));
    const data = [...cells.values()];
    const calcChain = data.flatMap(({ r, c, v }) => (v?.f ? [{ r, c, id: sheet.sheetId }] : []));

    return {
      ...settings,
      ...gridDimensions(sheet, data),
      id: sheet.sheetId,
      name: sheet.name,
      celldata: data,
      calcChain,
    };
  });
}

export async function readNativeWorkbook(
  service: WorkbookService,
  workbook: Workbook,
  signal: AbortSignal,
) {
  const source: WorkbookSheetSnapshot[] = [];
  for (const sheet of workbook.sheets) {
    const rows = await readSheetRows({ workbook, sheet, service, signal });
    signal.throwIfAborted();
    const { rowCount: _rowCount, ...metadata } = sheet;
    source.push({ ...metadata, rows });
  }

  return { sheets: buildNativeWorkbook(source), source };
}

function fromCell(cell: Cell | null): WorkbookCell {
  const value = readNativeCellValue(cell);
  return cell?.f?.startsWith('=') ? { formula: cell.f, value } : value;
}

const decimal = /^[+-]?(?:0|[1-9]\d*)(?:\.\d*)?(?:e[+-]?\d+)?$/iu;

export function readNativeCellValue(cell: Cell | null | undefined): WorkbookScalar {
  if (!cell) {
    return null;
  }

  const value = inlineCellText(cell) ?? cell.v ?? null;
  if (typeof value !== 'string' || cell?.ct?.t !== 'n' || cell.ct.fa === '@') {
    return value;
  }
  if (!decimal.test(value)) {
    return value;
  }

  const digits = value
    .split(/e/iu)[0]
    ?.replace(/[^0-9]/gu, '')
    .replace(/^0+|0+$/gu, '');
  const number = Number(value);
  const precision = digits?.length ?? 0;
  const fits = Number.isFinite(number) && precision <= 15 && (number !== 0 || precision === 0);
  return fits ? number : value;
}

function cellEntries({ data, celldata }: Sheet) {
  if (data) {
    return data.flatMap((row, r) => row.flatMap((v, c) => (v ? [{ r, c, v }] : [])));
  }

  return celldata ?? [];
}

function inspectSheet(sheet: Sheet) {
  const values = new Map<number, WorkbookCell[]>();
  const styles: CellWithRowAndCol[] = [];
  let maxRow = 0;
  let maxColumn = 0;
  for (const { r, c, v } of cellEntries(sheet)) {
    const validRow = r >= 0 && r < maximumRows;
    const validColumn = c >= 0 && c < maximumColumns;
    if (!validRow || !validColumn) {
      throw new Error('工作表的单元格超出支持的范围。');
    }
    if (!v) {
      continue;
    }

    const value = fromCell(v);
    if (value !== null) {
      const row = values.get(r) ?? [];
      while (row.length <= c) {
        row.push(null);
      }
      row[c] = value;
      values.set(r, row);
      maxRow = Math.max(maxRow, r);
      maxColumn = Math.max(maxColumn, c);
    }
    const style = styleCell(v);
    if (Object.keys(style).length) {
      styles.push({ r, c, v: style });
    }
  }
  styles.sort((first, second) => first.r - second.r || first.c - second.c);
  return { values, styles, maxRow, maxColumn };
}

function columnName(value: WorkbookCell | undefined): string {
  if (value && typeof value === 'object') {
    throw new Error('第 1 行用于工作表列名，请将公式放在第 2 行或之后。');
  }

  return String(value ?? '').trim();
}

function extractSheet(
  sheet: Sheet,
  prior: WorkbookSheetSnapshot | undefined,
  createId: () => string,
  charts?: readonly WorkbookChart[],
): WorkbookSheetSnapshot {
  const { values, styles, maxRow, maxColumn } = inspectSheet(sheet);
  const chartList = charts ?? prior?.charts ?? [];
  const chartRanges = chartList.map(({ source }) => source);
  const namedColumns = Math.max(
    prior?.columns.length ?? 1,
    maxColumn + 1,
    ...chartRanges.map(({ endColumn }) => endColumn + 1),
  );
  const headings = values.get(0);
  const columns = Array.from({ length: namedColumns }, (_, index) => ({
    columnId: prior?.columns[index]?.columnId ?? createId(),
    name: columnName(headings?.[index]),
  }));
  const rowCount = Math.max(
    prior?.rows.length ?? 0,
    maxRow,
    ...chartRanges.map(({ endRow }) => endRow),
  );
  const rows = Array.from({ length: rowCount }, (_, index) => ({
    rowId: prior?.rows[index]?.rowId ?? createId(),
    values: values.get(index + 1) ?? [],
  }));

  return {
    sheetId: sheet.id ?? createId(),
    name: sheet.name,
    columns,
    rows,
    nativeJson: saveNativeMetadata(sheet, styles),
    charts: chartList,
  };
}

export function replaceFromNativeWorkbook(
  source: readonly WorkbookSheetSnapshot[],
  sheets: readonly Sheet[],
  createId: () => string,
  charts?: ChartsBySheet,
): ReplaceSheets {
  const prior = new Map(source.map((sheet) => [sheet.sheetId, sheet]));
  return {
    kind: 'replaceSheets',
    sheets: sheets.map((sheet) =>
      extractSheet(
        sheet,
        sheet.id ? prior.get(sheet.id) : undefined,
        createId,
        sheet.id ? charts?.[sheet.id] : undefined,
      ),
    ),
  };
}
