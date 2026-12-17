import { Parser, columnLabelToIndex, type CellAddress } from '@fortune-sheet/formula-parser';
import {
  maxWorkbookColumns,
  maxWorkbookRows,
  type WorkbookFormulaCell,
  type WorkbookScalar,
  type WorkbookSheet,
} from './model.js';

interface Calculation {
  readonly sheet: WorkbookSheet;
  readonly column: number;
  readonly cell: WorkbookFormulaCell;
  readonly dependents: Calculation[];
  waiting: number;
  value?: WorkbookScalar;
  error?: string;
}

function scalar(result: unknown): WorkbookScalar {
  if (result == null) {
    return 0;
  }
  if (typeof result === 'number') {
    return Number.isFinite(result) ? result : '#NUM!';
  }
  if (typeof result === 'string' || typeof result === 'boolean') {
    return result;
  }
  if (result instanceof Date) {
    return result.toString();
  }

  return '#VALUE!';
}

function collectCalculations(sheets: readonly WorkbookSheet[]) {
  const pending: Calculation[] = [];
  const positions = new Map<WorkbookSheet, Map<number, Calculation>>();
  for (const sheet of sheets) {
    const cells = new Map<number, Calculation>();
    positions.set(sheet, cells);
    sheet.rows.forEach((row, r) => {
      row.values.forEach((cell, c) => {
        if (cell && typeof cell === 'object') {
          const calculation: Calculation = { sheet, column: c, cell, dependents: [], waiting: 0 };
          cells.set((r + 1) * maxWorkbookColumns + c, calculation);
          pending.push(calculation);
        }
      });
    });
  }

  return { positions, pending };
}

function rangeBounds(start: number, end: number, filled: number, limit: number) {
  if (start === -1 && end === -1) {
    return { start: 0, end: filled - 1 };
  }
  if (start < 0 || end >= limit) {
    throw new Error('#REF!');
  }

  return { start, end };
}

type ReadValue = (sheet: WorkbookSheet, row: number, column: number) => WorkbookScalar;

const directRangeSum =
  /^=[Ss][Uu][Mm]\(\$?([A-Za-z]{1,2})\$?([1-9]\d{0,4}):\$?([A-Za-z]{1,2})\$?([1-9]\d{0,4})\)$/u;

interface RangeSum {
  readonly calculation: Calculation;
  readonly firstRow: number;
  readonly lastRow: number;
  readonly firstColumn: number;
  readonly lastColumn: number;
}

function sumRange(calculation: Calculation): RangeSum | undefined {
  const match = directRangeSum.exec(calculation.cell.formula);
  if (!match) {
    return;
  }

  const a = columnLabelToIndex(match[1]!);
  const b = columnLabelToIndex(match[3]!);
  const r = Number(match[2]) - 1;
  const s = Number(match[4]) - 1;
  if (Math.max(a, b) >= maxWorkbookColumns || Math.max(r, s) > maxWorkbookRows) {
    return;
  }

  return {
    calculation,
    firstRow: Math.min(r, s),
    lastRow: Math.max(r, s),
    firstColumn: Math.min(a, b),
    lastColumn: Math.max(a, b),
  };
}

function completedPrefix(previous: RangeSum | undefined, next: RangeSum) {
  if (!previous || previous.calculation.sheet !== next.calculation.sheet) {
    return;
  }

  const value = previous.calculation.value;
  const sameColumns =
    previous.firstColumn === next.firstColumn && previous.lastColumn === next.lastColumn;
  const extendsRows = previous.firstRow === next.firstRow && previous.lastRow <= next.lastRow;

  if (sameColumns && extendsRows && typeof value === 'number') {
    return { value, nextRow: previous.lastRow + 1 };
  }
}

type SumPrefix = ReturnType<typeof completedPrefix>;

function sumNumericRows(range: RangeSum, prefix: SumPrefix) {
  const rows = range.calculation.sheet.rows;
  let total = prefix?.value ?? 0;
  const start = prefix?.nextRow ?? range.firstRow;
  if (start === 0) {
    return;
  }

  const last = Math.min(range.lastRow, rows.length);
  for (let r = start; r <= last; r += 1) {
    const values = rows[r - 1]!.values;
    let subtotal = 0;
    for (let c = range.firstColumn; c <= range.lastColumn; c += 1) {
      const value = values[c];
      if (typeof value === 'number') {
        subtotal += value;
      } else if (value != null) {
        return;
      }
    }
    total += subtotal;
  }
  return total;
}

