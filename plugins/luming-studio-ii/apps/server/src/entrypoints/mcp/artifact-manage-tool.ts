import {
  BoardCatalogService,
  BoardLifecycleAction,
  CatalogRejectionReason,
  type BoardSummary,
  type CatalogCommandReceipt,
  type ManageBoardRequest,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { fromBinary } from '@bufbuild/protobuf';
import {
  ArchiveImportRejectionReason,
  BoardArchiveService,
  BoardAssetRejection,
  ImportBoardArchiveResponseSchema,
  type ArchiveImportReceipt,
  type BoardAssetReference,
} from '@codexworkbench/luming-studio-ii-contracts/archives/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { studioId as id, maximumUint64 } from './artifact-tool-input.js';
import { BridgeError, invalidArgument, tooLarge } from './errors.js';
import {
  type ModelRequest,
  modelTool,
  modelToolFailure,
  success,
  readModelBytes,
  type ModelToolOptions,
} from './model-tool.js';
import { archiveMediaType, protobufMediaType } from './media-types.js';
import { toolInput } from './tool-input.js';
import { describePurpose, describeTag, projectCreateFields } from './catalog/project.js';

const version = z.union([
  z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  z.string().regex(/^(?:0|[1-9]\d{0,19})$/u),
]);
const commandFields = ['commandId', 'operationId'];
const targetFields = ['boardId', 'artifactId'];
const versionFields = ['expectedEntryVersion', 'entryVersion'];
const managementFields = [...commandFields, ...targetFields, ...versionFields];
const catalogFields = {
  create: [
    ...commandFields,
    'title',
    'type',
    'folderId',
    'projectId',
    'hostRef',
    'purposeNames',
    'tagIds',
  ],
  move: [...targetFields, 'folderId', 'projectId', 'hostRef'],
  duplicate: [...commandFields, ...targetFields, 'title', 'type'],
  rename: [...managementFields, 'title'],
  pin: [...managementFields, 'pinned'],
  trash: managementFields,
  restore: managementFields,
  purge: [...managementFields, 'artifactIds', 'expectedEntryVersions'],
  receipt: [...commandFields, 'receiptKind'],
  import: [...commandFields, 'archivePath', 'title'],
};
const permittedFields = {
  ...catalogFields,
  'asset-import': [...commandFields, ...targetFields, 'assetPath'],
  'asset-list': [...targetFields, 'assetCursor', 'assetLimit'],
  'asset-delete': [...targetFields, 'assetId'],
};

const inputSchema = z.strictObject({
  action: z.enum(Object.keys(permittedFields) as (keyof typeof permittedFields)[]),
  artifactId: id.optional(),
  boardId: id.optional(),
  folderId: id.optional(),
  ...projectCreateFields,
  artifactIds: z.array(id).min(1).max(100).optional(),
  type: z.literal('whiteboard').optional(),
  title: z.string().trim().max(200).optional(),
  pinned: z.boolean().optional(),
  commandId: id.optional().describe('重试和查回执沿用原 ID。'),
  operationId: id.optional().describe('commandId 的初代别名。'),
  expectedEntryVersion: version
    .optional()
    .describe('改名、置顶、回收、恢复、永久删除用 entryVersion。'),
  entryVersion: version.optional(),
  expectedEntryVersions: z
    .record(id, version)
    .optional()
    .describe('批量 purge 的各目标目录项版本。'),
  archivePath: z.string().max(4096).optional(),
  receiptKind: z.enum(['catalog', 'archive']).optional(),
  assetPath: z.string().max(4096).optional(),
  assetId: id.optional(),
  assetCursor: id.optional(),
  assetLimit: z.number().int().min(1).max(100).optional(),
});

const catalogSchema = inputSchema
  .omit({
    artifactId: true,
    type: true,
    operationId: true,
    entryVersion: true,
    purposeNames: true,
    assetPath: true,
    assetId: true,
    assetCursor: true,
    assetLimit: true,
  })
  .extend({ action: z.enum(Object.keys(catalogFields) as (keyof typeof catalogFields)[]) });

const assetSchema = z.strictObject({
  action: z.enum(['list', 'import', 'delete']),
  boardId: id,
  commandId: id.optional(),
  assetPath: inputSchema.shape.assetPath,
  assetId: inputSchema.shape.assetId,
  assetCursor: inputSchema.shape.assetCursor,
  assetLimit: inputSchema.shape.assetLimit,
});

type Input = z.infer<typeof inputSchema>;
type AssetAction = z.infer<typeof assetSchema>['action'];
type AssetCommand = Omit<Input, 'action'> & {
  action: AssetAction | `asset-${AssetAction}`;
};
type ToolFrame = Readonly<Record<string, unknown>>;
type Outcome = CatalogCommandReceipt['outcome'];
type ManagementOperation = ManageBoardRequest['operation'];

const routes = BoardCatalogService.method;
const maximumCatalogResponse = 128 * 1024;
const maximumArchiveBytes = 128 * 1024 * 1024;
const maximumAssetBytes = 20 * 1024 * 1024;
const archiveImportRoute = '/' + BoardArchiveService.typeName + '/ImportBoardArchive';
const rejectionMessages = new Map<CatalogRejectionReason, readonly [string, string]>([
  [CatalogRejectionReason.INVALID_TITLE, ['INVALID_TITLE', '白板标题无效，请输入有效标题。']],
  [CatalogRejectionReason.COMMAND_ID_REUSE, ['COMMAND_ID_REUSE', '此命令 ID 已用于其他操作。']],
  [CatalogRejectionReason.FORBIDDEN, ['FORBIDDEN', '当前身份无权管理该白板。']],
  [
    CatalogRejectionReason.ENTRY_VERSION_CHANGED,
    ['ENTRY_VERSION_CHANGED', '目录项已更新，请先重新读取。'],
  ],
  [CatalogRejectionReason.STATE_CHANGED, ['STATE_CHANGED', '白板的活跃或回收状态已变化。']],
  [CatalogRejectionReason.INVALID_COMMAND, ['INVALID_ARGUMENT', '管理命令无效。']],
  [CatalogRejectionReason.FOLDER_NOT_FOUND, ['NOT_FOUND', '未找到目标文件夹。']],
]);

function validateFields(input: Input) {
  const allowed = permittedFields[input.action];
  for (const [key, value] of Object.entries(input)) {
    if (key !== 'action' && value !== undefined && !allowed.includes(key)) {
      throw invalidArgument('当前管理操作不接受 ' + key + '。');
    }
  }
}

function requireAlias(first: string | undefined, second: string | undefined, label: string) {
  if (first && second && first !== second) {
    throw invalidArgument(label + '的两个参数不一致。');
  }

  const value = first ?? second;
  if (!value) {
    throw invalidArgument('请提供' + label + '。');
  }

  return value;
}

function requireVersion(value: z.infer<typeof version> | undefined) {
  if (value === undefined) {
    throw invalidArgument('请先从 artifact_list 或上一条回执读取目标 entryVersion。');
  }

  const checked = BigInt(value);
  if (checked > maximumUint64) {
    throw invalidArgument('entryVersion 超出可用范围。');
  }

  return checked;
}

function targetVersion(input: Input) {
  const first = input.expectedEntryVersion;
  const second = input.entryVersion;
  const value = requireVersion(first ?? second);
  if (second !== undefined && value !== requireVersion(second)) {
    throw invalidArgument('expectedEntryVersion 与 entryVersion 不一致。');
  }

  return value;
}

function purgeTargets(input: Input) {
  const batch = input.artifactIds;
  if (!batch) {
    if (input.expectedEntryVersions) {
      throw invalidArgument('expectedEntryVersions 仅用于 artifactIds 批量永久删除。');
    }

    return [
      {
        boardId: requireAlias(input.boardId, input.artifactId, '目标白板 ID'),
        expectedEntryVersion: targetVersion(input),
      },
    ];
  }
  const singleBoard = input.artifactId !== undefined || input.boardId !== undefined;
  const singleVersion =
    input.expectedEntryVersion !== undefined || input.entryVersion !== undefined;

  if (singleBoard || singleVersion) {
    throw invalidArgument('单个白板和批量 artifactIds 二选一。');
  }

  const ids = new Set(batch);
  if (ids.size !== batch.length) {
    throw invalidArgument('批量永久删除的白板 ID 不能重复。');
  }

  const versions = input.expectedEntryVersions;
  if (!versions || Object.keys(versions).some((boardId) => !ids.has(boardId))) {
    throw invalidArgument('请在 expectedEntryVersions 提供各目标目录项版本。');
  }

  return batch.map((boardId) => ({
    boardId,
    expectedEntryVersion: requireVersion(
      Object.hasOwn(versions, boardId) ? versions[boardId] : undefined,
    ),
  }));
}

function operation(input: Input): ManagementOperation {
  switch (input.action) {
    case 'rename':
      if (!input.title) {
        throw invalidArgument('重命名需要非空白板标题。');
      }

      return { case: 'title', value: input.title };
    case 'pin':
      if (input.pinned === undefined) {
        throw invalidArgument('请明确 pinned 为 true 或 false。');
      }

      return { case: 'pinned', value: input.pinned };
    case 'trash':
      return { case: 'lifecycle', value: BoardLifecycleAction.TRASH };
    case 'restore':
      return { case: 'lifecycle', value: BoardLifecycleAction.RESTORE };
    case 'create':
    case 'move':
    case 'duplicate':
    case 'purge':
    case 'receipt':
    case 'import':
    case 'asset-import':
    case 'asset-list':
    case 'asset-delete':
      throw invalidArgument('请选择可用的目录项更新操作。');
  }
}

function failure(code: string, message: string, data?: ToolFrame) {
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true,
    structuredContent: { ok: false, error: { code, message }, data },
  };
}

