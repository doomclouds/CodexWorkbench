import {
  cellAddress,
  rangeAddress,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/address';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  WorkbookExportFormat,
  WorkbookFindMatch,
  WorkbookService,
  type UpdateWorkbookRequestSchema,
  type Workbook,
  type WorkbookValue,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { panelMaximumResponseBytes } from '@codexworkbench/luming-studio-ii-contracts/mcp/panel';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import {
  action,
  actionNames,
  artifactIdentifier,
  artifactVersion,
  modelVersion,
} from './artifact-tool-input.js';
import { folderIdSchema } from './catalog/folder-list.js';
import { BridgeError, invalidArgument } from './errors.js';
import { type ModelRequest, dataTool, operationTool, type ModelToolOptions } from './model-tool.js';
import { toolInput } from './tool-input.js';
import { bounds, workbookAddress } from './workbook-tool-address.js';
import { batchMessage, workbookBatchEdits } from './workbook-tool-batch.js';
import { sheetPresentation } from './workbook-tool-presentation.js';
import {
  inputRow,
  rowValues,
  valueSchema,
  valueToMessage,
  workbookInputRows as rows,
} from './workbook-tool-values.js';

const workbookIdentity = { workbookId: artifactIdentifier };
const revision = artifactVersion.optional();
const rangeFields = {
  sheetId: artifactIdentifier,
  rowOffset: z.number().int().min(0).max(10_000).optional(),
  rowLimit: z.number().int().min(1).max(100).optional(),
  columnOffset: z.number().int().min(0).max(128).optional(),
  columnLimit: z.number().int().min(1).max(32).optional(),
};
const addressRead = {
  address: workbookAddress.optional(),
  includePresentation: z.boolean().optional(),
};
const findFields = {
  query: z.string().trim().min(1).max(256),
  matchIn: z.enum(['value', 'formula', 'both']).optional(),
  matchCase: z.boolean().optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  cursor: z.string().max(120).optional(),
};
const readTarget = { ...workbookIdentity, revision };
const sheetId = rangeFields.sheetId.optional();
const readOperations = z.discriminatedUnion('action', [
  action('info', readTarget),
  action('range', { ...readTarget, ...rangeFields, ...addressRead }),
  action('find', { ...readTarget, sheetId, address: addressRead.address, ...findFields }),
  action('note', { ...workbookIdentity, noteId: artifactIdentifier }),
]);
const readSchema = z.strictObject({
  action: actionNames(readOperations),
  ...workbookIdentity,
  noteId: artifactIdentifier.optional(),
  revision,
  ...rangeFields,
  ...addressRead,
  ...z.object(findFields).partial().shape,
  sheetId,
});

const title = z.string().trim().min(1).max(200);
const sheetName = z.string().trim().min(1).max(31);
const columnNames = z.array(title).max(128);
const sheet = z.strictObject({ name: sheetName, columnNames, rows: rows.optional() });
const sheets = z.array(sheet).max(64).optional();
const cells = z
  .array(
    z.strictObject({ rowId: artifactIdentifier, columnId: artifactIdentifier, value: valueSchema }),
  )
  .min(1)
  .max(1000);
const createFields = {
  title,
  projectId: artifactIdentifier.optional(),
  folderId: folderIdSchema.optional(),
  tagIds: z.array(artifactIdentifier).optional(),
  sheets,
};
const command = { commandId: artifactIdentifier };
const update = { ...command, ...workbookIdentity, expectedRevision: artifactVersion };
const updateSheet = { ...update, sheetId: artifactIdentifier };
const structureOperations = [
  action('create', { ...command, ...createFields }),
  action('add_sheet', { ...update, sheet }),
  action('append_rows', { ...updateSheet, rows: rows.min(1) }),
  action('append_columns', { ...updateSheet, columnNames: columnNames.min(1) }),
  action('rename_column', { ...updateSheet, columnId: artifactIdentifier, name: title }),
  action('rename_sheet', { ...updateSheet, name: sheetName }),
] as const;
const structureSchema = z.strictObject({
  action: actionNames({ options: structureOperations }),
  ...command,
  ...createFields,
  title: title.optional(),
  workbookId: artifactIdentifier.optional(),
  expectedRevision: artifactVersion.optional(),
  sheetId: artifactIdentifier.optional(),
  columnId: artifactIdentifier.optional(),
  name: title.optional(),
  sheet: sheet.optional(),
  rows: rows.optional(),
  columnNames: columnNames.optional(),
});
const batchSchema = z.strictObject({ ...update, edits: workbookBatchEdits });
const writeSchema = z.strictObject({
  ...updateSheet,
  address: workbookAddress.optional(),
  values: z.array(rowValues.min(1)).min(1).max(10_000).optional(),
  cells: cells.optional(),
});

const manageOperations = z.discriminatedUnion('action', [
  ...structureOperations,
  action('set_cells', { ...updateSheet, cells }),
  action('apply_batch', batchSchema.shape),
]);
const manageSchema = structureSchema.extend({
  action: actionNames(manageOperations),
  cells: cells.optional(),
  edits: workbookBatchEdits.optional(),
});

type ReadInput = z.infer<typeof readOperations>;
type WriteInput = z.infer<typeof manageOperations>;
type UpdateInput = Exclude<WriteInput, { action: 'create' }>;

function describeRow(
  { rowId, values }: { rowId: string; values: readonly WorkbookValue[] },
  columns: readonly { columnId: string }[],
) {
  const formulas = values.flatMap(({ formula }, index) => {
    const columnId = columns[index]?.columnId;
    return formula && columnId ? [{ columnId, formula }] : [];
  });

  return {
    rowId,
    values: values.map(({ value }) => value.value ?? null),
    ...(formulas.length > 0 && { formulas }),
  };
}

function inputSheet({ name, columnNames, rows }: z.infer<typeof sheet>) {
  return { name, columnNames, rows: rows?.map(inputRow) };
}

function publicColumns(columns: Workbook['sheets'][number]['columns']) {
  return columns.map(({ columnId, name }) => ({ columnId, name }));
}

function requireWorkbook(workbook: Workbook | undefined) {
  if (!workbook) {
    throw new BridgeError('UNAVAILABLE', '本机目录未返回工作簿摘要。');
  }

  return workbook;
}

function describeWorkbook(workbook: Workbook | undefined) {
  const { workbookId, title, revision, sheets, folderId, projectId, tagIds, entryVersion } =
    requireWorkbook(workbook);

  return {
    workbookId,
    title,
    revision: revision.toString(),
    sheets: sheets.map(({ sheetId, name, columns, rowCount }) => ({
      sheetId,
      name,
      columns: publicColumns(columns),
      rowCount,
    })),
    folderId,
    projectId,
    tagIds,
    entryVersion: entryVersion.toString(),
  };
}

const rangeResponseBytes = 128 * 1024;
const workbookPresentationBytes = 12 * 1024 * 1024;
const findResponseBytes = 512 * 1024;
const findScopes = {
  value: WorkbookFindMatch.VALUE,
  formula: WorkbookFindMatch.FORMULA,
  both: WorkbookFindMatch.BOTH,
};

type RangeInput = Extract<ReadInput, { action: 'range' }>;
type FindInput = Extract<ReadInput, { action: 'find' }>;

async function findWorkbook(input: FindInput, client: ModelRequest) {
  const { address, revision, matchIn, ...query } = input;
  const result = await client.rpc(
    WorkbookService.method.findWorkbookCells,
    {
      ...query,
      revision: modelVersion(revision),
      range: address === undefined ? undefined : bounds(address),
      matchIn: findScopes[matchIn ?? 'value'],
    },
    findResponseBytes,
  );

  return {
    revision: result.revision.toString(),
    matches: result.matches.map(({ cell, row, column, ...metadata }) => ({
      ...metadata,
      address: cellAddress(row, column),
      rowNumber: row + 1,
      columnNumber: column + 1,
      value: cell?.value.value ?? null,
      formula: cell?.formula,
    })),
    nextCursor: result.nextCursor,
  };
}

async function readAddress(input: RangeInput, address: string, client: ModelRequest) {
  checkAddressInput(input);
  const rect = bounds(address);
  const { workbookId, sheetId, revision, includePresentation } = input;
  const { getWorkbook, readWorkbookRange } = WorkbookService.method;
  const { workbook } = await client.rpc(
    getWorkbook,
    { workbookId, revision: modelVersion(revision), includePresentation },
    workbookPresentationBytes,
  );
  const sheet = workbook?.sheets.find((item) => item.sheetId === sheetId);
  if (!workbook || !sheet) {
    throw new BridgeError('NOT_FOUND', '找不到指定的工作表。');
  }

  const columns = sheet.columns.slice(rect.startColumn, rect.endColumn + 1);
  const rowOffset = Math.max(0, rect.startRow - 1);
  const rowEnd = Math.min(rect.endRow, sheet.rowCount);
  const rowLimit = rowEnd - rowOffset;
  const data =
    rowLimit > 0 && columns.length > 0
      ? await client.rpc(
          readWorkbookRange,
          {
            workbookId,
            sheetId,
            revision: workbook.revision,
            rowOffset,
            rowLimit,
            columnOffset: rect.startColumn,
            columnLimit: columns.length,
          },
          rangeResponseBytes,
        )
      : undefined;
  const next = data?.nextRowOffset;

  return {
    revision: workbook.revision.toString(),
    sheetId,
    address: rangeAddress(rect),
    totalRows: sheet.rowCount,
    columns: publicColumns(columns),
    ...(rect.startRow === 0 && {
      header: { rowNumber: 1, values: columns.map((column) => column.name) },
    }),
    rows:
      data?.rows.map((row, index) => ({
        rowNumber: rowOffset + index + 2,
        ...describeRow(row, columns),
      })) ?? [],
    ...(next !== undefined &&
      next < rowEnd && {
        nextAddress: rangeAddress({ ...rect, startRow: next + 1 }),
      }),
    ...(includePresentation && { presentation: sheetPresentation(sheet, rect) }),
  };
}

function checkAddressInput(input: RangeInput) {
  const legacy = [input.rowOffset, input.rowLimit, input.columnOffset, input.columnLimit];
  if (legacy.some((value) => value !== undefined)) {
    throw invalidArgument('A1 地址和行列偏移请任选一种方式。');
  }

  const { startRow, endRow, startColumn, endColumn } = bounds(input.address ?? '');
  if (endRow - startRow >= 100 || endColumn - startColumn >= 32) {
    throw invalidArgument('单次 A1 读取最多 100 行、32 列，请缩小范围。');
  }
}

async function readWorkbookNote(
  { workbookId, noteId }: Extract<ReadInput, { action: 'note' }>,
  client: ModelRequest,
) {
  const { note } = await client.rpc(WorkbookService.method.getWorkbookNote, { workbookId, noteId });

  if (!note) {
    throw new BridgeError('UNAVAILABLE', '本机目录未返回工作簿备注。');
  }

  return {
    note: {
      noteId: note.noteId,
      workbookId: note.workbookId,
      sheetId: note.sheetId,
      revision: note.revision.toString(),
      ranges: note.ranges.map(rangeAddress),
      text: note.text,
    },
  };
}

async function readWorkbook(input: ReadInput, client: ModelRequest) {
  if (input.action === 'note') {
    return readWorkbookNote(input, client);
  }

  const { getWorkbook, readWorkbookRange } = WorkbookService.method;
  const { workbookId, revision } = input;
  if (input.action === 'info') {
    const { workbook } = await client.rpc(getWorkbook, {
      workbookId,
      revision: modelVersion(revision),
    });

    return { workbook: describeWorkbook(workbook) };
  }
  if (input.action === 'find') {
    return findWorkbook(input, client);
  }
  if (input.address !== undefined) {
    return readAddress(input, input.address, client);
  }
  if (input.includePresentation) {
    throw invalidArgument('读取样式、验证和图表时必须提供 A1 地址。');
  }

  const data = await client.rpc(
    readWorkbookRange,
    {
      workbookId,
      revision: modelVersion(revision),
      sheetId: input.sheetId,
      rowOffset: input.rowOffset ?? 0,
      rowLimit: input.rowLimit ?? 20,
      columnOffset: input.columnOffset ?? 0,
      columnLimit: input.columnLimit ?? 16,
    },
    rangeResponseBytes,
  );
  const { sheetId, rowOffset, columnOffset, totalRows, columns, rows, nextRowOffset } = data;
  return {
    revision: data.revision.toString(),
    sheetId,
    rowOffset,
    columnOffset,
    totalRows,
    columns: publicColumns(columns),
    rows: rows.map((row) => describeRow(row, columns)),
    nextRowOffset,
  };
}

function updateOperation(
  input: UpdateInput,
): MessageInitShape<typeof UpdateWorkbookRequestSchema>['operation'] {
  switch (input.action) {
    case 'apply_batch':
      return { case: 'applyBatch', value: batchMessage(input.edits) };
    case 'add_sheet':
      return { case: 'addSheet', value: inputSheet(input.sheet) };
    case 'set_cells':
      return {
        case: 'setCells',
        value: {
          sheetId: input.sheetId,
          cells: input.cells.map(({ rowId, columnId, value }) => ({
            rowId,
            columnId,
            value: valueToMessage(value),
          })),
        },
      };
    case 'append_rows':
      return {
        case: 'appendRows',
        value: { sheetId: input.sheetId, rows: input.rows.map(inputRow) },
      };
    case 'append_columns':
      return {
        case: 'appendColumns',
        value: { sheetId: input.sheetId, columnNames: input.columnNames },
      };
    case 'rename_column':
      return {
        case: 'renameColumn',
        value: { sheetId: input.sheetId, columnId: input.columnId, name: input.name },
      };
    case 'rename_sheet':
      return { case: 'renameSheet', value: { sheetId: input.sheetId, name: input.name } };
  }
}

async function manageWorkbook(input: WriteInput, client: ModelRequest) {
  if (input.action === 'create') {
    const { commandId, title, projectId, folderId, tagIds, sheets } = input;
    const { workbook } = await client.rpc(WorkbookService.method.createWorkbook, {
      commandId,
      title,
      projectId,
      folderId,
      tagIds,
      sheets: sheets?.map(inputSheet),
    });

    return { workbook: describeWorkbook(workbook) };
  }

  return { workbook: describeWorkbook(await updateWorkbook(input, client)) };
}

async function updateWorkbook(input: UpdateInput, client: ModelRequest) {
  const { commandId, workbookId, expectedRevision } = input;
  const { workbook } = await client.rpc(WorkbookService.method.updateWorkbook, {
    commandId,
    workbookId,
    expectedRevision: modelVersion(expectedRevision),
    operation: updateOperation(input),
  });

  return requireWorkbook(workbook);
}

async function applyBatch(input: z.infer<typeof batchSchema>, client: ModelRequest) {
  const { workbookId, revision } = await updateWorkbook(
    { ...input, action: 'apply_batch' },
    client,
  );

  return { workbookId, revision: revision.toString() };
}

async function writeCells(input: z.infer<typeof writeSchema>, client: ModelRequest) {
  const { sheetId, address, values, cells, ...target } = input;
  if (cells && address === undefined && values === undefined) {
    const { workbookId, revision } = await updateWorkbook(
      { ...target, action: 'set_cells', sheetId, cells },
      client,
    );

    return { workbookId, revision: revision.toString(), sheetId };
  }
  if (cells || !address || !values?.[0]) {
    throw invalidArgument('请同时提供 address 和 values，或只用 cells 按行列 ID 写入。');
  }

  const { startRow, startColumn, endRow, endColumn } = bounds(address);
  const width = values[0].length;
  if (values.some((row) => row.length !== width)) {
    throw invalidArgument('values 必须是矩形，每行的单元格数需相同。');
  }
  if (startRow === 0 && values[0].some((value) => value !== null && typeof value !== 'string')) {
    throw invalidArgument('第 1 行是表头，只能写入文本或用 null 清空。');
  }

  const lastRow = startRow + values.length - 1;
  const lastColumn = startColumn + width - 1;
  if (address.includes(':') && (lastRow !== endRow || lastColumn !== endColumn)) {
    throw invalidArgument('values 的行列数须与指定范围一致，也可只传左上角地址。');
  }

  const writtenAddress = rangeAddress({
    startRow,
    startColumn,
    endRow: lastRow,
    endColumn: lastColumn,
  });
  const rows = values.map((row) => ({ values: row }));
  const edits = [{ kind: 'write_range' as const, sheetId, address, rows }];
  const receipt = await applyBatch({ ...target, edits }, client);
  return { ...receipt, sheetId, address: writtenAddress };
}

function registerWorkbookExport(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'workbook_export',
    {
      title: '导出工作簿保存版本',
      description: '导出指定版次为 Excel（默认）或离线 HTML，返回下载路径。',
      inputSchema: toolInput(
        z.strictObject({
          ...workbookIdentity,
          revision: artifactVersion,
          format: z.enum(['xlsx', 'html']).optional(),
        }),
      ),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    dataTool(options, async ({ workbookId, revision, format = 'xlsx' }, client) => {
      if (!options.writeExportFile) {
        throw new BridgeError('UNAVAILABLE', '当前宿主无法写出下载文件，请从工作簿分享菜单下载。');
      }

      const savedRevision = modelVersion(revision);
      const file = await client.rpc(
        WorkbookService.method.exportWorkbook,
        {
          workbookId,
          revision: savedRevision,
          format: format === 'html' ? WorkbookExportFormat.HTML : WorkbookExportFormat.XLSX,
        },
        panelMaximumResponseBytes,
      );

      if (!file.content.length || !file.fileName.endsWith('.' + format)) {
        throw new BridgeError('UNAVAILABLE', '导出服务没有返回所选格式的工作簿文件。');
      }

      const downloadPath = await options.writeExportFile(
        file.fileName,
        file.content,
        client.signal,
      );

      return {
        kind: 'file',
        workbookId,
        revision: String(savedRevision),
        filename: file.fileName,
        mimeType:
          format === 'html'
            ? 'text/html'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: file.content.byteLength,
        downloadPath,
      };
    }),
  );
}

export function registerWorkbookTools(server: McpServer, options: ModelToolOptions) {
  registerWorkbookExport(server, options);
  server.registerTool(
    'workbook_read',
    {
      title: '读取表格工作簿',
      description:
        '已知 sheetId 直接 range 读值、公式与 revision，用 A1 地址（首行表头）或从 0 起的偏移。地址配 includePresentation 可查样式、验证和图表。find 按 query 查子串和行列 ID，限区域须传 sheetId，翻页沿用版次与条件。note 按 noteId 读原选区。info 查表和列 ID。',
      inputSchema: toolInput(readSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      readOperations,
      '请指定工作簿。读取范围时还须指定工作表及有效的行列范围。读取备注时请提供 noteId。',
      readWorkbook,
    ),
  );
  server.registerTool(
    'workbook_manage',
    {
      title: '创建工作簿或调整表结构',
      description:
        '用 title 创建，或按已读版次增表、追加行列、重命名。返回工作簿结构和版次。改值用 workbook_write。',
      inputSchema: toolInput(manageSchema, structureSchema),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      manageOperations,
      '请按工作簿操作提供名称、目标、稳定命令 ID 和保存版本。',
      manageWorkbook,
    ),
  );
  server.registerTool(
    'workbook_write',
    {
      title: '写入单元格',
      description:
        '按 A1 起点或等大范围传 address 和矩形 values（如 D8 与 [[2500]]），或用 cells 按行列 ID 写入。首行为文本表头。字符串原样保存，公式用 {formula:"=A2+1"}，null 清空。按返回的 revision 核对结果。',
      inputSchema: toolInput(writeSchema),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    dataTool(options, writeCells),
  );
  server.registerTool(
    'workbook_batch',
    {
      title: '批量编辑工作簿',
      description:
        '按序原子提交格式、验证、冻结、尺寸、图表和写值，返回 revision。新图指定唯一 chartId，source 首行标题、首列分类，position 为左上角地址。只改值用 workbook_write。',
      inputSchema: toolInput(batchSchema),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    dataTool(options, applyBatch),
  );
}
