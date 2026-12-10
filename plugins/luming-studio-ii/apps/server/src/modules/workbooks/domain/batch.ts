import type {
  WorkbookAddressRange,
  WorkbookBatchEdit,
  WorkbookChartOperation,
} from './batch-model.js';
import {
  checkWorkbookListValue,
  formatWorkbookRange,
  freezeWorkbookSheet,
  resizeWorkbookSheet,
  validateWorkbookRange,
  workbookListRules,
} from './batch-layout.js';
import { WorkbookError } from './error.js';
import {
  maxWorkbookColumns,
  maxWorkbookRows,
  type WorkbookCell,
  type WorkbookSheet,
} from './model.js';

const maximumBatchEdits = 128;
const maximumBatchCells = 100_000;
const maximumRow = maxWorkbookRows + 1;

function invalid(message: string): never {
  throw new WorkbookError('invalid', message);
}

function coordinates(value: string) {
  const match = /^\$?([a-z]{1,3})\$?([1-9]\d{0,4})$/iu.exec(value);
  if (!match) {
    invalid('请指定有效的 A1 单元格或区域。');
  }
  const column = Array.from(match[1]!.toUpperCase()).reduce(
    (result, letter) => result * 26 + letter.charCodeAt(0) - 64,
    0,
  );

  return { row: Number(match[2]) - 1, column: column - 1 };
}

function checkedRange(range: WorkbookAddressRange) {
  const rows = range.firstRow <= range.lastRow && range.lastRow < maximumRow;
  const columns = range.firstColumn <= range.lastColumn && range.lastColumn < maxWorkbookColumns;
  if (!rows || !columns) {
    invalid('A1 区域须由左上至右下，且位于工作表支持的行列范围内。');
  }

  return range;
}

function addressRange(address: string) {
  const tokens = address.trim().split(':');
  if (tokens.length > 2) {
    invalid('请指定有效的 A1 单元格或区域。');
  }
  const first = coordinates(tokens[0]!);
  const last = coordinates(tokens[1] ?? tokens[0]!);
  return checkedRange({
    firstRow: first.row,
    firstColumn: first.column,
    lastRow: last.row,
    lastColumn: last.column,
  });
}

function writeRange(address: string, values: readonly (readonly WorkbookCell[])[]) {
  const initial = addressRange(address);
  const width = values[0]?.length ?? 0;
  if (!width || !values.every((row) => row.length === width)) {
    invalid('写入内容需要是非空的矩形数组。');
  }
  const actual = checkedRange({
    ...initial,
    lastRow: initial.firstRow + values.length - 1,
    lastColumn: initial.firstColumn + width - 1,
  });
  const matching = actual.lastRow === initial.lastRow && actual.lastColumn === initial.lastColumn;
  if (address.includes(':') && !matching) {
    invalid('矩形数据的行数和列数必须与 A1 区域一致。');
  }

  return actual;
}

function expandSheet(sheet: WorkbookSheet, dataRows: number, columns: number, newId: () => string) {
  const extraRows = Math.max(0, dataRows - sheet.rows.length);
  const extraColumns = Math.max(0, columns - sheet.columns.length);
  return {
    ...sheet,
    rows: [
      ...sheet.rows,
      ...Array.from({ length: extraRows }, () => ({ rowId: newId(), values: [] })),
    ],
    columns: [
      ...sheet.columns,
      ...Array.from({ length: extraColumns }, () => ({ columnId: newId(), name: '' })),
    ],
  };
}

function header(value: WorkbookCell) {
  if (value === null || typeof value === 'string') {
    return value ?? '';
  }

  return invalid('第 1 行用于列标题，请使用文本。');
}

function setValues(
  sheet: WorkbookSheet,
  range: WorkbookAddressRange,
  values: readonly (readonly WorkbookCell[])[],
) {
  const rows = [...sheet.rows];
  const columns = [...sheet.columns];
  const rules = workbookListRules(sheet);
  values.forEach((source, rowOffset) => {
    const row = range.firstRow + rowOffset;
    if (!row) {
      source.forEach((value, offset) => {
        const column = range.firstColumn + offset;
        columns[column] = { ...columns[column]!, name: header(value) };
      });

      return;
    }

    const previous = rows[row - 1]!;
    const cells = [...previous.values];
    while (cells.length < range.firstColumn) {
      cells.push(null);
    }
    source.forEach((value, offset) => {
      const column = range.firstColumn + offset;
      checkWorkbookListValue(rules, row, column, value);
      cells[column] = value;
    });
    rows[row - 1] = { ...previous, values: cells };
  });

  return { ...sheet, rows, columns };
}

