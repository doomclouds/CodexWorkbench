import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BoardCatalogService,
  type CatalogFolder,
  type CatalogFolderItem,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { z } from 'zod';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';

export const folderIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);

const folderListSchema = z.strictObject({
  folderId: folderIdSchema.optional(),
  pageSize: z.number().int().min(1).max(20).optional(),
  offset: z.number().int().min(0).max(0xff_ff_ff_ff).optional(),
});

export function describeFolder({ folderId, name }: CatalogFolder) {
  return { type: 'folder', id: folderId, name } as const;
}

function describeItem({ item }: CatalogFolderItem) {
  switch (item.case) {
    case 'folder':
      return describeFolder(item.value);
    case 'board':
      return { type: 'whiteboard', id: item.value.boardId, name: item.value.title } as const;
    case undefined:
      throw new Error('本机目录未返回目录项。');
  }
}

export function registerFolderList(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'folder_list',
    {
      title: '浏览白板文件夹',
      description:
        '查看当前账号的一层文件夹和可见白板。省略 folderId 从根目录开始。结果的 path 给出从根到当前文件夹的路径，items 给出直接子项。默认每页 10 条，pageSize 最多 20 条，继续时保持 folderId 并用 nextOffset 作为 offset。白板的 id 可作为 artifact_read 的 boardId。',
      inputSchema: folderListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ folderId, pageSize = 10, offset }, { signal }) => {
      try {
        const { path, items, nextOffset } = await callModelRpc(
          options,
          BoardCatalogService.method.listFolder,
          { folderId, pageSize, offset },
          signal,
        );

        return {
          content: [],
          structuredContent: {
            ok: true,
            data: { path: path.map(describeFolder), items: items.map(describeItem), nextOffset },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
