import { z } from 'zod';
import { invalidArgument } from './errors.js';

const reference = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,4})$/u;
const maxRow = 10_001;
const maxColumn = 128;

export interface AddressBounds {
  readonly startRow: number;
  readonly endRow: number;
  readonly startColumn: number;
  readonly endColumn: number;
}

function indexOfColumn(text: string) {
  let index = 0;
  for (const letter of text.toUpperCase()) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }

  return index - 1;
}

function coordinate(text: string | undefined) {
  const parts = text?.match(reference);
  if (!parts?.[1] || !parts[2]) {
    return undefined;
  }

  const row = Number(parts[2]) - 1;
  const column = indexOfColumn(parts[1]);

  return row < maxRow && column < maxColumn ? { row, column } : undefined;
}

export function addressBounds(address: string): AddressBounds | undefined {
  const [left, right, extra] = address.split(':');
  if (extra !== undefined) {
    return undefined;
  }

  const first = coordinate(left);
  const last = coordinate(right ?? left);
  if (!first || !last) {
    return undefined;
  }
  if (first.row > last.row || first.column > last.column) {
    return undefined;
  }

  return {
    startRow: first.row,
    endRow: last.row,
    startColumn: first.column,
    endColumn: last.column,
  };
}

export function bounds(address: string) {
  const result = addressBounds(address);
  if (!result) {
    throw invalidArgument('请输入有效的单元格地址或范围，例如 E8 或 A1:E8。');
  }

  return result;
}

export function cellAddress(row: number, column: number) {
  let letters = '';
  for (let remaining = column + 1; remaining > 0; remaining = Math.floor((remaining - 1) / 26)) {
    letters = String.fromCharCode(65 + ((remaining - 1) % 26)) + letters;
  }

  return letters + String(row + 1);
}

export function rangeAddress(bounds: AddressBounds) {
  const first = cellAddress(bounds.startRow, bounds.startColumn);
  const last = cellAddress(bounds.endRow, bounds.endColumn);

  return first === last ? first : first + ':' + last;
}

export const workbookAddress = z
  .string()
  .trim()
  .max(30)
  .refine((value) => Boolean(addressBounds(value)))
  .describe('A1 地址或矩形范围，例如 E8、A1:E8。第 1 行是表头。');
export const workbookSingleCell = workbookAddress.refine((value) => !value.includes(':'));