function issue(reason: CatalogRejectionReason) {
  const [code, message] = rejectionMessages.get(reason) ?? ['REJECTED', '目录服务拒绝了管理操作。'];

  return { code, message };
}

function artifact(board: BoardSummary) {
  return {
    id: board.boardId,
    boardId: board.boardId,
    type: 'whiteboard',
    title: board.title,
    pinned: board.pinned,
    entryVersion: board.entryVersion?.toString(),
    updatedAtMillis: board.updatedAtMillis?.toString(),
    canManage: board.canManage,
    projectId: board.projectId,
    projectName: board.projectName,
    ...(board.projectId && {
      purposes: board.purposes.map(describePurpose),
      tags: board.purposes.map(describeTag),
    }),
  };
}

function purged(outcome: Extract<Outcome, { case: 'purged' }>, commandId: string) {
  const deletedIds: string[] = [];
  const failures: ToolFrame[] = [];
  for (const item of outcome.value.items) {
    if (item.outcome.case === 'deleted' && item.outcome.value) {
      deletedIds.push(item.boardId);
    }
    if (item.outcome.case === 'rejected') {
      failures.push({ artifactId: item.boardId, ...issue(item.outcome.value.reason) });
    }
  }

  return success({ commandId, status: 'purged', deletedIds, failures });
}

