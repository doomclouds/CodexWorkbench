import { WorkbookError } from './error.js';
import {
  maxWorkbookColumns,
  maxWorkbookRows,
  type WorkbookCell,
  type WorkbookSheet,
} from './model.js';

export type WorkbookFindMatchIn = 'value' | 'formula' | 'both';

export interface WorkbookFindRange {
  readonly startRow: number;
  readonly endRow: number;
  readonly startColumn: number;
  readonly endColumn: number;
}

export interface WorkbookFindInput {
  readonly workbookId: string;
  readonly sheetId?: string | undefined;
  readonly revision?: bigint | undefined;
  readonly range?: WorkbookFindRange | undefined;
  readonly query: string;
  readonly matchIn: WorkbookFindMatchIn;
  readonly matchCase: boolean;
  readonly pageSize: number;
  readonly cursor: string;
}

interface Search {
  readonly sheetId?: string | undefined;
  readonly range: WorkbookFindRange;
  readonly query: string;
  readonly matchIn: WorkbookFindMatchIn;
  readonly matchCase: boolean;
  readonly pageSize: number;
  readonly offset: number;
}
export interface CellMatch {
  readonly sheetId: string;
  readonly sheetName: string;
  readonly row: number;
  readonly column: number;
  readonly rowId?: string | undefined;
  readonly columnId: string;
  readonly cell: WorkbookCell;
  readonly matchedValue: boolean;
  readonly matchedFormula: boolean;
  readonly valueTruncated: boolean;
  readonly formulaTruncated: boolean;
}

interface PositionedMatch {
  readonly offset: number;
  readonly item: CellMatch;
}

const rowSpan = maxWorkbookColumns;
const sheetSpan = (maxWorkbookRows + 1) * rowSpan;
const maxResultText = 384;

export const workbookFindDefaultRange = {
  startRow: 0,
  endRow: maxWorkbookRows,
  startColumn: 0,
  endColumn: maxWorkbookColumns - 1,
};

function validIndex(value: number, limit: number) {
  return Number.isInteger(value) && value >= 0 && value <= limit;
}

export function validWorkbookFindRange(range: WorkbookFindRange) {
  const { startRow, endRow, startColumn, endColumn } = range;
  const row = validIndex(startRow, endRow) && validIndex(endRow, maxWorkbookRows);
  const column =
    validIndex(startColumn, endColumn) && validIndex(endColumn, maxWorkbookColumns - 1);

  return row && column;
}

function findText(value: string, query: string, matchCase: boolean) {
  const text = matchCase ? value : value.toLowerCase();

  return text.indexOf(query);
}

function excerpt(value: string, index: number) {
  const start = Math.max(0, Math.min(index - 48, value.length - maxResultText));

  return value.slice(start, start + maxResultText).replace(/\p{Cs}/gu, '�');
}

function matchedCell(cell: WorkbookCell, search: Search) {
  const expressed = cell !== null && typeof cell === 'object';
  const value = expressed ? cell.value : cell;
  const formula = expressed ? cell.formula : undefined;
  const valueIndex =
    search.matchIn !== 'formula' && value !== null
      ? findText(String(value), search.query, search.matchCase)
      : -1;
  const formulaIndex =
    search.matchIn !== 'value' && formula !== undefined
      ? findText(formula, search.query, search.matchCase)
      : -1;

  if (valueIndex < 0 && formulaIndex < 0) {
    return undefined;
  }

  const valueTruncated = typeof value === 'string' && value.length > maxResultText;
  const formulaTruncated = formula !== undefined && formula.length > maxResultText;
  const result = valueTruncated ? excerpt(value, valueIndex) : value;

  return {
    cell:
      formula === undefined
        ? result
        : {
            formula: formulaTruncated ? excerpt(formula, formulaIndex) : formula,
            value: result,
          },
    matchedValue: valueIndex >= 0,
    matchedFormula: formulaIndex >= 0,
    valueTruncated,
    formulaTruncated,
  };
}

function* searchSheet(
  sheet: WorkbookSheet,
  search: Search,
  base: number,
): Generator<PositionedMatch> {
  const { range, offset } = search;
  const firstRow = Math.max(range.startRow, Math.floor((offset - base) / rowSpan));
  const lastRow = Math.min(range.endRow, sheet.rows.length);
  for (let row = firstRow; row <= lastRow; row += 1) {
    const source = sheet.rows[row - 1];
    const values = row === 0 ? sheet.columns.map((column) => column.name) : (source?.values ?? []);
    const rowBase = base + row * rowSpan;
    const firstColumn = Math.max(range.startColumn, offset - rowBase);
    const lastColumn = Math.min(range.endColumn, values.length - 1);
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const value = values[column];
      const match = value == null ? undefined : matchedCell(value, search);
      const columnId = sheet.columns[column]?.columnId;
      if (match && columnId) {
        yield {
          offset: rowBase + column,
          item: {
            sheetId: sheet.sheetId,
            sheetName: sheet.name,
            row,
            column,
            rowId: source?.rowId,
            columnId,
            ...match,
          },
        };
      }
    }
  }
}

export function findWorkbookCells(sheets: readonly WorkbookSheet[], search: Search) {
  const candidates = search.sheetId
    ? sheets.filter(({ sheetId }) => sheetId === search.sheetId)
    : sheets;

  if (!candidates.length) {
    throw new WorkbookError('notFound', '找不到指定的工作表。');
  }

  const items: CellMatch[] = [];
  for (const [index, sheet] of candidates.entries()) {
    for (const { offset, item } of searchSheet(sheet, search, index * sheetSpan)) {
      if (items.length === search.pageSize) {
        return { matches: items, nextOffset: offset };
      }

      items.push(item);
    }
  }

  return { matches: items, nextOffset: undefined };
}