function dimensions(
  sheet: WorkbookSheet,
  edit: Extract<WorkbookBatchEdit, { kind: 'dimension' }>,
  newId: () => string,
) {
  const { axis, start, end, pixels } = edit;
  const row = axis === 'row';
  const maxIndex = row ? maximumRow : maxWorkbookColumns;
  const maximumPixels = row ? 540 : 1800;
  const validRange = start >= 1 && end >= start && end <= maxIndex;
  const validSize = pixels >= 8 && pixels <= maximumPixels;
  if (!validRange || !validSize) {
    invalid('行高或列宽超出工作表支持的范围。');
  }
  const expanded = row ? expandSheet(sheet, end - 1, 0, newId) : expandSheet(sheet, 0, end, newId);
  return resizeWorkbookSheet(expanded, axis, start, end, pixels);
}

function freeze(sheet: WorkbookSheet, rows: number, columns: number) {
  const validRows = rows >= 0 && rows < maximumRow;
  const validColumns = columns >= 0 && columns < maxWorkbookColumns;
  if (!validRows || !validColumns) {
    invalid('冻结的行列数超出工作表支持的范围。');
  }

  return freezeWorkbookSheet(sheet, rows, columns);
}

function charts(sheet: WorkbookSheet, operation: WorkbookChartOperation, newId: () => string) {
  const items = [...(sheet.charts ?? [])];
  if (operation.kind === 'create') {
    return {
      ...sheet,
      charts: [...items, { ...operation.chart, id: operation.chart.id || newId() }],
    };
  }

  const id = operation.kind === 'delete' ? operation.chartId : operation.chart.id;
  const index = items.findIndex((chart) => chart.id === id);
  if (index === -1) {
    throw new WorkbookError('notFound', '找不到指定的工作表图表。');
  }

  if (operation.kind === 'delete') {
    items.splice(index, 1);
  } else {
    const { title, type, source, position } = operation.chart;
    if ([title, type, source, position].every((value) => value === undefined)) {
      invalid('请选择要修改的图表属性。');
    }

    items[index] = {
      ...items[index]!,
      ...(title !== undefined && { title }),
      ...(type !== undefined && { type }),
      ...(source !== undefined && { source }),
      ...(position !== undefined && { position }),
    };
  }

  return { ...sheet, charts: items };
}

type ReserveCells = (range: WorkbookAddressRange) => void;

function applyRange(
  sheet: WorkbookSheet,
  edit: Extract<WorkbookBatchEdit, { kind: 'writeRange' | 'formatRange' | 'validation' }>,
  newId: () => string,
  reserve: ReserveCells,
) {
  const range =
    edit.kind === 'writeRange' ? writeRange(edit.address, edit.rows) : addressRange(edit.address);
  reserve(range);
  const expanded = expandSheet(sheet, range.lastRow, range.lastColumn + 1, newId);
  switch (edit.kind) {
    case 'writeRange':
      return setValues(expanded, range, edit.rows);
    case 'formatRange':
      return formatWorkbookRange(expanded, range, edit.style);
    case 'validation':
      return validateWorkbookRange(expanded, range, edit.operation);
  }
}

function applyEdit(
  sheet: WorkbookSheet,
  edit: WorkbookBatchEdit,
  newId: () => string,
  reserve: ReserveCells,
) {
  switch (edit.kind) {
    case 'writeRange':
    case 'formatRange':
    case 'validation':
      return applyRange(sheet, edit, newId, reserve);
    case 'freeze':
      return freeze(sheet, edit.rows, edit.columns);
    case 'dimension':
      return dimensions(sheet, edit, newId);
    case 'chart':
      return charts(sheet, edit.operation, newId);
  }
}

export function applyWorkbookBatch(
  sheets: readonly WorkbookSheet[],
  edits: readonly WorkbookBatchEdit[],
  newId: () => string,
) {
  if (!edits.length || edits.length > maximumBatchEdits) {
    invalid('一次修改须包含 1 至 128 项操作。');
  }

  let remaining = maximumBatchCells;
  function reserve({ firstRow, lastRow, firstColumn, lastColumn }: WorkbookAddressRange) {
    remaining -= (lastRow - firstRow + 1) * (lastColumn - firstColumn + 1);
    if (remaining < 0) {
      throw new WorkbookError('tooLarge', '本次修改涉及太多单元格。');
    }
  }

  const updated = new Map(sheets.map((sheet) => [sheet.sheetId, sheet]));
  for (const edit of edits) {
    const sheet = updated.get(edit.sheetId);
    if (!sheet) {
      throw new WorkbookError('notFound', '找不到指定的工作表。');
    }

    updated.set(edit.sheetId, applyEdit(sheet, edit, newId, reserve));
  }

  return [...updated.values()];
}
