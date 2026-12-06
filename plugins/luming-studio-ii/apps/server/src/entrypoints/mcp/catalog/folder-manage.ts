import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { z } from 'zod';
import { artifactIdentifier } from '../artifact-tool-input.js';
import { BridgeError, invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';
import { describeBatch, describeCounts, describeFolder, folderIdSchema } from './folder-list.js';

const folderId = folderIdSchema;
const name = z.string().trim().min(1).max(200);
const commandId = artifactIdentifier;
const batchId = z.string().max(256).regex(/\S/u).describe('从回收站原样取得的批次 ID。');
const expectedVersion = z.string().min(1);
const inputSchema = z.strictObject({
  action: z.enum([
    'create',
    'rename',
    'delete_preview',
    'delete',
    'restore',
    'purge_preview',
    'purge',
  ]),
  folderId: folderId.optional(),
  name: name.optional(),
  parentFolderId: folderId.optional(),
  projectId: artifactIdentifier.optional(),
  recursive: z.boolean().optional(),
  expectedVersion: expectedVersion.optional(),
  commandId: commandId.optional(),
  batchId: batchId.optional(),
});
const operations = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    folderId,
    name,
    parentFolderId: folderId.optional(),
    projectId: artifactIdentifier.optional(),
  }),
  z.strictObject({ action: z.literal('rename'), folderId, name }),
  z.strictObject({ action: z.literal('delete_preview'), folderId }),
  z.strictObject({
    action: z.literal('delete'),
    folderId,
    recursive: z.boolean(),
    expectedVersion,
    commandId,
  }),
  z.strictObject({ action: z.literal('restore'), batchId, commandId }),
  z.strictObject({ action: z.literal('purge_preview'), batchId }),
  z.strictObject({ action: z.literal('purge'), batchId, expectedVersion, commandId }),
]);

const methods = BoardCatalogService.method;

async function deletePreview(options: ModelToolOptions, folderId: string, signal: AbortSignal) {
  const { preview } = await callModelRpc(
    options,
    methods.previewFolderDelete,
    { folderId: folderId },
    signal,
  );
  const direct = preview?.direct;
  const recursive = preview?.recursive;
  const completeCounts = direct && recursive;
  if (preview?.folder?.folderId !== folderId || !completeCounts || !preview.version) {
    throw new BridgeError('UNAVAILABLE', '未取得文件夹内容及版本，请重新预览。');
  }

  return {
    preview: {
      folder: describeFolder(preview.folder),
      parentFolderId: preview.parentFolderId ?? null,
      direct: describeCounts(direct),
      recursive: describeCounts(recursive),
      version: preview.version,
      conflicts: preview.conflicts,
    },
  };
}

async function purgePreview(options: ModelToolOptions, batchId: string, signal: AbortSignal) {
  const { preview } = await callModelRpc(options, methods.previewFolderPurge, { batchId }, signal);

  if (preview?.batchId !== batchId || !preview.counts || !preview.version) {
    throw new BridgeError('UNAVAILABLE', '缺少该文件夹的永久删除范围。');
  }

  return {
    preview: {
      batchId: preview.batchId,
      counts: describeCounts(preview.counts),
      version: preview.version,
    },
  };
}

async function recycleFolder(
  options: ModelToolOptions,
  input: Extract<z.infer<typeof operations>, { action: 'delete' }>,
  signal: AbortSignal,
) {
  const { batch, purgedBatchId } = await callModelRpc(
    options,
    methods.deleteFolder,
    {
      folderId: input.folderId,
      recursive: input.recursive,
      expectedVersion: input.expectedVersion,
      commandId: input.commandId,
    },
    signal,
  );

  if (purgedBatchId !== undefined) {
    if (batch !== undefined || purgedBatchId !== input.commandId) {
      throw new BridgeError('UNAVAILABLE', '回收终态与原命令不符，请核对回收记录。');
    }

    return { purgedBatchId };
  }
  if (
    batch?.folder?.folderId !== input.folderId ||
    batch.recursive !== input.recursive ||
    !batch.batchId
  ) {
    throw new BridgeError('UNAVAILABLE', '未确认删除结果，请使用相同命令 ID 重试。');
  }

  return { batch: describeBatch(batch) };
}

async function manage(
  options: ModelToolOptions,
  input: z.infer<typeof operations>,
  signal: AbortSignal,
) {
  if (input.action === 'delete_preview') {
    return deletePreview(options, input.folderId, signal);
  }
  if (input.action === 'delete') {
    return recycleFolder(options, input, signal);
  }

  if (input.action === 'restore') {
    const { folder } = await callModelRpc(
      options,
      methods.restoreFolder,
      { batchId: input.batchId, commandId: input.commandId },
      signal,
    );

    if (!folder?.folderId) {
      throw new BridgeError('UNAVAILABLE', '未确认恢复结果，请使用相同命令 ID 重试。');
    }

    return { folder: describeFolder(folder) };
  }
  if (input.action === 'purge_preview') {
    return purgePreview(options, input.batchId, signal);
  }

  if (input.action === 'purge') {
    const { receipt } = await callModelRpc(
      options,
      methods.purgeFolder,
      {
        batchId: input.batchId,
        expectedVersion: input.expectedVersion,
        commandId: input.commandId,
      },
      signal,
    );

    if (receipt?.batchId !== input.batchId || !receipt.counts) {
      throw new BridgeError('UNAVAILABLE', '未确认永久删除结果，请使用相同命令 ID 重试。');
    }

    return { receipt: { batchId: receipt.batchId, counts: describeCounts(receipt.counts) } };
  }
  const { folder } =
    input.action === 'create'
      ? await callModelRpc(
          options,
          methods.createFolder,
          {
            folderId: input.folderId,
            parentFolderId: input.parentFolderId,
            projectId: input.projectId,
            name: input.name,
          },
          signal,
        )
      : await callModelRpc(
          options,
          methods.renameFolder,
          { folderId: input.folderId, name: input.name },
          signal,
        );

  if (folder?.folderId !== input.folderId) {
    throw new BridgeError('UNAVAILABLE', '未确认文件夹写入结果，请用 folder_list 核对。');
  }

  return { folder: describeFolder(folder) };
}

export function registerFolderManage(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'folder_manage',
    {
      title: '管理普通文件夹',
      description:
        'create 新建目录，rename 改名。删除前用 delete_preview 读取直接子项、全部后代和版本。delete 传 expectedVersion、稳定 commandId 和明确的 recursive：false 保留内容并上移直接子项，true 将全部后代一起移入回收站。restore 按 batchId 恢复。永久删除前按 batchId 用 purge_preview 读取当前范围和版本，取得用户确认后用 purge 提交 batchId、expectedVersion 和稳定 commandId。项目不接受删除。',
      inputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        const operation = operations.safeParse(input);
        if (!operation.success) {
          throw invalidArgument(
            '请按文件夹操作填写所需参数。移入回收站须明确 recursive，永久删除须传入预览版本和命令 ID。',
          );
        }

        return {
          content: [],
          structuredContent: { ok: true, data: await manage(options, operation.data, signal) },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