function reply(value: CatalogCommandReceipt | undefined, commandId: string) {
  if (!value || value.commandId !== commandId) {
    return failure('COMMIT_RESULT_UNKNOWN', '未确认命令回执，请使用同一命令 ID 查询 receipt。', {
      commandId,
    });
  }

  const outcome = value.outcome;
  switch (outcome.case) {
    case 'created':
      return success({
        commandId,
        status: 'created',
        artifact: artifact(outcome.value),
        folderId: value.folderId ?? null,
      });
    case 'changed':
      return success({ commandId, status: outcome.case, artifact: artifact(outcome.value) });
    case 'rejected': {
      const reason = issue(outcome.value.reason);

      return failure(reason.code, reason.message, { commandId, status: 'rejected' });
    }
    case 'purged':
      return purged(outcome, commandId);
    case undefined:
      return failure('COMMIT_RESULT_UNKNOWN', '回执未包含结果，请使用同一命令 ID 查询 receipt。', {
        commandId,
      });
  }
}

async function readReceipt(client: ModelRequest, commandId: string) {
  const { result } = await client.rpc(
    routes.getCatalogCommandReceipt,
    { commandId },
    maximumCatalogResponse,
  );

  if (result.case === 'notRecorded' && result.value.commandId === commandId) {
    return success({ commandId, status: 'not_recorded' });
  }

  return reply(result.case === 'receipt' ? result.value : undefined, commandId);
}

const archiveIssues = new Map<ArchiveImportRejectionReason, readonly [string, string]>([
  [ArchiveImportRejectionReason.INVALID_ARCHIVE, ['INVALID_ARCHIVE', '无法读取此白板备份。']],
  [
    ArchiveImportRejectionReason.UNSUPPORTED_VERSION,
    ['UNSUPPORTED_VERSION', '此备份的版本暂不受支持。'],
  ],
  [
    ArchiveImportRejectionReason.INCOMPATIBLE_CONTENT,
    ['INCOMPATIBLE_CONTENT', '备份包含不兼容的内容。'],
  ],
  [
    ArchiveImportRejectionReason.COMMAND_ID_REUSE,
    ['COMMAND_ID_REUSE', '此命令 ID 已用于其他操作。'],
  ],
]);

