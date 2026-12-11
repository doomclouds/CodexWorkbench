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
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from './artifact-tool-input.js';
import { folderIdSchema } from './catalog/folder-list.js';
import { BridgeError, invalidArgument } from './errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from './model-tool.js';
import { bounds, workbookAddress } from './workbook-tool-address.js';
import { batchMessage, workbookBatchEdits } from './workbook-tool-batch.js';
import { sheetPresentation } from './workbook-tool-presentation.js';
import {
  inputRow,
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
  includePresentation: z
    .boolean()
    .optional()
    .describe('按地址同时读取单元格样式、验证和图表清单。'),
};
const findFields = {
  query: z.string().trim().min(1).max(256).describe('按字面子串查找，例如「尾款」。'),
  matchIn: z.enum(['value', 'formula', 'both']).optional(),
  matchCase: z.boolean().optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
  cursor: z.string().max(120).optional(),
};
const readSchema = z.strictObject({
  action: z.enum(['info', 'range', 'find', 'note']),
  ...workbookIdentity,
  noteId: artifactIdentifier.optional(),
  revision,
  ...rangeFields,
  ...addressRead,
  ...z.object(findFields).partial().shape,
  sheetId: rangeFields.sheetId.optional(),
});
const readOperations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('info'), ...workbookIdentity, revision }),
  z.strictObject({ action: z.literal('note'), ...workbookIdentity, noteId: artifactIdentifier }),
  z.strictObject({
    action: z.literal('find'),
    ...workbookIdentity,
    revision,
    sheetId: artifactIdentifier.optional(),
    address: workbookAddress.optional(),
    ...findFields,
  }),
  z.strictObject({
    action: z.literal('range'),
    ...workbookIdentity,
    revision,
    ...rangeFields,
    ...addressRead,
  }),
]);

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
const writeSchema = z.strictObject({
  action: z.enum([
    'create',
    'set_cells',
    'apply_batch',
    'add_sheet',
    'append_rows',
    'append_columns',
    'rename_column',
    'rename_sheet',
  ]),
  ...command,
  ...createFields,
  title: title.optional(),
  workbookId: artifactIdentifier.optional(),
  expectedRevision: artifactVersion.optional(),
  sheetId: artifactIdentifier.optional(),
  columnId: artifactIdentifier.optional(),
  name: title.optional(),
  sheet: sheet.optional(),
  cells: cells.optional(),
  edits: workbookBatchEdits.optional(),
  rows: rows.optional(),
  columnNames: columnNames.optional(),
});
const writeOperations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), ...command, ...createFields }),
  z.strictObject({ action: z.literal('set_cells'), ...updateSheet, cells }),
  z.strictObject({ action: z.literal('apply_batch'), ...update, edits: workbookBatchEdits }),
  z.strictObject({ action: z.literal('add_sheet'), ...update, sheet }),
  z.strictObject({ action: z.literal('append_rows'), ...updateSheet, rows: rows.min(1) }),
  z.strictObject({
    action: z.literal('append_columns'),
    ...updateSheet,
    columnNames: columnNames.min(1),
  }),
  z.strictObject({
    action: z.literal('rename_column'),
    ...updateSheet,
    columnId: artifactIdentifier,
    name: title,
  }),
  z.strictObject({ action: z.literal('rename_sheet'), ...updateSheet, name: sheetName }),
]);

type ReadInput = z.infer<typeof readOperations>;
type WriteInput = z.infer<typeof writeOperations>;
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

