import type { WorkbookChart } from '../../data/workbooks/index.js';

type ChartRange = WorkbookChart['source'];
type ChartPosition = WorkbookChart['position'];

const cellAddress = /^\$?([A-Z]{1,2})\$?([1-9]\d{0,4})$/iu;
const columnLimit = 128;
const rowLimit = 10_001;

export function chartCellAddress({ row, column }: ChartPosition): string {
  const first = Math.floor(column / 26);
  const prefix = first > 0 ? String.fromCharCode(64 + first) : '';
  return prefix + String.fromCharCode(65 + (column % 26)) + String(row + 1);
}

export function chartRangeAddress(range: ChartRange): string {
  return (
    chartCellAddress({ row: range.startRow, column: range.startColumn }) +
    ':' +
    chartCellAddress({ row: range.endRow, column: range.endColumn })
  );
}

export function parseChartCell(address: string): ChartPosition | undefined {
  const [, letters, digits] = cellAddress.exec(address.trim()) ?? [];
  if (!letters || !digits) {
    return undefined;
  }

  const row = Number(digits) - 1;
  const upper = letters.toUpperCase();
  const first = upper.charCodeAt(0) - 65;
  const column = upper.length === 1 ? first : (first + 1) * 26 + upper.charCodeAt(1) - 65;

  return column < columnLimit && row < rowLimit ? { row, column } : undefined;
}

export function isChartRange(range: ChartRange | undefined): range is ChartRange {
  return Boolean(
    range &&
    range.startRow >= 0 &&
    range.startColumn >= 0 &&
    range.endRow < rowLimit &&
    range.endColumn < columnLimit &&
    range.endRow > range.startRow &&
    range.endColumn > range.startColumn,
  );
}

export function parseChartRange(address: string): ChartRange | undefined {
  const parts = address.split(':');
  if (parts.length !== 2) {
    return undefined;
  }

  const first = parseChartCell(parts[0] ?? '');
  const last = parseChartCell(parts[1] ?? '');
  if (!first || !last) {
    return undefined;
  }

  const range = {
    startRow: Math.min(first.row, last.row),
    endRow: Math.max(first.row, last.row),
    startColumn: Math.min(first.column, last.column),
    endColumn: Math.max(first.column, last.column),
  };

  return isChartRange(range) ? range : undefined;
}

export function nextChartPosition(
  range: ChartRange,
  charts: readonly WorkbookChart[],
  minimum: ChartPosition = { row: 0, column: 0 },
): ChartPosition {
  const column = Math.min(Math.max(range.endColumn + 1, minimum.column), columnLimit - 1);
  const row = charts.reduce(
    (next, chart) => {
      if (chart.position.column === column) {
        return Math.max(next, chart.position.row + 12);
      }

      return next;
    },
    Math.max(range.startRow, minimum.row),
  );

  return { row: Math.min(row, rowLimit - 1), column };
}

type ChartCell = string | number | boolean | null | undefined;
export type ReadChartCell = (row: number, column: number) => ChartCell;

function chartLabel(value: ChartCell, fallback: string): string {
  return value === null || value === undefined || value === '' ? fallback : String(value);
}

function numberValue(value: ChartCell): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function readChartSeries(range: ChartRange, readCell: ReadChartCell) {
  const rows = Array.from(
    { length: range.endRow - range.startRow },
    (_, offset) => range.startRow + 1 + offset,
  );
  const categories = rows.map((row) =>
    chartLabel(readCell(row, range.startColumn), String(row + 1)),
  );
  const columns = Array.from(
    { length: range.endColumn - range.startColumn },
    (_, offset) => range.startColumn + 1 + offset,
  );
  const series = columns.map((column) => ({
    name: chartLabel(
      readCell(range.startRow, column),
      chartCellAddress({ row: range.startRow, column }),
    ),
    values: rows.map((row) => numberValue(readCell(row, column))),
  }));

  return { categories, series: series.filter(({ values }) => values.some((v) => v !== null)) };
}
