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
  includeWorkbooks: z.boolean().optional(),
  includeDocuments: z.boolean().optional(),
  projectId: artifactIdentifier.optional(),
  trashed: z.boolean().optional(),
});

export function describeFolder({ folderId, name, projectId }: CatalogFolder) {
  return { type: 'folder', id: folderId, name, projectId } as const;
}

export function describeCounts({
  folders,
  boards,
  htmlPages,
  workbooks,
  documents,
}: FolderContentCounts) {
  return { folders, boards, htmlPages, workbooks, ...(documents !== undefined && { documents }) };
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
    case 'workbook':
      return { type: 'workbook', id: item.value.workbookId, name: item.value.title } as const;
    case 'document':
      return { type: 'document', id: item.value.documentId, name: item.value.title } as const;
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
        '查看一层文件夹。指定 projectId 会列出项目内的白板、HTML 页面、工作簿和文档。浏览未归属项目的目录时，可用 includeHtmlPages、includeWorkbooks 或 includeDocuments 加入对应作品。省略 folderId 从根目录开始，使用 nextOffset 续页。trashed=true 时按项目列出文件夹回收批次，使用 nextCursor 续页。默认每页 10 条，最多 20 条。',
      inputSchema: folderListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (
      {
        folderId,
        pageSize = 10,
        offset,
        cursor,
        includeHtmlPages,
        includeWorkbooks,
        includeDocuments,
        projectId,
        trashed,
      },
      { signal },
    ) => {
      try {
        if (trashed) {
          const filters = [includeHtmlPages, includeWorkbooks, includeDocuments];
          if (folderId || filters.some((value) => value !== undefined)) {
            throw invalidArgument('文件夹回收批次按项目列出，请省略目录 ID 和单项作品筛选参数。');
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
            includeWorkbooks: includeWorkbooks ?? Boolean(projectId),
            includeDocuments: includeDocuments ?? Boolean(projectId),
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
