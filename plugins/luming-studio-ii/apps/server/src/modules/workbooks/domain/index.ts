import type { WorkbookCell, WorkbookChart, WorkbookScalar, WorkbookSheet } from './model.js';
import { maxWorkbookColumns as maximumColumns, maxWorkbookRows as maximumRows } from './model.js';
import { normalizeLayout } from './layout.js';
import { retargetRenamedSheets } from './sheet-references.js';
import { WorkbookError } from './error.js';
import { applyWorkbookBatch } from './batch.js';
import type { WorkbookBatchEdit } from './batch-model.js';

export { recalculateWorkbook } from './formula.js';
export { WorkbookError } from './error.js';
export { maxWorkbookColumns, maxWorkbookRows } from './model.js';
export { findWorkbookCells, validWorkbookFindRange, workbookFindDefaultRange } from './find.js';
export type { WorkbookBatchEdit, WorkbookChartPatch, WorkbookRangeFormat } from './batch-model.js';
export type { WorkbookFindInput } from './find.js';
export type { WorkbookNote } from './notes.js';

export type {
  WorkbookCell,
  WorkbookChart,
  WorkbookFormulaCell,
  WorkbookRange,
  WorkbookRow,
  WorkbookScalar,
  WorkbookSheet,
} from './model.js';

export interface WorkbookEntry {
  readonly workbookId: string;
  readonly title: string;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
  readonly updatedAtMillis: bigint;
  readonly folderId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly tagIds: readonly string[];
  readonly trashedAtMillis?: bigint | undefined;
}

export interface WorkbookSnapshot extends WorkbookEntry {
  readonly revision: bigint;
  readonly sheets: readonly WorkbookSheet[];
}

export interface WorkbookInputSheet {
  readonly name: string;
  readonly columnNames: readonly string[];
  readonly rows: readonly (readonly WorkbookCell[])[];
}

export interface WorkbookCellEdit {
  readonly rowId: string;
  readonly columnId: string;
  readonly value: WorkbookCell;
}

export type WorkbookChange =
  | { readonly kind: 'addSheet'; readonly sheet: WorkbookInputSheet }
  | { readonly kind: 'replaceSheets'; readonly sheets: readonly WorkbookSheet[] }
  | { readonly kind: 'applyBatch'; readonly edits: readonly WorkbookBatchEdit[] }
  | { readonly kind: 'renameSheet'; readonly sheetId: string; readonly name: string }
  | {
      readonly kind: 'appendRows';
      readonly sheetId: string;
      readonly rows: WorkbookInputSheet['rows'];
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
  | {
      readonly kind: 'setCells';
      readonly sheetId: string;
      readonly cells: readonly WorkbookCellEdit[];
    };

export type WorkbookEntryChange =
  | { readonly kind: 'title'; readonly title: string }
  | { readonly kind: 'pinned'; readonly pinned: boolean }
  | {
      readonly kind: 'move';
      readonly folderId?: string | undefined;
      readonly projectId?: string | undefined;
    }
  | { readonly kind: 'trash' | 'restore' | 'purge' };

const invalidXmlText = /[^\t\n\r \u0021-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u;
const unsupportedName = /[*/:?[\]\\]/u;
const maximumSheets = 64;
const maximumCellCharacters = 32_767;
const maximumFormulaCharacters = 8_192;
const maximumCharts = 64;
const maximumChartOffset = 8192;
const maximumSnapshotBytes = 8 * 1024 * 1024;

function reject(reason: WorkbookError['reason'], message: string): never {
  throw new WorkbookError(reason, message);
}

export function workbookText(value: string, maxLength: number): string {
  const normalized = value.trim();
  const validLength = normalized.length > 0 && normalized.length <= maxLength;
  const supportedCharacters = !invalidXmlText.test(normalized);
  if (!validLength || !supportedCharacters) {
    reject('invalid', '名称为空、过长或含不支持的字符。');
  }

  return normalized;
}

function excelSheetName(value: string): string {
  const name = workbookText(value, 31);
  const apostrophe = name.startsWith("'") || name.endsWith("'");
  if (unsupportedName.test(name) || apostrophe || name.toLowerCase() === 'history') {
    reject('invalid', '工作表名称不符合 Excel 命名规则。');
  }

  return name;
}

function supportedCell(value: WorkbookScalar): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value === 'string') {
    return value.length <= maximumCellCharacters && !invalidXmlText.test(value);
  }

  return value === null || typeof value === 'boolean';
}

function cell(value: WorkbookCell): WorkbookCell {
  if (value !== null && typeof value === 'object') {
    const { formula } = value;
    const validLength = formula.length > 1 && formula.length <= maximumFormulaCharacters;
    if (!validLength || !formula.startsWith('=') || invalidXmlText.test(formula)) {
      reject('invalid', '公式必须以等号开头，且最多支持 8192 个字符。');
    }

    return { formula, value: null };
  }

  if (!supportedCell(value)) {
    reject('invalid', '单元格值过长或不适用于 Excel 工作簿。');
  }

  return value === '' ? null : value;
}