function describeWorkbook(workbook: Workbook | undefined) {
  if (!workbook) {
    throw new BridgeError('UNAVAILABLE', '本机目录未返回工作簿摘要。');
  }

  const { workbookId, title, revision, sheets, folderId, projectId, tagIds, entryVersion } =
    workbook;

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

async function findWorkbook(input: FindInput, options: ModelToolOptions, signal: AbortSignal) {
  const { address, revision, matchIn, ...query } = input;
  const result = await callModelRpc(
    options,
    WorkbookService.method.findWorkbookCells,
    {
      ...query,
      revision: modelVersion(revision),
      range: address === undefined ? undefined : bounds(address),
      matchIn: findScopes[matchIn ?? 'value'],
    },
    signal,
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

async function readAddress(
  input: RangeInput,
  address: string,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  checkAddressInput(input);
  const rect = bounds(address);
  const { workbookId, sheetId, revision, includePresentation } = input;
  const { getWorkbook, readWorkbookRange } = WorkbookService.method;
  const { workbook } = await callModelRpc(
    options,
    getWorkbook,
    { workbookId, revision: modelVersion(revision), includePresentation },
    signal,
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
      ? await callModelRpc(
          options,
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
          signal,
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
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const { note } = await callModelRpc(
    options,
    WorkbookService.method.getWorkbookNote,
    { workbookId, noteId },
    signal,
  );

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

async function readWorkbook(input: ReadInput, options: ModelToolOptions, signal: AbortSignal) {
  if (input.action === 'note') {
    return readWorkbookNote(input, options, signal);
  }

  const { getWorkbook, readWorkbookRange } = WorkbookService.method;
  const { workbookId, revision } = input;
  if (input.action === 'info') {
    const { workbook } = await callModelRpc(
      options,
      getWorkbook,
      { workbookId, revision: modelVersion(revision) },
      signal,
    );

    return { workbook: describeWorkbook(workbook) };
  }
  if (input.action === 'find') {
    return findWorkbook(input, options, signal);
  }
  if (input.address !== undefined) {
    return readAddress(input, input.address, options, signal);
  }
  if (input.includePresentation) {
    throw invalidArgument('读取样式、验证和图表时必须提供 A1 地址。');
  }

  const data = await callModelRpc(
    options,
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
    signal,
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

async function writeWorkbook(input: WriteInput, options: ModelToolOptions, signal: AbortSignal) {
  const { createWorkbook, updateWorkbook } = WorkbookService.method;
  if (input.action === 'create') {
    const { commandId, title, projectId, folderId, tagIds, sheets } = input;
    const { workbook } = await callModelRpc(
      options,
      createWorkbook,
      { commandId, title, projectId, folderId, tagIds, sheets: sheets?.map(inputSheet) },
      signal,
    );

    return { workbook: describeWorkbook(workbook) };
  }

  const { commandId, workbookId, expectedRevision } = input;
  const { workbook } = await callModelRpc(
    options,
    updateWorkbook,
    {
      commandId,
      workbookId,
      expectedRevision: modelVersion(expectedRevision),
      operation: updateOperation(input),
    },
    signal,
  );

  return { workbook: describeWorkbook(workbook) };
}

function registerWorkbookExport(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'workbook_export',
    {
      title: '导出工作簿保存版本',
      description:
        '传 workbookId 和已读取的 revision。默认导出可编辑的 Excel 工作簿，format 传 html 则生成可离线切换工作表的阅读页。返回文件名、版次、大小与下载路径。',
      inputSchema: z.strictObject({
        ...workbookIdentity,
        revision: artifactVersion,
        format: z.enum(['xlsx', 'html']).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ workbookId, revision, format = 'xlsx' }, { signal }) => {
      try {
        if (!options.writeExportFile) {
          throw new BridgeError(
            'UNAVAILABLE',
            '当前宿主无法写出下载文件，请从工作簿分享菜单下载。',
          );
        }

        const savedRevision = modelVersion(revision);
        const file = await callModelRpc(
          options,
          WorkbookService.method.exportWorkbook,
          {
            workbookId,
            revision: savedRevision,
            format: format === 'html' ? WorkbookExportFormat.HTML : WorkbookExportFormat.XLSX,
          },
          signal,
          panelMaximumResponseBytes,
        );

        if (!file.content.length || !file.fileName.endsWith('.' + format)) {
          throw new BridgeError('UNAVAILABLE', '导出服务没有返回所选格式的工作簿文件。');
        }

        const downloadPath = await options.writeExportFile(file.fileName, file.content, signal);
        return {
          content: [],
          structuredContent: {
            ok: true,
            data: {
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
            },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}

export function registerWorkbookTools(server: McpServer, options: ModelToolOptions) {
  registerWorkbookExport(server, options);
  server.registerTool(
    'workbook_read',
    {
      title: '读取表格工作簿',
      description:
        'info 列出工作表、列 ID 和行数。find 按 query 查找值、公式或两者（matchIn），可指定 sheetId，限制 A1 地址时须指定工作表。只返回命中地址和稳定行列 ID，按 nextCursor 在相同查找条件和保存版上续读。长文本按标记截取。range 精确读取 A1 范围或从 0 开始的偏移，A1 的第 1 行是表头。每行 values 与 columns 对齐，公式格也返回 formulas 原文。A1 与 includePresentation:true 可检查范围格式、验证与工作表图表。旧附件带有 noteId 时，用 note 按 workbookId 和 noteId 读取原保存版本、工作表和选区。仅在用户明确要求修改后写入。',
      inputSchema: readSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args, { signal }) => {
      try {
        const parsed = readOperations.safeParse(args);
        if (!parsed.success) {
          throw invalidArgument(
            '请指定工作簿。读取范围时还须指定工作表及有效的行列范围。读取备注时请提供 noteId。',
          );
        }

        return {
          content: [],
          structuredContent: { ok: true, data: await readWorkbook(parsed.data, options, signal) },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
  server.registerTool(
    'workbook_manage',
    {
      title: '创建和编辑表格工作簿',
      description:
        'create 用 title 创建工作簿，可传 projectId、folderId、tagIds 和初始 sheets。set_cells 只更新 cells 指定的稳定 rowId、columnId 对。值可以是字符串、数值、布尔值、清空用的 null 或显式公式对象 {formula:"=SUM(A2:A8)"}。以 "=" 开头的字符串仍按文字保存。apply_batch 用 edits 一次提交 A1 写值、格式、类别下拉、冻结、行列尺寸和图表增删改。add_sheet、append_rows、append_columns、rename_column、rename_sheet 编辑结构。使用读取到的 expectedRevision 和稳定 commandId。冲突时重新读回核对。保存后按返回的 revision 核对编辑格和依赖它的计算格。',
      inputSchema: writeSchema,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args, { signal }) => {
      try {
        const parsed = writeOperations.safeParse(args);
        if (!parsed.success) {
          throw invalidArgument('请按工作簿操作提供名称、目标、稳定命令 ID 和保存版本。');
        }

        return {
          content: [],
          structuredContent: { ok: true, data: await writeWorkbook(parsed.data, options, signal) },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
