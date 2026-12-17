import {
  update as formatValue,
  type Cell,
  type CellWithRowAndCol,
  type Sheet,
} from '@fortune-sheet/core';
import type {
  UpdateWorkbookOperation,
  WorkbookCell,
  WorkbookChart,
  WorkbookScalar,
  WorkbookSheetSnapshot,
} from './contracts.js';
import {
  inlineCellText,
  readNativeMetadata,
  restoreInlineCellFormat,
  saveNativeMetadata,
  styleCell,
} from './native-metadata.js';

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
  if (!style && typeof value === 'string') {
    return { ct: { fa: '@', t: 's' }, v: value, m: value };
  }
  if (!style && (typeof value === 'number' || typeof value === 'boolean')) {
    return Object.freeze({ v: value, m: String(value) });
  }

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

function sheetCells(sheet: WorkbookSheetSnapshot, styles: readonly CellWithRowAndCol[]) {
  const cells: CellWithRowAndCol[] = [];
  const stylePositions = new Map<number, Map<number, number>>();
  for (const style of styles) {
    const row = stylePositions.get(style.r) ?? new Map<number, number>();
    const index = row.get(style.c) ?? cells.length;
    cells[index] = style;
    row.set(style.c, index);
    stylePositions.set(style.r, row);
  }

  function addRow(r: number, values: readonly WorkbookCell[]) {
    const row = stylePositions.get(r);
    values.forEach((value, c) => {
      const index = row?.get(c);
      if (value === null && index === undefined) {
        return;
      }

      const v = cellValue(value, index === undefined ? undefined : cells[index]?.v);
      if (v) {
        cells[index ?? cells.length] = { r, c, v };
      }
    });
  }

  addRow(
    0,
    sheet.columns.map(({ name }) => name),
  );
  sheet.rows.forEach(({ values }, index) => addRow(index + 1, values));
  return cells;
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

function inspectGrid(sheet: WorkbookSheetSnapshot, cells: readonly CellWithRowAndCol[]) {
  let rowCount = sheet.rows.length + 1;
  let columnCount = sheet.columns.length;
  const calcChain = [];
  for (const { r, c, v } of cells) {
    rowCount = Math.max(rowCount, r + 1);
    columnCount = Math.max(columnCount, c + 1);
    if (v?.f) {
      calcChain.push({ r, c, id: sheet.sheetId });
    }
  }

  return {
    row: Math.min(maximumRows, Math.max(minimumGridRows, rowCount + 10)),
    column: Math.min(maximumColumns, Math.max(minimumGridColumns, columnCount + 4)),
    calcChain,
  };
}

export function buildNativeWorkbook(source: readonly WorkbookSheetSnapshot[]): Sheet[] {
  return source.map((sheet) => {
    const { celldata, ...settings } = sheet.nativeJson
      ? readNativeMetadata(sheet.nativeJson)
      : legacyMetadata(sheet);
    const data = sheetCells(sheet, celldata ?? []);
    const { row, column, calcChain } = inspectGrid(sheet, data);

    return {
      ...settings,
      row,
      column,
      id: sheet.sheetId,
      name: sheet.name,
      celldata: data,
      calcChain,
    };
  });
}

export function readNativeWorkbook(source: readonly WorkbookSheetSnapshot[]) {
  const sheets = buildNativeWorkbook(source);
  for (const sheet of sheets) {
    Object.freeze(sheet.celldata);
  }
  return { sheets, source };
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

type EditorRow = NonNullable<Sheet['data']>[number];
interface InspectedRow {
  readonly position: number;
  readonly values: WorkbookCell[] | undefined;
  readonly styles: readonly CellWithRowAndCol[];
}

type InspectedRows = WeakMap<EditorRow, InspectedRow>;

interface SavedLayout {
  readonly settings: string;
  readonly styles: readonly CellWithRowAndCol[];
  readonly nativeJson: string;
}

const previousRows = new WeakMap<WorkbookSheetSnapshot, InspectedRows>();
const previousLayouts = new WeakMap<WorkbookSheetSnapshot, SavedLayout>();

function sameCellStyles(
  previous: readonly CellWithRowAndCol[],
  styles: readonly CellWithRowAndCol[],
) {
  if (previous.length !== styles.length) {
    return false;
  }

  let changedRow: number | undefined;
  for (let index = 0; index < styles.length; index += 1) {
    const style = styles[index]!;
    if (style === previous[index]) {
      continue;
    }
    if (changedRow !== undefined && changedRow !== style.r) {
      return false;
    }

    changedRow = style.r;
    if (JSON.stringify(previous[index]) !== JSON.stringify(style)) {
      return false;
    }
  }

  return true;
}

function inspectLayout(
  sheet: Sheet,
  styles: CellWithRowAndCol[],
  prior: WorkbookSheetSnapshot | undefined,
): SavedLayout {
  const settings = saveNativeMetadata(sheet, []);
  const previous = prior && previousLayouts.get(prior);
  if (previous && settings === previous.settings && sameCellStyles(previous.styles, styles)) {
    return { settings, styles, nativeJson: previous.nativeJson };
  }

  return { settings, styles, nativeJson: saveNativeMetadata(sheet, styles) };
}

function hasOnlyCellContent(cell: Cell) {
  return (
    Object.getPrototypeOf(cell) === Object.prototype &&
    Object.getOwnPropertyNames(cell).every(
      (field) => field === 'v' || field === 'm' || field === 'f',
    )
  );
}

function scalar(value: unknown) {
  return value === null || typeof value !== 'object';
}

function immutableCell(cell: Cell, contentOnly: boolean) {
  if (!Object.isFrozen(cell) || cell.f || cell.mc) {
    return false;
  }
  if (contentOnly) {
    return scalar(cell.v) && scalar(cell.m);
  }

  const format = cell.ct;
  if (format && (!Object.isFrozen(format) || format.t === 'inlineStr')) {
    return false;
  }

  return (
    Object.values(cell).every((value) => value === format || scalar(value)) &&
    (!format || Object.values(format).every(scalar))
  );
}

function inspectSheet({ data, celldata }: Sheet, prior?: WorkbookSheetSnapshot) {
  const previous = prior && previousRows.get(prior);
  const inspected: InspectedRows = new WeakMap();
  const values: (WorkbookCell[] | undefined)[] = [];
  const styles: CellWithRowAndCol[] = [];
  let immutableStyles = Boolean(data);
  let maxRow = 0;
  let maxColumn = 0;
  function inspectCell(r: number, c: number, v: Cell | null, reusable = false) {
    const validRow = r >= 0 && r < maximumRows;
    const validColumn = c >= 0 && c < maximumColumns;
    if (!validRow || !validColumn) {
      throw new Error('工作表的单元格超出支持的范围。');
    }
    if (!v) {
      return false;
    }

    const value = fromCell(v);
    if (value !== null) {
      const row = (values[r] ??= []);
      while (row.length <= c) {
        row.push(null);
      }
      row[c] = value;
      maxRow = Math.max(maxRow, r);
      maxColumn = Math.max(maxColumn, c);
    }

    const contentOnly = hasOnlyCellContent(v);
    if (!contentOnly) {
      const style = styleCell(v);
      if (Object.keys(style).length) {
        styles.push({ r, c, v: style });
      }
    }

    return reusable && immutableCell(v, contentOnly);
  }
  function inspectRow(row: EditorRow, r: number) {
    const known = previous?.get(row);
    if (known?.position === r) {
      if (known.values) {
        values[r] = known.values;
        maxRow = Math.max(maxRow, r);
        maxColumn = Math.max(maxColumn, known.values.length - 1);
      }
      styles.push(...known.styles);
      inspected.set(row, known);
      return;
    }

    const start = styles.length;
    let reusable = Object.isFrozen(row);
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (cell) {
        reusable = inspectCell(r, c, cell, reusable);
      }
    }

    if (start < styles.length && !reusable) {
      immutableStyles = false;
    }
    if (reusable && (values[r] || start < styles.length)) {
      inspected.set(row, { position: r, values: values[r], styles: styles.slice(start) });
    }
  }

  if (data) {
    data.forEach(inspectRow);
  } else {
    for (const { r, c, v } of celldata ?? []) {
      inspectCell(r, c, v);
    }
    styles.sort((first, second) => first.r - second.r || first.c - second.c);
  }
  return { values, styles, maxRow, maxColumn, inspected, immutableStyles };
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
  const { values, styles, maxRow, maxColumn, inspected, immutableStyles } = inspectSheet(
    sheet,
    prior,
  );
  const chartList = charts ?? prior?.charts ?? [];
  const chartRanges = chartList.map(({ source }) => source);
  const namedColumns = Math.max(
    prior?.columns.length ?? 1,
    maxColumn + 1,
    ...chartRanges.map(({ endColumn }) => endColumn + 1),
  );
  const headings = values[0];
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
    values: values[index + 1] ?? [],
  }));

  const layout = immutableStyles && styles.length ? inspectLayout(sheet, styles, prior) : undefined;
  const snapshot = {
    sheetId: sheet.id ?? createId(),
    name: sheet.name,
    columns,
    rows,
    nativeJson: layout?.nativeJson ?? saveNativeMetadata(sheet, styles),
    charts: chartList,
  };
  previousRows.set(snapshot, inspected);
  if (layout) {
    previousLayouts.set(snapshot, layout);
  }
  return snapshot;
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