function workbookId(value: string, newId: () => string) {
  const id = value || newId();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u.test(id)) {
    reject('invalid', '工作表、行或列的标识符无效。');
  }

  return id;
}

function validateIds(values: readonly string[]) {
  if (new Set(values).size !== values.length) {
    reject('invalid', '同一范围中的标识符不能重复。');
  }
}

function checkDimensions(columnCount: number, rowCount: number) {
  if (!columnCount) {
    reject('invalid', '工作表至少需要一列。');
  }
  if (columnCount > maximumColumns || rowCount > maximumRows) {
    reject('tooLarge', '工作表最多支持 128 列和 10000 行。');
  }
}

function coordinate(value: number, upper: number) {
  return Number.isInteger(value) && value >= 0 && value < upper;
}

function validChartOffset(value: number | undefined) {
  return value === undefined || (value >= 0 && value <= maximumChartOffset);
}

function validChart(chart: WorkbookChart, rowCount: number, columnCount: number) {
  const { source, position } = chart;
  const rangeRows =
    coordinate(source.startRow, source.endRow) && coordinate(source.endRow, rowCount);
  const rangeColumns =
    coordinate(source.startColumn, source.endColumn) && coordinate(source.endColumn, columnCount);
  const insideSheet =
    coordinate(position.row, maximumRows + 1) && coordinate(position.column, maximumColumns);

  const validOffsets = validChartOffset(position.offsetX) && validChartOffset(position.offsetY);

  return rangeRows && rangeColumns && insideSheet && validOffsets;
}

function sheetCharts(
  charts: readonly WorkbookChart[] | undefined,
  rowCount: number,
  columnCount: number,
  newId: () => string,
) {
  if (!charts?.length) {
    return undefined;
  }

  if (charts.length > maximumCharts) {
    reject('tooLarge', '每张工作表最多支持 64 个图表。');
  }

  const normalized = charts.map((chart) => {
    if (!validChart(chart, rowCount, columnCount)) {
      reject('invalid', '图表的数据范围或位置不在工作表内。');
    }

    return { ...chart, id: workbookId(chart.id, newId), title: workbookText(chart.title, 200) };
  });
  validateIds(normalized.map(({ id }) => id));
  return normalized;
}

function sheetSnapshot(sheet: WorkbookSheet, newId: () => string): WorkbookSheet {
  const { columns: sourceColumns, rows: sourceRows } = sheet;
  checkDimensions(sourceColumns.length, sourceRows.length);
  const columns = sourceColumns.map(({ columnId, name }) => ({
    columnId: workbookId(columnId, newId),
    name: name.trim() ? workbookText(name, 200) : '',
  }));
  const rows = sourceRows.map(({ rowId, values }) => {
    if (values.length > columns.length) {
      reject('invalid', '输入的单元格超出工作表列数。');
    }

    return { rowId: workbookId(rowId, newId), values: values.map(cell) };
  });
  validateIds(columns.map(({ columnId }) => columnId));
  validateIds(rows.map(({ rowId }) => rowId));
  const nativeJson = normalizeLayout(sheet.nativeJson, maximumRows + 1, maximumColumns);
  if (sheet.nativeJson !== undefined && nativeJson === undefined) {
    reject('invalid', '工作表样式或编辑器设置不受支持。');
  }

  return {
    sheetId: workbookId(sheet.sheetId, newId),
    name: excelSheetName(sheet.name),
    columns,
    rows,
    nativeJson,
    charts: sheetCharts(sheet.charts, rows.length + 1, columns.length, newId),
  };
}

function replaceSheets(sheets: readonly WorkbookSheet[], newId: () => string) {
  if (!sheets.length) {
    reject('invalid', '工作簿至少需要一张工作表。');
  }
  if (sheets.length > maximumSheets) {
    reject('tooLarge', '工作簿最多支持 64 张工作表。');
  }

  const normalized = sheets.map((sheet) => sheetSnapshot(sheet, newId));
  validateIds(normalized.map(({ sheetId }) => sheetId));
  return validNames(normalized);
}

function columns(names: readonly string[], newId: () => string) {
  return names.map((name) => ({ columnId: newId(), name: workbookText(name, 200) }));
}

function rows(values: WorkbookInputSheet['rows'], columnCount: number, newId: () => string) {
  return values.map((row) => {
    if (row.length > columnCount) {
      reject('invalid', '输入的单元格超出工作表列数。');
    }

    return { rowId: newId(), values: row.map(cell) };
  });
}

function createSheet(input: WorkbookInputSheet, newId: () => string): WorkbookSheet {
  checkDimensions(input.columnNames.length, input.rows.length);
  return {
    sheetId: newId(),
    name: excelSheetName(input.name),
    columns: columns(input.columnNames, newId),
    rows: rows(input.rows, input.columnNames.length, newId),
  };
}

export function encodeWorkbook(sheets: readonly WorkbookSheet[]): string {
  const source = JSON.stringify(sheets);
  const mightExceedLimit = source.length * 3 > maximumSnapshotBytes;
  if (mightExceedLimit && new TextEncoder().encode(source).byteLength > maximumSnapshotBytes) {
    reject('tooLarge', '保存后的工作簿超出 8 MiB 大小限制。');
  }

  return source;
}