function archiveReply(value: ArchiveImportReceipt | undefined, commandId: string) {
  const detail = { commandId, receiptKind: 'archive' };
  if (!value || value.commandId !== commandId) {
    return failure(
      'COMMIT_RESULT_UNKNOWN',
      '未确认导入回执，请查询 archive 类型的 receipt。',
      detail,
    );
  }

  const outcome = value.outcome;
  switch (outcome.case) {
    case 'imported':
      return success({
        ...detail,
        status: 'imported',
        artifact: {
          id: outcome.value.boardId,
          boardId: outcome.value.boardId,
          type: 'whiteboard',
          title: outcome.value.title,
        },
      });
    case 'rejected': {
      const [code, message] = archiveIssues.get(outcome.value.reason) ?? [
        'REJECTED',
        '导入服务拒绝此备份。',
      ];

      return failure(code, message, { ...detail, status: 'rejected' });
    }
    case undefined:
      return failure(
        'COMMIT_RESULT_UNKNOWN',
        '回执未包含导入结果，请查询 archive 类型的 receipt。',
        detail,
      );
  }
}

async function readArchiveReceipt(client: ModelRequest, commandId: string) {
  const { result } = await client.rpc(
    BoardArchiveService.method.getArchiveImportReceipt,
    { commandId },
    maximumCatalogResponse,
  );

  if (result.case === 'notRecorded' && result.value.commandId === commandId) {
    return success({ commandId, receiptKind: 'archive', status: 'not_recorded' });
  }

  return archiveReply(result.case === 'receipt' ? result.value : undefined, commandId);
}

async function decodeArchiveReply(response: Response) {
  const bytes = await readModelBytes(response, maximumCatalogResponse);
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== protobufMediaType) {
    throw new BridgeError('UNAVAILABLE', '无法确认本机备份导入结果。');
  }

  return fromBinary(ImportBoardArchiveResponseSchema, bytes, { readUnknownFields: false });
}

function writeFailure(
  error: unknown,
  options: ModelToolOptions,
  commandId: string,
  receiptKind: 'catalog' | 'archive',
) {
  const result = modelToolFailure(error, options.onError);
  if (result.structuredContent.error.code === 'UNAVAILABLE') {
    return failure('COMMIT_RESULT_UNKNOWN', '命令结果未确认。请使用同一命令 ID 查询回执。', {
      commandId,
      receiptKind,
    });
  }

  return result;
}

async function importArchive(client: ModelRequest, input: Input, commandId: string) {
  if (!client.options.readArchiveFile) {
    return failure('UNSUPPORTED', '当前模型入口没有本机备份读取权限。可通过工作台导入备份。');
  }
  if (!input.archivePath?.trim()) {
    throw invalidArgument('请提供用户指定的本机备份文件路径。');
  }
  if (input.title) {
    throw invalidArgument('导入保留备份标题。可在导入后重命名。');
  }

  const body = await client.options.readArchiveFile(input.archivePath, client.signal);
  if (body.byteLength === 0) {
    throw invalidArgument('备份文件为空。');
  }
  if (body.byteLength > maximumArchiveBytes) {
    throw tooLarge('白板备份超过 128 MiB。');
  }

  client.signal.throwIfAborted();
  try {
    const response = await client.options.dispatch(
      {
        route: archiveImportRoute,
        method: 'POST',
        mediaType: archiveMediaType,
        commandId,
        body,
      },
      client.signal,
    );
    const { receipt } = await decodeArchiveReply(response);

    return archiveReply(receipt, commandId);
  } catch (error) {
    return writeFailure(error, client.options, commandId, 'archive');
  }
}

const assetIssues = new Map<BoardAssetRejection, readonly [string, string]>([
  [BoardAssetRejection.INVALID_MEDIA, ['INVALID_MEDIA', '仅支持可用的白板图片与视频文件。']],
  [BoardAssetRejection.TOO_LARGE, ['TOO_LARGE', '白板媒体超过 20 MiB。']],
  [BoardAssetRejection.COMMAND_ID_REUSE, ['COMMAND_ID_REUSE', '此命令 ID 已用于其他媒体内容。']],
  [BoardAssetRejection.NOT_FOUND, ['NOT_FOUND', '该白板资源不存在或已移除。']],
  [BoardAssetRejection.REFERENCE_IN_USE, ['REFERENCE_IN_USE', '此资源仍被白板或历史内容引用。']],
]);

