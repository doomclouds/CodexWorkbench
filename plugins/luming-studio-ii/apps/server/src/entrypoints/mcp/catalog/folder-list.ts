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
  includeHtmlPages: z.boolean().optional(),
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
    case 'htmlPage':
      return { type: 'html-page', id: item.value.pageId, name: item.value.title } as const;
    case undefined:
      throw new Error('本机目录未返回目录项。');
  }
}

export function registerFolderList(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'folder_list',
    {
      title: '浏览作品文件夹',
      description:
        '查看当前账号的一层文件夹和可见白板。includeHtmlPages=true 时也返回独立 HTML 页。省略 folderId 从根目录开始。默认每页 10 条，最多 20 条。续页保留查询条件并使用 nextOffset。白板用 artifact_read 读取，HTML 页用 html_page_read 读取。',
      inputSchema: folderListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ folderId, pageSize = 10, offset, includeHtmlPages }, { signal }) => {
      try {
        const { path, items, nextOffset } = await callModelRpc(
          options,
          BoardCatalogService.method.listFolder,
          { folderId, pageSize, offset, includeHtmlPages },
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
