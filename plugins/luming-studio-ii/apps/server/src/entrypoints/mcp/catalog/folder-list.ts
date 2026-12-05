import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BoardCatalogService,
  type CatalogFolder,
  type CatalogFolderItem,
  type DeletedCatalogFolder,
  type FolderContentCounts,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { z } from 'zod';
import { artifactIdentifier } from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';

export const folderIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);

const folderListSchema = z.strictObject({
  folderId: folderIdSchema.optional(),
  pageSize: z.number().int().min(1).max(20).optional(),
  offset: z.number().int().min(0).max(0xff_ff_ff_ff).optional(),
  cursor: z.string().min(1).max(4096).optional(),
  includeHtmlPages: z.boolean().optional(),
  projectId: artifactIdentifier.optional(),
  trashed: z.boolean().optional(),
});

export function describeFolder({ folderId, name, projectId }: CatalogFolder) {
  return { type: 'folder', id: folderId, name, projectId } as const;
}

export function describeCounts({ folders, boards, htmlPages }: FolderContentCounts) {
  return { folders, boards, htmlPages };
}

export function describeBatch({
  batchId,
  folder,
  recursive,
  parentFolderId,
  counts,
  trashedAtMillis,
  originalProjectId,
  originalProjectName,
  originalPath,
}: DeletedCatalogFolder) {
  return {
    batchId,
    folder: folder && describeFolder(folder),
    recursive,
    parentFolderId: parentFolderId ?? null,
    counts: counts && describeCounts(counts),
    trashedAtMillis: trashedAtMillis.toString(),
    originalProjectId,
    originalProjectName,
    originalPath: originalPath.map(describeFolder),
  };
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
        '查看一层文件夹。projectId 限定项目，并默认包含两种作品。includeHtmlPages=true 时也返回独立 HTML 页。省略 folderId 从根目录开始，使用 nextOffset 续页。trashed=true 列出文件夹回收批次，返回原项目、原路径和移入回收站的时间，使用 nextCursor 续页，续页时保留 projectId。默认每页 10 条，最多 20 条。白板用 artifact_read 读取，HTML 页用 html_page_read 读取。',
      inputSchema: folderListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (
      { folderId, pageSize = 10, offset, cursor, includeHtmlPages, projectId, trashed },
      { signal },
    ) => {
      try {
        if (trashed) {
          if (folderId || includeHtmlPages !== undefined) {
            throw invalidArgument(
              '文件夹回收批次按项目列出，请省略 folderId 和 includeHtmlPages。',
            );
          }
          if (cursor !== undefined && offset !== undefined) {
            throw invalidArgument('游标 cursor 和偏移 offset 只能使用其中一个。');
          }

          const { batches, nextOffset, nextCursor } = await callModelRpc(
            options,
            BoardCatalogService.method.listDeletedFolders,
            { projectId, pageSize, offset, cursor },
            signal,
          );

          return {
            content: [],
            structuredContent: {
              ok: true,
              data: { batches: batches.map(describeBatch), nextOffset, nextCursor },
            },
          };
        }
        if (cursor !== undefined) {
          throw invalidArgument('cursor 用于读取文件夹回收批次。普通文件夹列表使用 offset。');
        }

        const { path, items, nextOffset } = await callModelRpc(
          options,
          BoardCatalogService.method.listFolder,
          {
            folderId,
            projectId,
            pageSize,
            offset,
            includeHtmlPages: includeHtmlPages ?? Boolean(projectId),
          },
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
