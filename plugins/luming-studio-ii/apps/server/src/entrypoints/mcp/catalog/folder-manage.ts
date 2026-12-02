import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { z } from 'zod';
import { BridgeError, invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';
import { describeFolder, folderIdSchema } from './folder-list.js';

const inputSchema = z.strictObject({
  action: z.enum(['create', 'rename']),
  folderId: folderIdSchema,
  parentFolderId: folderIdSchema.optional(),
  name: z.string().trim().min(1).max(200),
});

export function registerFolderManage(server: McpServer, options: ModelToolOptions) {
  const { createFolder, renameFolder } = BoardCatalogService.method;

  server.registerTool(
    'folder_manage',
    {
      title: '新建或重命名文件夹',
      description:
        '管理当前账号的工作台目录。create 提供稳定 folderId、name 和可选 parentFolderId，省略父目录表示在根目录新建，重试沿用同一 ID。rename 提供已查到的 folderId 和新名称。用 folder_list 按路径定位或核对结果。',
      inputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async ({ action, folderId, parentFolderId, name }, { signal }) => {
      try {
        if (action === 'rename' && parentFolderId !== undefined) {
          throw invalidArgument('重命名只接受文件夹 ID 和新名称。');
        }

        const { folder } =
          action === 'create'
            ? await callModelRpc(options, createFolder, { folderId, parentFolderId, name }, signal)
            : await callModelRpc(options, renameFolder, { folderId, name }, signal);

        if (folder?.folderId !== folderId) {
          throw new BridgeError('UNAVAILABLE', '未确认文件夹写入结果，请用 folder_list 核对。');
        }

        return {
          content: [],
          structuredContent: { ok: true, data: { folder: describeFolder(folder) } },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