function assetRejection(boardId: string, reason: BoardAssetRejection, commandId?: string) {
  const [code, message] = assetIssues.get(reason) ?? ['REJECTED', '服务拒绝资源操作。'];

  return failure(code, message, { boardId, commandId });
}

function assetReference({ assetId, src, mediaType, byteLength }: BoardAssetReference) {
  return { assetId, src, mediaType, byteLength };
}

async function importAsset(client: ModelRequest, input: AssetCommand, boardId: string) {
  if (!client.options.readAssetFile) {
    return failure('UNSUPPORTED', '当前模型入口没有本机媒体文件读取能力。可在白板中附加媒体。');
  }
  if (!input.assetPath?.trim()) {
    throw invalidArgument('请提供用户指定的本机媒体文件路径。');
  }

  const commandId = requireAlias(input.commandId, input.operationId, '稳定命令 ID');
  const content = await client.options.readAssetFile(input.assetPath, client.signal);
  if (!content.byteLength) {
    throw invalidArgument('媒体文件为空。');
  }
  if (content.byteLength > maximumAssetBytes) {
    throw tooLarge('白板媒体超过 20 MiB。');
  }

  try {
    const { result } = await client.rpc(
      BoardArchiveService.method.importBoardAsset,
      { boardId, commandId, content },
      maximumCatalogResponse,
    );

    if (result.case === 'asset') {
      return success({
        boardId,
        commandId,
        status: 'imported',
        asset: assetReference(result.value),
      });
    }
    if (result.case === 'rejected') {
      return assetRejection(boardId, result.value, commandId);
    }

    return failure('COMMIT_RESULT_UNKNOWN', '导入结果不明。请保留同一命令 ID 与原文件重试。', {
      boardId,
      commandId,
    });
  } catch (error) {
    const result = modelToolFailure(error, client.options.onError);
    if (result.structuredContent.error.code !== 'UNAVAILABLE') {
      return result;
    }

    return failure(
      'COMMIT_RESULT_UNKNOWN',
      '导入结果未确认。请用同一命令 ID 与原始文件重试，或查询资产列表。',
      { commandId, action: input.action },
    );
  }
}

function assetDeleteUnknown(boardId: string, assetId: string) {
  return failure('COMMIT_RESULT_UNKNOWN', '无法确认移除结果。请查询资产列表或按原 assetId 重试。', {
    boardId,
    assetId,
  });
}

async function deleteAsset(client: ModelRequest, boardId: string, assetId: string) {
  try {
    const { result } = await client.rpc(
      BoardArchiveService.method.deleteBoardAsset,
      { boardId, assetId },
      maximumCatalogResponse,
    );

    if (result.case === 'removed' && result.value === assetId) {
      return success({ boardId, assetId, status: 'removed' });
    }
    if (result.case === 'rejected') {
      return assetRejection(boardId, result.value);
    }

    return assetDeleteUnknown(boardId, assetId);
  } catch (error) {
    const result = modelToolFailure(error, client.options.onError);

    return result.structuredContent.error.code === 'UNAVAILABLE'
      ? assetDeleteUnknown(boardId, assetId)
      : result;
  }
}

async function manageAsset(client: ModelRequest, input: AssetCommand) {
  const boardId = requireAlias(input.boardId, input.artifactId, '目标白板 ID');
  if (input.action === 'import' || input.action === 'asset-import') {
    return importAsset(client, input, boardId);
  }

  if (input.action === 'list' || input.action === 'asset-list') {
    const { assets, nextCursor } = await client.rpc(
      BoardArchiveService.method.listBoardAssets,
      { boardId, cursor: input.assetCursor, limit: input.assetLimit },
      maximumCatalogResponse,
    );

    return success({ boardId, assets: assets.map(assetReference), nextCursor });
  }
  if (!input.assetId) {
    throw invalidArgument('请提供资产列表中的 assetId。');
  }

  return deleteAsset(client, boardId, input.assetId);
}

