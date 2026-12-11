import {
  addressBounds,
  cellAddress,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
import type {
  WorkbookReferenceExcerpt,
  WorkbookSource,
} from '../modules/documents/application/index.js';
import {
  isWorkbookError,
  type WorkbookApplication,
  type WorkbookCell,
} from '../modules/workbooks/application/index.js';

type Workbook = ReturnType<WorkbookApplication['get']>;
type Sheet = Workbook['sheets'][number];

const maxExcerptRows = 100;
const maxExcerptBytes = 128 * 1024;

function cellText(cell: WorkbookCell | undefined): string {
  const value = cell !== null && typeof cell === 'object' ? cell.value : cell;

  return value === null || value === undefined ? '' : String(value);
}

function readWorkbookSource(
  workbook: WorkbookApplication,
  actorId: string,
  source: WorkbookSource,
) {
  try {
    return workbook.get({ id: actorId }, source.workbookId, BigInt(source.revision));
  } catch (error) {
    if (isWorkbookError(error) && (error.reason === 'notFound' || error.reason === 'forbidden')) {
      return;
    }

    throw error;
  }
}

function excerptRows(
  rows: Sheet['rows'],
  startColumn: number,
  endColumn: number,
  startRow: number,
  endRow: number,
) {
  const limit = Math.min(endRow, startRow + maxExcerptRows);
  const encoder = new TextEncoder();
  let bytes = 0;
  const result: string[][] = [];
  for (let row = startRow; row < limit; row += 1) {
    const cells = rows[row]?.values;
    const values = Array.from({ length: endColumn - startColumn }, (_, offset) =>
      cellText(cells?.[startColumn + offset]),
    );
    bytes += encoder.encode(JSON.stringify(values)).length;
    if (bytes > maxExcerptBytes) {
      break;
    }

    result.push(values);
  }

  return { rows: result, truncated: result.length < endRow - startRow };
}

export function readDocumentWorkbookReference(
  workbook: WorkbookApplication,
  actorId: string,
  source: WorkbookSource,
): WorkbookReferenceExcerpt | undefined {
  const bounds = addressBounds(source.address);
  if (!bounds) {
    return;
  }

  const saved = readWorkbookSource(workbook, actorId, source);
  const sheet = saved?.sheets.find(({ sheetId }) => sheetId === source.sheetId);
  if (!sheet) {
    return;
  }

  const { startRow, endRow, startColumn, endColumn } = bounds;
  const columnEnd = endColumn + 1;
  const headers = Array.from({ length: columnEnd - startColumn }, (_, offset) => {
    const index = startColumn + offset;
    return (
      (startRow === 0 ? sheet.columns[index]?.name : undefined) ??
      cellAddress(0, index).slice(0, -1)
    );
  });

  return {
    headers,
    ...excerptRows(sheet.rows, startColumn, columnEnd, Math.max(0, startRow - 1), endRow),
  };
}