function validNames(sheets: readonly WorkbookSheet[]): readonly WorkbookSheet[] {
  if (new Set(sheets.map(({ name }) => name.toLowerCase())).size !== sheets.length) {
    reject('invalid', '同一工作簿中的工作表名称必须不同。');
  }

  return sheets;
}

export function createSheets(
  inputs: readonly WorkbookInputSheet[],
  newId: () => string,
): readonly WorkbookSheet[] {
  if (inputs.length > maximumSheets) {
    reject('tooLarge', '工作簿最多支持 64 张工作表。');
  }
  if (!inputs.length) {
    return [createSheet({ name: '工作表 1', columnNames: ['A', 'B', 'C'], rows: [[]] }, newId)];
  }

  return validNames(inputs.map((input) => createSheet(input, newId)));
}

function addRows(sheet: WorkbookSheet, values: WorkbookInputSheet['rows'], newId: () => string) {
  if (!values.length) {
    reject('invalid', '请提供要添加的工作表行。');
  }
  if (values.length + sheet.rows.length > maximumRows) {
    reject('tooLarge', '工作表最多支持 10000 行。');
  }

  return { ...sheet, rows: [...sheet.rows, ...rows(values, sheet.columns.length, newId)] };
}

function addColumns(sheet: WorkbookSheet, names: readonly string[], newId: () => string) {
  if (!names.length) {
    reject('invalid', '请提供要添加的工作表列。');
  }
  if (names.length + sheet.columns.length > maximumColumns) {
    reject('tooLarge', '工作表最多支持 128 列。');
  }

  return { ...sheet, columns: [...sheet.columns, ...columns(names, newId)] };
}

function renameColumn(sheet: WorkbookSheet, columnId: string, name: string) {
  if (!sheet.columns.some((entry) => entry.columnId === columnId)) {
    reject('notFound', '找不到指定的列。');
  }

  return {
    ...sheet,
    columns: sheet.columns.map((column) =>
      column.columnId === columnId ? { ...column, name: workbookText(name, 200) } : column,
    ),
  };
}

function editedRows(sheet: WorkbookSheet, changes: readonly WorkbookCellEdit[]) {
  if (!changes.length || changes.length > 1000) {
    reject('invalid', '一次提交需要更新 1 至 1000 个单元格。');
  }

  const rowIds = new Set(sheet.rows.map(({ rowId }) => rowId));
  const columnOffsets = new Map(sheet.columns.map(({ columnId }, index) => [columnId, index]));
  const edits = new Map<string, Map<number, WorkbookCell>>();
  for (const change of changes) {
    const column = columnOffsets.get(change.columnId);
    if (!rowIds.has(change.rowId) || column === undefined) {
      reject('notFound', '找不到要写入的行或列。');
    }

    const row = edits.get(change.rowId) ?? new Map<number, WorkbookCell>();
    if (row.has(column)) {
      reject('invalid', '一次提交只能写入同一单元格一次。');
    }
    row.set(column, cell(change.value));
    edits.set(change.rowId, row);
  }

  return sheet.rows.map((row) => {
    const updates = edits.get(row.rowId);
    if (!updates) {
      return row;
    }

    const values = [...row.values];
    for (const [offset, value] of updates) {
      while (values.length <= offset) {
        values.push(null);
      }
      values[offset] = value;
    }

    return { ...row, values };
  });
}

function editSheet(
  sheet: WorkbookSheet,
  change: Exclude<WorkbookChange, { kind: 'addSheet' | 'replaceSheets' | 'applyBatch' }>,
  newId: () => string,
) {
  switch (change.kind) {
    case 'appendRows':
      return addRows(sheet, change.rows, newId);
    case 'appendColumns':
      return addColumns(sheet, change.columnNames, newId);
    case 'renameColumn':
      return renameColumn(sheet, change.columnId, change.name);
    case 'renameSheet':
      return { ...sheet, name: excelSheetName(change.name) };
    case 'setCells':
      return { ...sheet, rows: editedRows(sheet, change.cells) };
  }
}

export function updateSheets(
  sheets: readonly WorkbookSheet[],
  change: WorkbookChange,
  newId: () => string,
) {
  if (change.kind === 'applyBatch') {
    return replaceSheets(applyWorkbookBatch(sheets, change.edits, newId), newId);
  }
  if (change.kind === 'replaceSheets') {
    return retargetRenamedSheets(sheets, replaceSheets(change.sheets, newId));
  }

  if (change.kind === 'addSheet') {
    if (sheets.length >= maximumSheets) {
      reject('tooLarge', '工作簿最多支持 64 张工作表。');
    }

    return validNames([...sheets, createSheet(change.sheet, newId)]);
  }
  if (!sheets.some(({ sheetId }) => sheetId === change.sheetId)) {
    reject('notFound', '找不到指定的工作表。');
  }

  const updated = validNames(
    sheets.map((sheet) =>
      sheet.sheetId === change.sheetId ? editSheet(sheet, change, newId) : sheet,
    ),
  );

  return change.kind === 'renameSheet' ? retargetRenamedSheets(sheets, updated) : updated;
}