function readRange(
  sheet: WorkbookSheet,
  first: CellAddress,
  last: CellAddress,
  read: ReadValue,
  prefix?: SumPrefix,
) {
  const rows = rangeBounds(
    first.row.index,
    last.row.index,
    sheet.rows.length + 1,
    maxWorkbookRows + 1,
  );
  const columns = rangeBounds(
    first.column.index,
    last.column.index,
    sheet.columns.length,
    maxWorkbookColumns,
  );
  const values: WorkbookScalar[][] = prefix ? [[prefix.value]] : [];
  for (let r = prefix?.nextRow ?? rows.start; r <= rows.end; r += 1) {
    const row: WorkbookScalar[] = [];
    for (let c = columns.start; c <= columns.end; c += 1) {
      row.push(read(sheet, r, c));
    }
    values.push(row);
  }

  return values;
}

export function recalculateWorkbook(sheets: readonly WorkbookSheet[]): readonly WorkbookSheet[] {
  const { positions, pending } = collectCalculations(sheets);
  if (!pending.length) {
    return sheets;
  }

  const names = new Map(sheets.map((sheet) => [sheet.name.toLowerCase(), sheet]));
  const parser = new Parser();
  let current = pending[0]!;
  const columnSums: (RangeSum | undefined)[] = [];
  let previousSum: RangeSum | undefined;
  let prefix: SumPrefix;
  const required = new Set<Calculation>();

  function reference(address: CellAddress) {
    const sheet = address.sheetName ? names.get(address.sheetName.toLowerCase()) : current.sheet;
    if (!sheet) {
      throw new Error('#REF!');
    }

    return sheet;
  }

  function read(sheet: WorkbookSheet, row: number, col: number): WorkbookScalar {
    const invalidColumn = col < 0 || col >= maxWorkbookColumns;
    const invalidRow = row < 0 || row > maxWorkbookRows;
    if (invalidColumn || invalidRow) {
      throw new Error('#REF!');
    }
    if (row === 0) {
      return sheet.columns[col]?.name ?? null;
    }

    const cell = sheet.rows[row - 1]?.values[col] ?? null;
    if (cell === null || typeof cell !== 'object') {
      return cell;
    }

    const dependency = positions.get(sheet)!.get(row * maxWorkbookColumns + col)!;
    if (dependency.error) {
      throw new Error(dependency.error);
    }

    if (dependency.value === undefined) {
      required.add(dependency);
      return 0;
    }

    return dependency.value;
  }

  parser.on('callCellValue', (address, _options, supply) => {
    supply(read(reference(address), address.row.index, address.column.index));
  });
  parser.on('callRangeValue', (first, last, _options, supply) => {
    const sheet = reference(first);
    supply(readRange(sheet, first, last, read, prefix));
  });

  function evaluate(item: Calculation) {
    prefix = undefined;
    const previous = columnSums[item.column]?.calculation;
    if (
      previous?.sheet === item.sheet &&
      previous.cell.formula === item.cell.formula &&
      typeof previous.value === 'number'
    ) {
      return { error: null, result: previous.value };
    }

    const range = sumRange(item);
    if (range) {
      prefix =
        completedPrefix(columnSums[item.column], range) ?? completedPrefix(previousSum, range);
      columnSums[item.column] = range;
      previousSum = range;
      const value = sumNumericRows(range, prefix);
      if (value !== undefined) {
        return { error: null, result: value };
      }
    }
    return parser.parse(item.cell.formula.slice(1), { sheetId: item.sheet.sheetId });
  }

  for (const item of pending) {
    current = item;
    required.clear();
    const parsed = evaluate(item);
    if (required.size) {
      item.waiting = required.size;
      required.forEach((dependency) => dependency.dependents.push(item));
      continue;
    }

    if (parsed.error) {
      item.error = parsed.error;
    }
    item.value = parsed.error ?? scalar(parsed.result);
    for (const dependent of item.dependents) {
      dependent.waiting -= 1;
      if (!dependent.waiting) {
        pending.push(dependent);
      }
    }
  }

  return sheets.map((sheet) => ({
    ...sheet,
    rows: sheet.rows.map((row, r) => ({
      ...row,
      values: row.values.map((cell, c) => {
        const calculation = positions.get(sheet)!.get((r + 1) * maxWorkbookColumns + c);
        return calculation
          ? { formula: calculation.cell.formula, value: calculation.value ?? '#REF!' }
          : cell;
      }),
    })),
  }));
}