async function catalogueWrite(client: ModelRequest, input: Input, commandId: string) {
  if (input.action === 'create') {
    return client.withDispatch(client.options.dispatchCreateBoard ?? client.options.dispatch).rpc(
      routes.createBoard,
      {
        commandId,
        title: input.title ?? '',
        folderId: input.folderId,
        projectId: input.projectId,
        hostRef: input.hostRef,
        purposeNames: input.purposeNames,
        tagIds: input.tagIds,
      },
      maximumCatalogResponse,
    );
  }
  if (input.action === 'purge') {
    return client.rpc(
      routes.purgeBoards,
      { commandId, targets: purgeTargets(input) },
      maximumCatalogResponse,
    );
  }

  const boardId = requireAlias(input.boardId, input.artifactId, '目标白板 ID');
  if (input.action === 'duplicate') {
    if (input.title) {
      throw invalidArgument('副本由目录生成标题。复制后可用返回的 entryVersion 重命名。');
    }

    return client.rpc(
      routes.duplicateBoard,
      { commandId, sourceBoardId: boardId },
      maximumCatalogResponse,
    );
  }
  const request = {
    commandId,
    boardId,
    expectedEntryVersion: targetVersion(input),
    operation: operation(input),
  };

  return client.rpc(routes.manageBoard, request, maximumCatalogResponse);
}

async function moveBoard(client: ModelRequest, input: Input) {
  const boardId = requireAlias(input.boardId, input.artifactId, '目标白板 ID');
  const { folderId, projectId, hostRef } = input;
  if (projectId && hostRef) {
    throw invalidArgument('目标项目请传 projectId 或 hostRef。');
  }

  try {
    const moved = await client.rpc(
      routes.moveBoardToFolder,
      { boardId, folderId, projectId, hostRef },
      maximumCatalogResponse,
    );

    const expectedFolder = folderId ?? (hostRef ? moved.projectId : undefined);
    const checkFolder = folderId !== undefined || projectId === undefined;
    const wrongFolder = checkFolder && moved.folderId !== expectedFolder;
    const wrongProject =
      (projectId !== undefined && moved.projectId !== projectId) ||
      (hostRef !== undefined && moved.projectId === undefined);

    if (moved.boardId !== boardId || wrongProject || wrongFolder) {
      throw new BridgeError('UNAVAILABLE', '未确认白板的目标归属。');
    }

    return success({ boardId, folderId: moved.folderId ?? null, projectId: moved.projectId });
  } catch (error) {
    if (error instanceof BridgeError && error.code !== 'UNAVAILABLE') {
      throw error;
    }

    if (!(error instanceof BridgeError)) {
      client.options.onError(error);
    }

    return failure('COMMIT_RESULT_UNKNOWN', '未确认白板移动结果，请先用 folder_list 核对归属。', {
      boardId,
    });
  }
}

async function manageArtifact(client: ModelRequest, input: Input) {
  validateFields(input);
  if (
    input.action === 'asset-import' ||
    input.action === 'asset-delete' ||
    input.action === 'asset-list'
  ) {
    return manageAsset(client, { ...input, action: input.action });
  }
  if (input.action === 'move') {
    return moveBoard(client, input);
  }

  const commandId = requireAlias(input.commandId, input.operationId, '稳定命令 ID');
  if (input.action === 'receipt') {
    return input.receiptKind === 'archive'
      ? readArchiveReceipt(client, commandId)
      : readReceipt(client, commandId);
  }
  if (input.action === 'import') {
    return importArchive(client, input, commandId);
  }

  try {
    const { receipt } = await catalogueWrite(client, input, commandId);

    return reply(receipt, commandId);
  } catch (error) {
    return writeFailure(error, client.options, commandId, 'catalog');
  }
}

export function registerArtifactManageTool(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'artifact_manage',
    {
      title: '管理白板及回收站',
      description:
        'create、move 省略 folderId 到根目录。已绑定用 projectId，首次传已核实的 hostRef 可同时建档。除 move 外均传 commandId。import 本机 ZIP 查回执用 receipt 和 receiptKind=archive。永久删除须确认，核对 deletedIds 和 failures。媒体用 artifact_assets。',
      inputSchema: toolInput(inputSchema, catalogSchema),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: { ui: { visibility: ['model'] } },
    },
    modelTool(options, (input, client) => manageArtifact(client, input)),
  );
  server.registerTool(
    'artifact_assets',
    {
      title: '管理白板媒体',
      description:
        'list 用 nextCursor 续页。import 传用户指定的本机图片或视频 assetPath 和稳定 commandId，上限 20 MiB。delete 按 assetId 移除，当前或历史内容引用的资源不可删。',
      inputSchema: toolInput(assetSchema),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: { ui: { visibility: ['model'] } },
    },
    modelTool(options, (input, client) => {
      validateFields({ ...input, action: `asset-${input.action}` });

      return manageAsset(client, input);
    }),
  );
}
