import type {
  WorkbookAddressRange,
  WorkbookRangeFormat,
  WorkbookValidationOperation,
} from './batch-model.js';
import { nativeBorder, nativeCellFormat } from './batch-format.js';
import { WorkbookError } from './error.js';
import type { WorkbookCell, WorkbookSheet } from './model.js';

type Settings = Record<string, unknown>;

function record(value: unknown): Settings {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...value };
  }

  return {};
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function legacyLayout(sheet: WorkbookSheet): Settings {
  return {
    config: {
      columnlen: Object.fromEntries(
        sheet.columns.map(({ name }, column) => [
          column,
          Math.min(280, Math.max(112, name.length * 20 + 42)),
        ]),
      ),
    },
    frozen: { type: 'row' },
    celldata: sheet.columns.map((_, c) => ({
      r: 0,
      c,
      v: { bl: 1, bg: '#eaf1ef', fc: '#1b463e', ht: 1, vt: 0 },
    })),
  };
}

function layout(sheet: WorkbookSheet): Settings {
  return sheet.nativeJson === undefined
    ? legacyLayout(sheet)
    : record(JSON.parse(sheet.nativeJson));
}

function withLayout(sheet: WorkbookSheet, settings: Settings): WorkbookSheet {
  return { ...sheet, nativeJson: JSON.stringify(settings) };
}

function cellKey(row: number, column: number) {
  return String(row) + '_' + String(column);
}

function eachCell(range: WorkbookAddressRange, callback: (row: number, column: number) => void) {
  for (let row = range.firstRow; row <= range.lastRow; row += 1) {
    for (let column = range.firstColumn; column <= range.lastColumn; column += 1) {
      callback(row, column);
    }
  }
}

function setCellFormat(settings: Settings, range: WorkbookAddressRange, style: Settings) {
  const cells = new Map<string, Settings>();
  for (const value of list(settings.celldata)) {
    const cell = record(value);
    if (typeof cell.r === 'number' && typeof cell.c === 'number') {
      cells.set(cellKey(cell.r, cell.c), cell);
    }
  }

  eachCell(range, (r, c) => {
    const key = cellKey(r, c);
    const v = record(cells.get(key)?.v);
    cells.set(key, { r, c, v: { ...v, ...style } });
  });
  settings.celldata = [...cells.values()];
}

function setBorder(
  settings: Settings,
  range: WorkbookAddressRange,
  border: NonNullable<WorkbookRangeFormat['border']>,
) {
  const config = record(settings.config);
  const borderInfo = [...list(config.borderInfo)];
  const style = nativeBorder(border);
  if (border.preset === 'diagonal') {
    eachCell(range, (r, c) =>
      borderInfo.push({
        ...style,
        range: [{ row: [r, r], column: [c, c], row_focus: r, column_focus: c }],
      }),
    );
  } else {
    borderInfo.push({
      ...style,
      range: [
        { row: [range.firstRow, range.lastRow], column: [range.firstColumn, range.lastColumn] },
      ],
    });
  }
  settings.config = { ...config, borderInfo };
}

export function formatWorkbookRange(
  sheet: WorkbookSheet,
  range: WorkbookAddressRange,
  style: WorkbookRangeFormat,
) {
  const cell = nativeCellFormat(style);
  if (!Object.keys(cell).length && style.border === undefined) {
    throw new WorkbookError('invalid', '请指定要修改的单元格格式。');
  }

  const settings = layout(sheet);
  if (Object.keys(cell).length) {
    setCellFormat(settings, range, cell);
  }
  if (style.border) {
    setBorder(settings, range, style.border);
  }

  return withLayout(sheet, settings);
}

function listValues(values: readonly string[]) {
  if (!values.length || values.length > 64 || new Set(values).size !== values.length) {
    throw new WorkbookError('invalid', '下拉列表需要 1 至 64 个互不重复的选项。');
  }

  const joined = values.join(',');
  const clean = values.every((value) => value.trim() && !/[\p{Cc},]/u.test(value));
  if (!clean || joined.replaceAll('"', '""').length > 255) {
    throw new WorkbookError('invalid', '下拉选项不能包含逗号或控制字符，合计最多 255 个字符。');
  }

  const literal = values.length === 1 ? joined + ',' : joined;
  if (isRangeSource(literal)) {
    throw new WorkbookError('invalid', '下拉选项不能被解释为工作表引用。');
  }

  return literal;
}

function isRangeSource(source: string) {
  const address = source.split('!')[1] ?? source;
  return (
    /^\$?[a-z]+\$?\d+$/iu.test(address) ||
    /^\$?[a-z]+(?:\$?\d+)?:\$?[a-z]+(?:\$?\d+)?$/iu.test(address)
  );
}

export function validateWorkbookRange(
  sheet: WorkbookSheet,
  range: WorkbookAddressRange,
  operation: WorkbookValidationOperation,
) {
  const settings = layout(sheet);
  const dataVerification = record(settings.dataVerification);
  if (operation.kind === 'clear') {
    eachCell(range, (r, c) => delete dataVerification[cellKey(r, c)]);
  } else {
    const rule = {
      type: 'dropdown',
      type2: false,
      value1: listValues(operation.values),
      prohibitInput: operation.rejectInvalid,
    };
    eachCell(range, (r, c) => {
      dataVerification[cellKey(r, c)] = rule;
    });
  }

  return withLayout(sheet, { ...settings, dataVerification });
}

export function workbookListRules(sheet: WorkbookSheet) {
  return record(layout(sheet).dataVerification);
}

export function checkWorkbookListValue(
  rules: Settings,
  row: number,
  column: number,
  value: WorkbookCell,
) {
  const { type, value1, prohibitInput } = record(rules[cellKey(row, column)]);
  const validated = type === 'dropdown' && prohibitInput === true && typeof value1 === 'string';
  if (!validated || value === null || value === '') {
    return;
  }
  if (isRangeSource(value1)) {
    return;
  }
  if (typeof value === 'object' || !value1.split(',').includes(String(value))) {
    throw new WorkbookError('invalid', '写入值不在单元格的下拉列表内。');
  }
}

export function freezeWorkbookSheet(sheet: WorkbookSheet, rows: number, columns: number) {
  const settings = layout(sheet);
  if (!rows && !columns) {
    delete settings.frozen;
  } else {
    const type = rows && columns ? 'rangeBoth' : 'rangeRow';
    settings.frozen = {
      type: rows ? type : 'rangeColumn',
      range: { row_focus: Math.max(0, rows - 1), column_focus: Math.max(0, columns - 1) },
    };
  }

  return withLayout(sheet, settings);
}

export function resizeWorkbookSheet(
  sheet: WorkbookSheet,
  axis: 'row' | 'column',
  start: number,
  end: number,
  pixels: number,
) {
  const settings = layout(sheet);
  const config = record(settings.config);
  const sizeKey = axis === 'row' ? 'rowlen' : 'columnlen';
  const customKey = axis === 'row' ? 'customHeight' : 'customWidth';
  const dimensions = record(config[sizeKey]);
  const custom = record(config[customKey]);
  for (let index = start - 1; index < end; index += 1) {
    dimensions[String(index)] = pixels;
    custom[String(index)] = 1;
  }
  settings.config = { ...config, [sizeKey]: dimensions, [customKey]: custom };

  return withLayout(sheet, settings);
}
