import { Parser, type CellAddress } from '@fortune-sheet/formula-parser';
import {
  maxWorkbookColumns,
  maxWorkbookRows,
  type WorkbookFormulaCell,
  type WorkbookScalar,
  type WorkbookSheet,
} from './model.js';

interface Calculation {
  readonly sheet: WorkbookSheet;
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
          const calculation: Calculation = { sheet, cell, dependents: [], waiting: 0 };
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

const directRangeSum = /^=SUM\(\$?[A-Z]{1,3}\$?[1-9]\d{0,4}:\$?[A-Z]{1,3}\$?[1-9]\d{0,4}\)$/iu;

interface RangeSum {
  readonly calculation: Calculation;
  readonly first: CellAddress;
  readonly last: CellAddress;
}

function completedPrefix(previous: RangeSum | undefined, next: RangeSum) {
  if (!previous || previous.calculation.sheet !== next.calculation.sheet) {
    return;
  }

  const value = previous.calculation.value;
  const sameColumns =
    previous.first.column.index === next.first.column.index &&
    previous.last.column.index === next.last.column.index;
  const extendsRows =
    previous.first.row.index === next.first.row.index &&
    previous.last.row.index <= next.last.row.index;

  if (sameColumns && extendsRows && typeof value === 'number') {
    return { value, nextRow: previous.last.row.index + 1 };
  }
}

function evaluate(parser: Parser, item: Calculation, lastSum?: RangeSum) {
  const previous = lastSum?.calculation;
  if (
    previous?.sheet === item.sheet &&
    previous.cell.formula === item.cell.formula &&
    typeof previous.value === 'number'
  ) {
    return { error: null, result: previous.value };
  }

  return parser.parse(item.cell.formula.slice(1), { sheetId: item.sheet.sheetId });
}

function readRange(
  sheet: WorkbookSheet,
  first: CellAddress,
  last: CellAddress,
  read: ReadValue,
  prefix?: ReturnType<typeof completedPrefix>,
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
  let previousSum: RangeSum | undefined;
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
    if (!directRangeSum.test(current.cell.formula)) {
      supply(readRange(sheet, first, last, read));
      return;
    }

    const next = { calculation: current, first, last };
    const prefix = completedPrefix(previousSum, next);
    previousSum = next;
    supply(readRange(sheet, first, last, read, prefix));
  });

  for (const item of pending) {
    current = item;
    required.clear();
    const parsed = evaluate(parser, item, previousSum);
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
