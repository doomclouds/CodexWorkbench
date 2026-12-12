import {
  cellAddress,
  rangeAddress,
  type AddressBounds,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
import type {
  WorkbookChart,
  WorkbookSheetSummary,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import * as z from 'zod';
import { tooLarge } from './errors.js';
import { workbookChartTypeName } from './workbook-tool-batch.js';

const nativeNumber = z.union([z.number(), z.string().regex(/^\d+$/u)]).transform(Number);

const nativeStyle = z.object({
  bl: nativeNumber.optional(),
  it: nativeNumber.optional(),
  un: z.union([z.number(), z.string()]).optional(),
  fs: nativeNumber.optional(),
  ff: z.union([z.string(), z.number()]).optional(),
  fc: z.string().max(100).optional(),
  bg: z.string().max(100).optional(),
  ht: nativeNumber.optional(),
  vt: nativeNumber.optional(),
  tb: nativeNumber.optional(),
  ct: z.object({ fa: z.string().max(250).optional() }).optional(),
});
const position = z.number().int().nonnegative();
const nativeCell = z.object({ r: position, c: position, v: nativeStyle });
const cellEntries = z.array(z.unknown());
const validationRule = z.object({
  type: z.string(),
  value1: z.string().max(1000).optional(),
  prohibitInput: z.boolean().optional(),
});
const paneSchema = z.object({
  type: z.string(),
  range: z.object({ row_focus: position.optional(), column_focus: position.optional() }).optional(),
});
const dimensionsSchema = z.record(z.string(), z.number());
const axisRange = z.tuple([position, position]);
const borderRange = z.object({ row: axisRange, column: axisRange });
const borderSchema = z.object({
  rangeType: z.literal('range'),
  borderType: z.string().max(48),
  style: nativeNumber.optional(),
  color: z.string().max(100).optional(),
  range: z.array(borderRange),
});
const nativeConfig = z.object({
  rowlen: dimensionsSchema.optional(),
  columnlen: dimensionsSchema.optional(),
  borderInfo: z.array(z.unknown()).optional(),
});
const presentationSchema = z.object({
  celldata: cellEntries.optional(),
  dataVerification: z.record(z.string(), z.unknown()).optional(),
  frozen: paneSchema.optional(),
  config: nativeConfig.optional(),
});

const horizontal = ['center', 'left', 'right'];
const vertical = ['center', 'top', 'bottom'];
const wrapping = ['clip', 'overflow', 'wrap'];
const borderLines = new Map([
  [1, 'thin'],
  [3, 'dotted'],
  [4, 'dashed'],
  [8, 'medium'],
  [13, 'thick'],
]);
const maxPresentationBytes = 128 * 1024;

function includes(rect: AddressBounds, row: number, column: number) {
  return (
    row >= rect.startRow &&
    row <= rect.endRow &&
    column >= rect.startColumn &&
    column <= rect.endColumn
  );
}

function format(rect: AddressBounds, input: unknown) {
  const parsed = nativeCell.safeParse(input);
  if (!parsed.success || !includes(rect, parsed.data.r, parsed.data.c)) {
    return [];
  }

  const { r, c, v } = parsed.data;

  return [
    {
      address: cellAddress(r, c),
      numberFormat: v.ct?.fa,
      fontFamily: typeof v.ff === 'string' ? v.ff : undefined,
      fontSize: v.fs,
      bold: v.bl === undefined ? undefined : v.bl === 1,
      italic: v.it === undefined ? undefined : v.it === 1,
      underline: v.un === undefined ? undefined : v.un === '1' || v.un === 1,
      textColor: v.fc,
      fillColor: v.bg,
      horizontalAlign: horizontal[v.ht ?? -1],
      verticalAlign: vertical[v.vt ?? -1],
      wrap: wrapping[v.tb ?? -1],
    },
  ];
}

function validation(rect: AddressBounds, address: string, input: unknown) {
  const match = /^(\d+)_(\d+)$/u.exec(address);
  if (!match) {
    return [];
  }

  const [, row, column] = match;
  const r = Number(row);
  const c = Number(column);
  const parsed = validationRule.safeParse(input);
  if (!parsed.success || !includes(rect, r, c)) {
    return [];
  }

  const { type, value1, prohibitInput } = parsed.data;
  const choices = type === 'dropdown' && value1 ? value1.split(',') : undefined;

  return [{ address: cellAddress(r, c), type, choices, rejectInvalid: prohibitInput }];
}

function chartEntry({ id, title, type, source, position }: WorkbookChart) {
  if (!source || !position) {
    return [];
  }

  return [
    {
      chartId: id,
      title,
      type: workbookChartTypeName(type),
      source: rangeAddress(source),
      position: cellAddress(position.row, position.column),
      offsetX: position.offsetX,
      offsetY: position.offsetY,
    },
  ];
}

function frozenCounts(value: z.infer<typeof paneSchema> | undefined) {
  const { type, range } = value ?? {};
  const rowCount = type === 'row' || type === 'both' ? 1 : 0;
  const columnCount = type === 'column' || type === 'both' ? 1 : 0;

  return {
    rows: type === 'rangeRow' || type === 'rangeBoth' ? (range?.row_focus ?? 0) + 1 : rowCount,
    columns:
      type === 'rangeColumn' || type === 'rangeBoth' ? (range?.column_focus ?? 0) + 1 : columnCount,
  };
}

function sizes(data: Record<string, number> | undefined, first: number, last: number) {
  return Object.entries(data ?? {}).flatMap(([offset, pixels]) => {
    const index = Number(offset);
    return index >= first && index <= last ? [{ index: index + 1, pixels }] : [];
  });
}

function borderRanges(rect: AddressBounds, input: unknown) {
  const parsed = borderSchema.safeParse(input);
  if (!parsed.success) {
    return [];
  }

  const { range, borderType, color, style } = parsed.data;
  const addresses = range.flatMap(({ row, column }) => {
    const overlap = {
      startRow: Math.max(row[0], rect.startRow),
      endRow: Math.min(row[1], rect.endRow),
      startColumn: Math.max(column[0], rect.startColumn),
      endColumn: Math.min(column[1], rect.endColumn),
    };
    const empty = overlap.startRow > overlap.endRow || overlap.startColumn > overlap.endColumn;
    return empty ? [] : [rangeAddress(overlap)];
  });

  const preset = borderType === 'border-slash' ? 'diagonal' : borderType.replace(/^border-/u, '');
  const lineStyle = style === undefined ? undefined : borderLines.get(style);

  return addresses.length ? [{ addresses, preset, color, lineStyle }] : [];
}

export function sheetPresentation(
  { nativeJson, charts }: WorkbookSheetSummary,
  rect: AddressBounds,
) {
  const parsed = presentationSchema.safeParse(nativeJson ? JSON.parse(nativeJson) : {});
  const { celldata, dataVerification, config, frozen } = parsed.data ?? {};
  const output = {
    styles: (celldata ?? []).flatMap((entry) => format(rect, entry)),
    validations: Object.entries(dataVerification ?? {}).flatMap(([position, entry]) =>
      validation(rect, position, entry),
    ),
    charts: charts.flatMap(chartEntry),
    frozen: nativeJson === undefined ? { rows: 1, columns: 0 } : frozenCounts(frozen),
    borders: (config?.borderInfo ?? []).flatMap((entry) => borderRanges(rect, entry)),
    rowHeights: sizes(config?.rowlen, rect.startRow, rect.endRow),
    columnWidths: sizes(config?.columnlen, rect.startColumn, rect.endColumn),
  };

  if (new TextEncoder().encode(JSON.stringify(output)).byteLength > maxPresentationBytes) {
    throw tooLarge('工作表外观数据超过单次读取限制，请缩小地址范围。');
  }

  return output;
}
