import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BoardCatalogService,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import * as z from 'zod';
import { action, actionNames, artifactIdentifier } from '../artifact-tool-input.js';
import { BridgeError } from '../errors.js';
import { type ModelRequest, operationTool, type ModelToolOptions } from '../model-tool.js';
import { toolInput } from '../tool-input.js';
import { describeBatch, describeCounts, describeFolder, folderIdSchema } from './folder-list.js';

const folderId = folderIdSchema;
const name = z.string().trim().min(1).max(200);
const commandId = artifactIdentifier;
const batchId = z.string().max(256).regex(/\S/u).describe('从回收站原样取得的批次 ID。');
const expectedVersion = z.string().min(1);
const operations = z.discriminatedUnion('action', [
  action('create', {
    folderId,
    name,
    parentFolderId: folderId.optional(),
    projectId: artifactIdentifier.optional(),
  }),
  action('rename', { folderId, name }),
  action('delete_preview', { folderId }),
  action('delete', { folderId, recursive: z.boolean(), expectedVersion, commandId }),
  action('restore', { batchId, commandId }),
  action('purge_preview', { batchId }),
  action('purge', { batchId, expectedVersion, commandId }),
]);
const inputSchema = z.strictObject({
  action: actionNames(operations),
  ...z
    .object({
      folderId,
      name,
      parentFolderId: folderId,
      projectId: artifactIdentifier,
      recursive: z.boolean(),
      expectedVersion,
      commandId,
      batchId,
    })
    .partial().shape,
});

const methods = BoardCatalogService.method;

async function deletePreview(client: ModelRequest, folderId: string) {
  const { preview } = await client.rpc(methods.previewFolderDelete, { folderId });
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

async function purgePreview(client: ModelRequest, batchId: string) {
  const { preview } = await client.rpc(methods.previewFolderPurge, { batchId });

  if (preview?.batchId !== batchId || !preview.counts || !preview.version) {
    throw new BridgeError('UNAVAILABLE', '缺少该文件夹的永久删除范围。');
  }

  const kinds = {
    [CatalogWorkKind.WHITEBOARD]: 'whiteboard',
    [CatalogWorkKind.HTML_PAGE]: 'html-page',
    [CatalogWorkKind.WORKBOOK]: 'workbook',
    [CatalogWorkKind.DOCUMENT]: 'document',
  } as const;

  return {
    preview: {
      batchId: preview.batchId,
      counts: describeCounts(preview.counts),
      version: preview.version,
      works: preview.works.map(({ title, kind, folderPath }) => {
        if (kind === CatalogWorkKind.UNSPECIFIED || !(kind in kinds)) {
          throw new BridgeError('UNAVAILABLE', '无法确认删除范围中的作品类型。');
        }

        return { title, kind: kinds[kind], folderPath };
      }),
    },
  };
}

async function recycleFolder(
  client: ModelRequest,
  input: Extract<z.infer<typeof operations>, { action: 'delete' }>,
) {
  const { batch, purgedBatchId } = await client.rpc(methods.deleteFolder, {
    folderId: input.folderId,
    recursive: input.recursive,
    expectedVersion: input.expectedVersion,
    commandId: input.commandId,
  });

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

async function manage(input: z.infer<typeof operations>, client: ModelRequest) {
  if (input.action === 'delete_preview') {
    return deletePreview(client, input.folderId);
  }
  if (input.action === 'delete') {
    return recycleFolder(client, input);
  }

  if (input.action === 'restore') {
    const { folder } = await client.rpc(methods.restoreFolder, {
      batchId: input.batchId,
      commandId: input.commandId,
    });

    if (!folder?.folderId) {
      throw new BridgeError('UNAVAILABLE', '未确认恢复结果，请使用相同命令 ID 重试。');
    }

    return { folder: describeFolder(folder) };
  }
  if (input.action === 'purge_preview') {
    return purgePreview(client, input.batchId);
  }

  if (input.action === 'purge') {
    const { receipt } = await client.rpc(methods.purgeFolder, {
      batchId: input.batchId,
      expectedVersion: input.expectedVersion,
      commandId: input.commandId,
    });

    if (receipt?.batchId !== input.batchId || !receipt.counts) {
      throw new BridgeError('UNAVAILABLE', '未确认永久删除结果，请使用相同命令 ID 重试。');
    }

    return { receipt: { batchId: receipt.batchId, counts: describeCounts(receipt.counts) } };
  }
  const { folder } =
    input.action === 'create'
      ? await client.rpc(methods.createFolder, {
          folderId: input.folderId,
          parentFolderId: input.parentFolderId,
          projectId: input.projectId,
          name: input.name,
        })
      : await client.rpc(methods.renameFolder, { folderId: input.folderId, name: input.name });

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
        'create、rename 传 folderId 和 name。delete、purge 先用对应的 _preview，带 expectedVersion 和稳定 commandId 提交。delete 的 recursive 必填，false 上移子项，true 一并回收。restore、purge 用 batchId，永久删除须确认。',
      inputSchema: toolInput(inputSchema),
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      operations,
      '请按文件夹操作填写所需参数。移入回收站须明确 recursive，永久删除须传入预览版本和命令 ID。',
      manage,
    ),
  );
}
