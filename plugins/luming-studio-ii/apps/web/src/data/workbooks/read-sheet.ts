import type {
  Workbook,
  WorkbookCell,
  WorkbookRange,
  WorkbookRow,
  WorkbookService,
  WorkbookSheet,
} from './contracts.js';

const rowLimit = 200;
const columnLimit = 50;

interface ReadSheet {
  readonly workbook: Workbook;
  readonly sheet: WorkbookSheet;
  readonly service: WorkbookService;
  readonly signal: AbortSignal;
}

interface RowChunk {
  readonly rowId: string;
  readonly values: WorkbookCell[];
}

function mergeRange(rows: RowChunk[], range: WorkbookRange, columnCount: number) {
  for (const [index, row] of range.rows.entries()) {
    const position = range.rowOffset + index;
    const current = rows[position];
    if (row.values.length !== columnCount || (current && current.rowId !== row.rowId)) {
      throw new Error('工作表范围中的单元格与对应行不一致。');
    }

    if (current) {
      current.values.push(...row.values);
    } else {
      rows[position] = { rowId: row.rowId, values: [...row.values] };
    }
  }
}

async function readColumns(
  { workbook, sheet, service, signal }: ReadSheet,
  rows: RowChunk[],
  columnOffset: number,
) {
  const columns = sheet.columns.slice(columnOffset, columnOffset + columnLimit);
  let rowOffset = 0;
  while (rowOffset < sheet.rowCount) {
    const range = await service.readRange(
      {
        workbookId: workbook.workbookId,
        revision: workbook.revision,
        sheetId: sheet.sheetId,
        rowOffset,
        rowLimit,
        columnOffset,
        columnLimit: columns.length,
      },
      signal,
    );
    signal.throwIfAborted();
    const columnsMatch =
      range.columns.length === columns.length &&
      range.columns.every((column, index) => column.columnId === columns[index]?.columnId);

    if (range.rowOffset !== rowOffset || range.columnOffset !== columnOffset || !columnsMatch) {
      throw new Error('工作表范围与请求不一致。');
    }

    const next = rowOffset + range.rows.length;
    if (!range.rows.length || next > sheet.rowCount || range.totalRows !== sheet.rowCount) {
      throw new Error('未能读取完整工作表。');
    }

    mergeRange(rows, range, columns.length);
    rowOffset = next;
  }
}

export async function readSheetRows(input: ReadSheet): Promise<readonly WorkbookRow[]> {
  const rows: RowChunk[] = [];
  for (let offset = 0; offset < input.sheet.columns.length; offset += columnLimit) {
    await readColumns(input, rows, offset);
  }
  return rows;
}
