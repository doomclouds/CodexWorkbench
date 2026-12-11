import {
  rangeAddress,
  type AddressBounds,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
import {
  WorkbookService,
  type Workbook,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { modelVersion } from './artifact-tool-input.js';
import { BridgeError, invalidArgument } from './errors.js';
import { callModelRpc, type ModelToolOptions } from './model-tool.js';
import { bounds } from './workbook-tool-address.js';

export interface WorkbookContextInput {
  readonly workbookId: string;
  readonly sheetId?: string | undefined;
  readonly address?: string | undefined;
  readonly revision?: string | number | undefined;
}

type WorkbookSheet = Workbook['sheets'][number];

interface SheetContext {
  readonly sheetId: string;
  readonly name: string;
  readonly rows: number;
  readonly columns: number;
  readonly address?: string;
  readonly csv?: string;
  readonly empty?: true;
  readonly truncated?: true;
}

interface WorkbookContext {
  readonly kind: 'workbook';
  readonly workbookId: string;
  readonly title: string;
  readonly revision: string;
  readonly sheetCount: number;
  readonly sheets: SheetContext[];
  readonly truncated?: true;
  readonly read?: string;
}

const contextBytes = 8 * 1024;
const overviewBytes = 4 * 1024;
const maxWorkbookMetadata = 12 * 1024 * 1024;
const maxPreviewSheets = 4;
const maxPreviewRows = 16;
const maxPreviewColumns = 16;
const moreContext =
  '用 workbook_read 的 info 查看全部工作表。按返回的 workbookId、sheetId、revision 和所需 A1 地址精读，超限时缩小范围并分页。';
const encoder = new TextEncoder();

function responseBytes(data: WorkbookContext) {
  return encoder.encode(JSON.stringify({ content: [], structuredContent: { ok: true, data } }))
    .byteLength;
}

function csvField(value: string | number | boolean | null | undefined) {
  if (value == null) {
    return '';
  }

  const text = String(value);
  return /[,"\r\n]/u.test(text) || text === '' ? '"' + text.replaceAll('"', '""') + '"' : text;
}

function sheetSummary(sheet: WorkbookSheet): SheetContext {
  return {
    sheetId: sheet.sheetId,
    name: sheet.name,
    rows: sheet.rowCount,
    columns: sheet.columns.length,
  };
}

function sheetExtent(sheet: WorkbookSheet, requested: AddressBounds | undefined): AddressBounds {
  return {
    startRow: requested?.startRow ?? 0,
    startColumn: requested?.startColumn ?? 0,
    endRow: Math.min(requested?.endRow ?? sheet.rowCount, sheet.rowCount),
    endColumn: Math.min(requested?.endColumn ?? sheet.columns.length - 1, sheet.columns.length - 1),
  };
}

function capPreview(rect: AddressBounds): AddressBounds {
  return {
    ...rect,
    endRow: Math.min(rect.endRow, rect.startRow + maxPreviewRows - 1),
    endColumn: Math.min(rect.endColumn, rect.startColumn + maxPreviewColumns - 1),
  };
}

async function sheetRecords(
  workbook: Workbook,
  sheet: WorkbookSheet,
  rect: AddressBounds,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const columns = sheet.columns.slice(rect.startColumn, rect.endColumn + 1);
  const records = rect.startRow === 0 ? [columns.map(({ name }) => csvField(name)).join(',')] : [];
  const firstDataRow = Math.max(1, rect.startRow);
  if (rect.endRow >= firstDataRow) {
    const data = await callModelRpc(
      options,
      WorkbookService.method.readWorkbookRange,
      {
        workbookId: workbook.workbookId,
        sheetId: sheet.sheetId,
        revision: workbook.revision,
        rowOffset: firstDataRow - 1,
        rowLimit: rect.endRow - firstDataRow + 1,
        columnOffset: rect.startColumn,
        columnLimit: columns.length,
      },
      signal,
    );

    const matchedSheet = data.revision === workbook.revision && data.sheetId === sheet.sheetId;
    const matchedRange =
      data.rowOffset === firstDataRow - 1 && data.columnOffset === rect.startColumn;

    if (!matchedSheet || !matchedRange) {
      throw new BridgeError('CONFLICT', '工作表和保存版次不匹配，请重新读取上下文。');
    }

    for (const row of data.rows) {
      records.push(row.values.map(({ value }) => csvField(value.value)).join(','));
    }
  }

  return records;
}

function appendPreview(
  context: WorkbookContext,
  index: number,
  rect: AddressBounds,
  extent: AddressBounds,
  records: readonly string[],
) {
  const summary = context.sheets[index]!;
  let accepted: SheetContext = { ...summary, truncated: true };
  let csv = '';
  for (const [offset, row] of records.entries()) {
    const endRow = rect.startRow + offset;
    const joined = offset === 0 ? row : csv + '\r\n' + row;
    const incomplete = endRow < extent.endRow || rect.endColumn < extent.endColumn;
    const candidate: SheetContext = {
      ...summary,
      address: rangeAddress({ ...rect, endRow }),
      csv: joined,
      ...(incomplete && { truncated: true }),
    };
    context.sheets[index] = candidate;
    if (responseBytes(context) > contextBytes) {
      break;
    }

    csv = joined;
    accepted = candidate;
  }

  context.sheets[index] = accepted;
}

async function previewSheet(
  context: WorkbookContext,
  index: number,
  workbook: Workbook,
  sheet: WorkbookSheet,
  requested: AddressBounds | undefined,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const extent = sheetExtent(sheet, requested);
  if (extent.endRow < extent.startRow || extent.endColumn < extent.startColumn) {
    context.sheets[index] = { ...context.sheets[index]!, empty: true };
    return;
  }

  const rect = capPreview(extent);
  try {
    const rows = await sheetRecords(workbook, sheet, rect, options, signal);
    appendPreview(context, index, rect, extent, rows);
  } catch (error) {
    if (!(error instanceof BridgeError) || error.code !== 'TOO_LARGE') {
      throw error;
    }

    context.sheets[index] = { ...context.sheets[index]!, truncated: true };
  }
}

function addSummaries(context: WorkbookContext, sheets: readonly WorkbookSheet[]) {
  for (const [index, sheet] of sheets.entries()) {
    const summary = sheetSummary(sheet);
    context.sheets.push(index < maxPreviewSheets ? summary : { ...summary, truncated: true });
    if (responseBytes(context) > overviewBytes) {
      context.sheets.pop();
      break;
    }
  }
}

export async function readWorkbookContext(
  input: WorkbookContextInput,
  options: ModelToolOptions,
  signal: AbortSignal,
): Promise<WorkbookContext> {
  const { workbookId, revision, sheetId, address } = input;
  if (address !== undefined && sheetId === undefined) {
    throw invalidArgument('使用 A1 地址时请同时指定 sheetId。');
  }

  const requested = address === undefined ? undefined : bounds(address);
  const { workbook } = await callModelRpc(
    options,
    WorkbookService.method.getWorkbook,
    { workbookId, revision: modelVersion(revision) },
    signal,
    maxWorkbookMetadata,
  );

  if (!workbook) {
    throw new BridgeError('NOT_FOUND', '找不到指定的工作簿。');
  }

  const sheets =
    sheetId === undefined
      ? workbook.sheets
      : workbook.sheets.filter((sheet) => sheet.sheetId === sheetId);

  if (sheetId !== undefined && sheets.length === 0) {
    throw new BridgeError('NOT_FOUND', '找不到指定的工作表。');
  }

  const context: WorkbookContext = {
    kind: 'workbook',
    workbookId: workbook.workbookId,
    title: workbook.title,
    revision: workbook.revision.toString(),
    sheetCount: workbook.sheets.length,
    sheets: [],
    truncated: true,
    read: moreContext,
  };
  addSummaries(context, sheets);
  for (const [index, sheet] of sheets
    .slice(0, Math.min(context.sheets.length, maxPreviewSheets))
    .entries()) {
    await previewSheet(context, index, workbook, sheet, requested, options, signal);
  }

  if (context.sheets.length < sheets.length || context.sheets.some((sheet) => sheet.truncated)) {
    return context;
  }

  const { truncated: _truncated, read: _read, ...complete } = context;
  return complete;
}
