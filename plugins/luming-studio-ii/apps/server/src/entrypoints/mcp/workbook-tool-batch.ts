import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  WorkbookBorderLine,
  WorkbookBorderPreset,
  WorkbookChartType,
  WorkbookDimensionAxis,
  WorkbookHorizontalAlign,
  WorkbookNumberFormatKind,
  WorkbookVerticalAlign,
  WorkbookWrap,
  type WorkbookApplyBatchSchema,
  type WorkbookBatchEditSchema,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { z } from 'zod';
import { artifactIdentifier } from './artifact-tool-input.js';
import { bounds, workbookAddress, workbookSingleCell } from './workbook-tool-address.js';
import { inputRow, workbookInputRows } from './workbook-tool-values.js';

const sheet = { sheetId: artifactIdentifier };
const range = { ...sheet, address: workbookAddress };
const chart = { ...sheet, chartId: artifactIdentifier };
const color = z
  .string()
  .regex(/^(?:#[0-9a-fA-F]{6})?$/u)
  .describe('六位十六进制 RGB 颜色，例如 #1F4D43。');
const title = z.string().trim().min(1).max(200);
const numberKinds = {
  general: WorkbookNumberFormatKind.GENERAL,
  text: WorkbookNumberFormatKind.TEXT,
  number: WorkbookNumberFormatKind.NUMBER,
  currency: WorkbookNumberFormatKind.CURRENCY,
  percent: WorkbookNumberFormatKind.PERCENT,
  date: WorkbookNumberFormatKind.DATE,
};
const horizontal = {
  left: WorkbookHorizontalAlign.LEFT,
  center: WorkbookHorizontalAlign.CENTER,
  right: WorkbookHorizontalAlign.RIGHT,
};
const vertical = {
  top: WorkbookVerticalAlign.TOP,
  center: WorkbookVerticalAlign.CENTER,
  bottom: WorkbookVerticalAlign.BOTTOM,
};
const wrapping = {
  clip: WorkbookWrap.CLIP,
  overflow: WorkbookWrap.OVERFLOW,
  wrap: WorkbookWrap.WRAP,
};
const borders = {
  none: WorkbookBorderPreset.NONE,
  all: WorkbookBorderPreset.ALL,
  outside: WorkbookBorderPreset.OUTSIDE,
  inside: WorkbookBorderPreset.INSIDE,
  top: WorkbookBorderPreset.TOP,
  bottom: WorkbookBorderPreset.BOTTOM,
  left: WorkbookBorderPreset.LEFT,
  right: WorkbookBorderPreset.RIGHT,
  horizontal: WorkbookBorderPreset.HORIZONTAL,
  vertical: WorkbookBorderPreset.VERTICAL,
  diagonal: WorkbookBorderPreset.DIAGONAL,
};
const lines = {
  thin: WorkbookBorderLine.THIN,
  dotted: WorkbookBorderLine.DOTTED,
  dashed: WorkbookBorderLine.DASHED,
  medium: WorkbookBorderLine.MEDIUM,
  thick: WorkbookBorderLine.THICK,
};
const chartTypes = {
  column: WorkbookChartType.COLUMN,
  bar: WorkbookChartType.BAR,
  line: WorkbookChartType.LINE,
  pie: WorkbookChartType.PIE,
};
const chartTypeNames = new Map(Object.entries(chartTypes).map(([kind, code]) => [code, kind]));

export function workbookChartTypeName(type: WorkbookChartType) {
  return chartTypeNames.get(type);
}

const style = z
  .strictObject({
    numberFormat: z
      .strictObject({
        kind: z.enum(['general', 'text', 'number', 'currency', 'percent', 'date']),
        decimalPlaces: z.number().int().min(0).max(10).optional(),
        currencySymbol: z.enum(['¥', '$', '€', '£']).optional(),
      })
      .optional(),
    fontFamily: z
      .string()
      .max(64)
      .regex(/^[\p{L}\p{N} _-]*$/u)
      .optional(),
    fontSize: z.number().int().min(8).max(72).optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    textColor: color.optional(),
    fillColor: color.optional(),
    horizontalAlign: z.enum(['left', 'center', 'right']).optional(),
    verticalAlign: z.enum(['top', 'center', 'bottom']).optional(),
    wrap: z.enum(['clip', 'overflow', 'wrap']).optional(),
    border: z
      .strictObject({
        preset: z.enum([
          'none',
          'all',
          'outside',
          'inside',
          'top',
          'bottom',
          'left',
          'right',
          'horizontal',
          'vertical',
          'diagonal',
        ]),
        color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/u)
          .optional(),
        lineStyle: z.enum(['thin', 'dotted', 'dashed', 'medium', 'thick']).optional(),
      })
      .optional(),
  })
  .refine((value) => Object.keys(value).length > 0)
  .describe(
    '仅更新传入的样式。人民币两位小数用 {numberFormat:{kind:"currency",currencySymbol:"¥",decimalPlaces:2}}。',
  );
const chartType = z.enum(['column', 'bar', 'line', 'pie']);
const chartRange = workbookAddress.describe('图表数据矩形，首行为标题，首列为分类。');
const position = workbookSingleCell.describe('图表左上角的工作表地址，例如 F2。');
const size = z.number().int().min(1).max(10_001);
const batchEdit = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('write_range'),
    ...range,
    rows: workbookInputRows.min(1),
  }),
  z.strictObject({ kind: z.literal('format_range'), ...range, style }),
  z.strictObject({
    kind: z.literal('set_validation'),
    ...range,
    values: z.array(z.string().trim().min(1).max(250)).min(1).max(64),
    rejectInvalid: z.boolean().optional(),
  }),
  z.strictObject({ kind: z.literal('clear_validation'), ...range }),
  z.strictObject({
    kind: z.literal('freeze'),
    ...sheet,
    rows: z.number().int().min(0).max(10_001),
    columns: z.number().int().min(0).max(128),
  }),
  z
    .strictObject({
      kind: z.literal('resize'),
      ...sheet,
      axis: z.enum(['row', 'column']),
      start: size,
      end: size.optional(),
      pixels: z.number().min(8).max(1800),
    })
    .describe('行号与列序号均从 1 开始。'),
  z.strictObject({
    kind: z.literal('create_chart'),
    ...chart,
    title,
    type: chartType,
    source: chartRange,
    position,
  }),
  z.strictObject({
    kind: z.literal('update_chart'),
    ...chart,
    title: title.optional(),
    type: chartType.optional(),
    source: chartRange.optional(),
    position: position.optional(),
  }),
  z.strictObject({ kind: z.literal('delete_chart'), ...chart }),
]);
export const workbookBatchEdits = z
  .array(batchEdit)
  .min(1)
  .max(128)
  .describe('依次执行并一次提交。每项用 sheetId 定位；图表创建用唯一 chartId，后续编辑沿用。');

