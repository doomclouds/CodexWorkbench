import type {
  WorkbookBatchEdit as BatchMessage,
  WorkbookChart as ChartMessage,
  WorkbookChartPatch as ChartPatchMessage,
  WorkbookRangeStyle,
  WorkbookValue,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import type {
  WorkbookBatchEdit,
  WorkbookCell,
  WorkbookChart,
  WorkbookChartPatch,
  WorkbookRangeFormat,
} from '../../modules/workbooks/application/index.js';
import { HttpRequestError } from './request.js';

const numbers = [undefined, 'general', 'text', 'number', 'currency', 'percent', 'date'] as const;
const horizontal = [undefined, 'left', 'center', 'right'] as const;
const vertical = [undefined, 'top', 'center', 'bottom'] as const;
const wrappers = [undefined, 'clip', 'overflow', 'wrap'] as const;
const dimensions = [undefined, 'row', 'column'] as const;
const chartTypes = [undefined, 'column', 'bar', 'line', 'pie'] as const;
const presets = [
  undefined,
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
] as const;
const lines = [undefined, 'thin', 'dotted', 'dashed', 'medium', 'thick'] as const;

function enumValue<Value extends string>(values: readonly (Value | undefined)[], index: number) {
  const value = values[index];
  if (value === undefined) {
    throw new HttpRequestError(400, '工作簿操作中的选项无效。');
  }

  return value;
}

function optionalEnum<Value extends string>(
  values: readonly (Value | undefined)[],
  index: number | undefined,
) {
  return index === undefined ? undefined : enumValue(values, index);
}

function decodeFormat(style: WorkbookRangeStyle | undefined): WorkbookRangeFormat {
  if (!style) {
    throw new HttpRequestError(400, '请为区域指定格式。');
  }

  const { numberFormat, border } = style;
  return {
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    bold: style.bold,
    italic: style.italic,
    underline: style.underline,
    textColor: style.textColor,
    fillColor: style.fillColor,
    horizontalAlign: optionalEnum(horizontal, style.horizontalAlign),
    verticalAlign: optionalEnum(vertical, style.verticalAlign),
    wrap: optionalEnum(wrappers, style.wrap),
    numberFormat: numberFormat && {
      kind: enumValue(numbers, numberFormat.kind),
      decimalPlaces: numberFormat.decimalPlaces,
      currencySymbol: numberFormat.currencySymbol,
    },
    border: border && {
      preset: enumValue(presets, border.preset),
      color: border.color,
      lineStyle: optionalEnum(lines, border.lineStyle),
    },
  };
}

type ValidationEdit = Extract<WorkbookBatchEdit, { kind: 'validation' }>;
type ChartEdit = Extract<WorkbookBatchEdit, { kind: 'chart' }>;
type ValidationMessage = Extract<BatchMessage['operation'], { case: 'validation' }>['value'];
type ChartEditMessage = Extract<BatchMessage['operation'], { case: 'chart' }>['value'];

function decodeValidation({ operation }: ValidationMessage): ValidationEdit['operation'] {
  if (operation.case === 'list') {
    return {
      kind: 'list',
      values: operation.value.values,
      rejectInvalid: operation.value.rejectInvalid ?? true,
    };
  }
  if (operation.case === 'clear' && operation.value) {
    return { kind: 'clear' };
  }

  throw new HttpRequestError(400, '请选择设置或清除下拉列表。');
}

function decodeChartPatch({
  id,
  title,
  type,
  source,
  position,
}: ChartPatchMessage): WorkbookChartPatch {
  return {
    id,
    title,
    type: optionalEnum(chartTypes, type),
    source: source && {
      startRow: source.startRow,
      endRow: source.endRow,
      startColumn: source.startColumn,
      endColumn: source.endColumn,
    },
    position: position && {
      row: position.row,
      column: position.column,
      offsetX: position.offsetX,
      offsetY: position.offsetY,
    },
  };
}

interface Decoders {
  readonly cell: (input: WorkbookValue | undefined) => WorkbookCell;
  readonly chart: (input: ChartMessage) => WorkbookChart;
}

function decodeChartEdit(
  { operation }: ChartEditMessage,
  chart: Decoders['chart'],
): ChartEdit['operation'] {
  switch (operation.case) {
    case 'create':
      return { kind: 'create', chart: chart(operation.value) };
    case 'update':
      return { kind: 'update', chart: decodeChartPatch(operation.value) };
    case 'deleteChartId':
      return { kind: 'delete', chartId: operation.value };
    case undefined:
      throw new HttpRequestError(400, '请选择要执行的图表操作。');
  }
}

export function decodeWorkbookBatchEdit(
  { sheetId, operation }: BatchMessage,
  decode: Decoders,
): WorkbookBatchEdit {
  switch (operation.case) {
    case 'writeRange': {
      const { address, rows } = operation.value;
      return {
        kind: 'writeRange',
        sheetId,
        address,
        rows: rows.map(({ values }) => values.map(decode.cell)),
      };
    }
    case 'formatRange':
      return {
        kind: 'formatRange',
        sheetId,
        address: operation.value.address,
        style: decodeFormat(operation.value.style),
      };
    case 'validation':
      return {
        kind: 'validation',
        sheetId,
        address: operation.value.address,
        operation: decodeValidation(operation.value),
      };
    case 'freeze':
      return {
        kind: 'freeze',
        sheetId,
        rows: operation.value.rows,
        columns: operation.value.columns,
      };
    case 'dimension': {
      const { axis, start, end, pixels } = operation.value;
      return {
        kind: 'dimension',
        sheetId,
        axis: enumValue(dimensions, axis),
        start,
        end: end ?? start,
        pixels,
      };
    }
    case 'chart':
      return { kind: 'chart', sheetId, operation: decodeChartEdit(operation.value, decode.chart) };
    case undefined:
      throw new HttpRequestError(400, '请选择工作簿批量修改操作。');
  }
}
