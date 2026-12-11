import type {
  DocumentReferenceDetails,
  DocumentSource,
  ReadDocumentSource,
} from '../data/documents/index.js';
import { buildSavedHtmlPreview, type HtmlPageService } from '../data/html-pages/index.js';
import type { BoardHistoryService } from '../data/whiteboard/index.js';
import {
  readWorkbookAddress,
  workbookColumnName,
  type WorkbookCell,
  type WorkbookService,
} from '../data/workbooks/index.js';

interface SourceReaders {
  readonly workbooks?: Pick<WorkbookService, 'get' | 'readRange'> | undefined;
  readonly htmlPages?: Pick<HtmlPageService, 'get'> | undefined;
  readonly historyService?:
    | Pick<BoardHistoryService, 'getVersionScene' | 'exportVersion'>
    | undefined;
}

type WorkbookReference = Extract<DocumentSource, { kind: 'workbook' }>;
type HtmlReference = Extract<DocumentSource, { kind: 'html' }>;
type BoardReference = Extract<DocumentSource, { kind: 'whiteboard' }>;
type WorkbookAddress = NonNullable<ReturnType<typeof readWorkbookAddress>>;

const maximumRows = 24;
const maximumColumns = 12;

function selectedAddress(address: string) {
  const bounds = readWorkbookAddress(address);
  if (!bounds) {
    throw new Error('工作簿引用的单元格范围无效。');
  }

  return {
    ...bounds,
    endRow: Math.min(bounds.endRow, bounds.startRow + maximumRows - 1),
    endColumn: Math.min(bounds.endColumn, bounds.startColumn + maximumColumns - 1),
    partial:
      bounds.endRow - bounds.startRow >= maximumRows ||
      bounds.endColumn - bounds.startColumn >= maximumColumns,
  };
}

function cellText(cell: WorkbookCell | undefined) {
  const value = cell && typeof cell === 'object' ? cell.value : cell;
  return value === undefined || value === null ? '' : String(value);
}

async function readSavedWorkbookRows(
  service: NonNullable<SourceReaders['workbooks']>,
  source: WorkbookReference,
  bounds: WorkbookAddress,
  limits: { readonly rows: number; readonly columns: number },
  signal: AbortSignal,
) {
  const rowOffset = Math.max(bounds.startRow, 1) - 1;
  const rowLimit = Math.min(bounds.endRow, limits.rows) - rowOffset;
  const columnLimit = Math.min(bounds.endColumn + 1, limits.columns) - bounds.startColumn;
  if (rowLimit <= 0 || columnLimit <= 0) {
    return [];
  }

  const range = await service.readRange(
    {
      workbookId: source.workbookId,
      sheetId: source.sheetId,
      revision: BigInt(source.revision),
      rowOffset,
      rowLimit,
      columnOffset: bounds.startColumn,
      columnLimit,
    },
    signal,
  );
  const exactIdentity =
    range.sheetId === source.sheetId && range.revision === BigInt(source.revision);
  const exactStart = range.rowOffset === rowOffset && range.columnOffset === bounds.startColumn;
  if (!exactIdentity || !exactStart || range.rows.length !== rowLimit) {
    throw new Error('工作簿返回的范围或保存版次与引用不一致。');
  }

  return range.rows;
}

async function readWorkbook(
  service: SourceReaders['workbooks'],
  source: WorkbookReference,
  signal: AbortSignal,
): Promise<DocumentReferenceDetails> {
  if (!service) {
    throw new Error('当前无法读取工作簿。');
  }

  const { workbookId, sheetId, address } = source;
  const revision = BigInt(source.revision);
  const workbook = await service.get({ workbookId, revision }, signal);
  if (workbook.workbookId !== workbookId || workbook.revision !== revision) {
    throw new Error('工作簿返回的作品或保存版次与引用不一致。');
  }

  const sheet = workbook.sheets.find((item) => item.sheetId === sheetId);
  if (!sheet) {
    throw new Error('该工作簿保存版没有被引用的工作表。');
  }

  const bounds = selectedAddress(address);
  const savedRows = await readSavedWorkbookRows(
    service,
    source,
    bounds,
    {
      rows: sheet.rowCount,
      columns: sheet.columns.length,
    },
    signal,
  );
  const columnCount = bounds.endColumn - bounds.startColumn + 1;
  const rowCount = bounds.endRow - bounds.startRow + 1;
  const startDataRow = Math.max(bounds.startRow, 1);
  const columns = Array.from({ length: columnCount }, (_, offset) =>
    workbookColumnName(bounds.startColumn + offset),
  );
  const rows = Array.from({ length: rowCount }, (_, offset) => {
    const sourceRow = bounds.startRow + offset;
    const values = savedRows[sourceRow - startDataRow]?.values;
    const cells = columns.map((_, index) =>
      sourceRow === 0
        ? (sheet.columns[bounds.startColumn + index]?.name ?? '')
        : cellText(values?.[index]),
    );

    return { index: sourceRow + 1, cells };
  });

  return {
    kind: 'workbook',
    title: workbook.title,
    revision: source.revision,
    sheetName: sheet.name,
    address,
    columns,
    rows,
    partial: bounds.partial,
  };
}

async function readHtml(
  service: SourceReaders['htmlPages'],
  { pageId, revision, selector, reproduction }: HtmlReference,
  signal: AbortSignal,
): Promise<DocumentReferenceDetails> {
  if (!service) {
    throw new Error('当前无法读取 HTML 页面。');
  }

  const page = await service.get({ pageId, revision: BigInt(revision) }, signal);
  if (page.entry.pageId !== pageId || page.revision !== BigInt(revision)) {
    throw new Error('HTML 页面返回的作品或保存版次与引用不一致。');
  }

  return {
    kind: 'html',
    title: page.entry.title,
    revision,
    selector,
    reproduction,
    preview: buildSavedHtmlPreview(page.source),
  };
}

function pngDataUrl(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }

  return 'data:image/png;base64,' + btoa(binary);
}

async function readBoard(
  service: SourceReaders['historyService'],
  { boardId, regionId, revision }: BoardReference,
  signal: AbortSignal,
): Promise<DocumentReferenceDetails> {
  if (!service) {
    throw new Error('当前无法读取白板历史版本。');
  }

  const version = BigInt(revision);
  const scene = await service.getVersionScene(boardId, version, signal);
  if (!scene || scene.boardId !== boardId || scene.revision !== version) {
    throw new Error('无法读取引用的白板保存版。');
  }

  const region = scene.objects.find(({ id }) => id === regionId);
  if (!region) {
    throw new Error('该白板保存版不存在被引用的区域。');
  }

  const result = await service.exportVersion(
    {
      boardId,
      revision: version,
      scope: { kind: 'selection', objectIds: [regionId] },
      format: 'png',
    },
    signal,
  );

  if (
    result.kind !== 'file' ||
    result.file.revision !== version ||
    result.file.mimeType !== 'image/png'
  ) {
    throw new Error('无法从该白板保存版生成引用区域的图像。');
  }

  return {
    kind: 'whiteboard',
    title: scene.title,
    revision,
    regionLabel: region.label || region.id,
    image: pngDataUrl(result.file.content),
  };
}

export function createDocumentSourceReader(readers: SourceReaders): ReadDocumentSource {
  return (source, signal) => {
    switch (source.kind) {
      case 'workbook':
        return readWorkbook(readers.workbooks, source, signal);
      case 'html':
        return readHtml(readers.htmlPages, source, signal);
      case 'whiteboard':
        return readBoard(readers.historyService, source, signal);
    }
  };
}
