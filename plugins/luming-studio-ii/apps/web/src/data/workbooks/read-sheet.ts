import type {
  Workbook,
  WorkbookRow,
  WorkbookService,
  WorkbookSheet,
  WorkbookSheetSnapshot,
} from './contracts.js';

const rowLimit = 200;
const concurrentPages = 4;

interface ReadSheet {
  readonly workbook: Workbook;
  readonly sheet: WorkbookSheet;
  readonly service: WorkbookService;
  readonly signal: AbortSignal;
}

async function readRows(
  { workbook, sheet, service, signal }: ReadSheet,
  rows: WorkbookRow[],
  startRow: number,
  endRow: number,
) {
  const { columns } = sheet;
  let rowOffset = startRow;
  while (rowOffset < endRow) {
    signal.throwIfAborted();
    const range = await service.readRange(
      {
        workbookId: workbook.workbookId,
        revision: workbook.revision,
        sheetId: sheet.sheetId,
        rowOffset,
        rowLimit: endRow - rowOffset,
        columnOffset: 0,
        columnLimit: columns.length,
      },
      signal,
    );
    signal.throwIfAborted();
    const columnsMatch =
      range.columns.length === columns.length &&
      range.columns.every((column, index) => column.columnId === columns[index]?.columnId);

    if (range.rowOffset !== rowOffset || range.columnOffset !== 0 || !columnsMatch) {
      throw new Error('工作表范围与请求不一致。');
    }

    const next = rowOffset + range.rows.length;
    if (!range.rows.length || next > endRow || range.totalRows !== sheet.rowCount) {
      throw new Error('未能读取完整工作表。');
    }

    for (const [index, row] of range.rows.entries()) {
      if (row.values.length !== columns.length) {
        throw new Error('工作表范围中的单元格与对应行不一致。');
      }

      rows[rowOffset + index] = row;
    }
    rowOffset = next;
  }
}

async function readSheetRows(input: ReadSheet): Promise<readonly WorkbookRow[]> {
  const rows: WorkbookRow[] = [];
  const { rowCount } = input.sheet;
  const failure = new AbortController();
  const request = { ...input, signal: AbortSignal.any([input.signal, failure.signal]) };
  let nextRow = 0;

  async function readPages() {
    while (nextRow < rowCount) {
      const start = nextRow;
      const end = Math.min(start + rowLimit, rowCount);
      nextRow = end;
      await readRows(request, rows, start, end);
    }
  }

  try {
    const count = Math.min(concurrentPages, Math.ceil(rowCount / rowLimit));
    await Promise.all(Array.from({ length: count }, readPages));
  } catch (error) {
    failure.abort();
    throw error;
  }

  return rows;
}

export async function readWorkbookSheets(
  service: WorkbookService,
  workbook: Workbook,
  signal: AbortSignal,
) {
  const source: WorkbookSheetSnapshot[] = [];
  for (const sheet of workbook.sheets) {
    const rows = await readSheetRows({ workbook, sheet, service, signal });
    signal.throwIfAborted();
    const { rowCount: _rowCount, ...metadata } = sheet;
    source.push({ ...metadata, rows });
  }

  return source;
}
