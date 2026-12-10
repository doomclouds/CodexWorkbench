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

function readRange(sheet: WorkbookSheet, first: CellAddress, last: CellAddress, read: ReadValue) {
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
  const values: WorkbookScalar[][] = [];
  for (let r = rows.start; r <= rows.end; r += 1) {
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
    supply(readRange(reference(first), first, last, read));
  });

  for (const item of pending) {
    current = item;
    required.clear();
    const parsed = parser.parse(item.cell.formula.slice(1), { sheetId: item.sheet.sheetId });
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