function rangeStyle(input: z.infer<typeof style>) {
  const { numberFormat, horizontalAlign, verticalAlign, wrap, border, ...other } = input;
  return {
    ...other,
    numberFormat: numberFormat && { ...numberFormat, kind: numberKinds[numberFormat.kind] },
    horizontalAlign: horizontalAlign && horizontal[horizontalAlign],
    verticalAlign: verticalAlign && vertical[verticalAlign],
    wrap: wrap && wrapping[wrap],
    border: border && {
      preset: borders[border.preset],
      color: border.color,
      lineStyle: border.lineStyle && lines[border.lineStyle],
    },
  };
}

function chartPosition(address: string) {
  const { startRow, startColumn } = bounds(address);
  return { row: startRow, column: startColumn };
}

function chartPatch(input: Extract<z.infer<typeof batchEdit>, { kind: 'update_chart' }>) {
  return {
    id: input.chartId,
    title: input.title,
    type: input.type && chartTypes[input.type],
    source: input.source ? bounds(input.source) : undefined,
    position: input.position ? chartPosition(input.position) : undefined,
  };
}

type Operation = MessageInitShape<typeof WorkbookBatchEditSchema>['operation'];

function editOperation(input: z.infer<typeof batchEdit>): Operation {
  switch (input.kind) {
    case 'write_range':
      return {
        case: 'writeRange',
        value: { address: input.address, rows: input.rows.map(inputRow) },
      };
    case 'format_range':
      return {
        case: 'formatRange',
        value: { address: input.address, style: rangeStyle(input.style) },
      };
    case 'set_validation':
      return {
        case: 'validation',
        value: {
          address: input.address,
          operation: {
            case: 'list',
            value: { values: input.values, rejectInvalid: input.rejectInvalid },
          },
        },
      };
    case 'clear_validation':
      return {
        case: 'validation',
        value: { address: input.address, operation: { case: 'clear', value: true } },
      };
    case 'freeze':
      return { case: 'freeze', value: { rows: input.rows, columns: input.columns } };
    case 'resize':
      return {
        case: 'dimension',
        value: {
          axis: input.axis === 'row' ? WorkbookDimensionAxis.ROW : WorkbookDimensionAxis.COLUMN,
          start: input.start,
          end: input.end,
          pixels: input.pixels,
        },
      };
    case 'create_chart':
      return {
        case: 'chart',
        value: {
          operation: {
            case: 'create',
            value: {
              id: input.chartId,
              title: input.title,
              type: chartTypes[input.type],
              source: bounds(input.source),
              position: chartPosition(input.position),
            },
          },
        },
      };
    case 'update_chart':
      return { case: 'chart', value: { operation: { case: 'update', value: chartPatch(input) } } };
    case 'delete_chart':
      return {
        case: 'chart',
        value: { operation: { case: 'deleteChartId', value: input.chartId } },
      };
  }
}

export function batchMessage(
  edits: z.infer<typeof workbookBatchEdits>,
): MessageInitShape<typeof WorkbookApplyBatchSchema> {
  return {
    edits: edits.map((edit) => ({ sheetId: edit.sheetId, operation: editOperation(edit) })),
  };
}
