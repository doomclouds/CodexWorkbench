import {
  BoardCatalogService,
  BoardSortOrder,
  CatalogTagMatch,
  type BoardSummary,
  type CatalogDocumentSummary,
  type CatalogHtmlPageSummary,
  type CatalogWorkbookSummary,
  type CatalogWorkItem,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BridgeError, invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';

import { artifactIdentifier } from '../artifact-tool-input.js';
import { describePurpose, describeTag, workKindSchema, workKinds } from './project.js';

const maxResponseBytes = 16 * 1024;
const defaultPageSize = 10;
const generatedTagIdBytes = 32;
const maxPurposesPerWork = Math.floor(maxResponseBytes / generatedTagIdBytes);
const previewPurposesPerWork = 5;
const pageSize = z.number().int().min(1).max(20).optional();
const tagFilterSchema = z
  .union([
    z.strictObject({
      ids: z.array(artifactIdentifier).min(1),
      match: z.enum(['all', 'any']),
    }),
    z.strictObject({ untaggedOnly: z.literal(true) }),
  ])
  .describe('项目内标签筛选。传 ids 和 match，或仅传 untaggedOnly:true。须指定 projectId。');

export const artifactListSchema = z.strictObject({
  query: z.string().max(512).optional(),
  trashed: z.boolean().optional(),
  pinned: z.boolean().optional(),
  includeHtmlPages: z.boolean().optional(),
  includeDocuments: z.boolean().optional(),
  projectId: artifactIdentifier.optional(),
  unassignedOnly: z.boolean().optional(),
  purposeIds: z.array(artifactIdentifier).min(1).optional(),
  tagFilter: tagFilterSchema.optional(),
  kinds: z.array(workKindSchema).min(1).optional(),
  sort: z.enum(['recent', 'title']).optional(),
  cursor: z.string().min(1).max(4096).optional(),
  offset: z.number().int().min(0).max(0xff_ff_ff_ff).optional(),
  limit: pageSize,
  pageSize,
});

type ArtifactListInput = z.infer<typeof artifactListSchema>;

function describeArtifact(board: BoardSummary | undefined, trashedAtMillis?: bigint) {
  if (!board) {
    throw new BridgeError('UNAVAILABLE', '本机目录未返回白板摘要。');
  }

  const { boardId, title, pinned, canManage, entryVersion, previewRevision, updatedAtMillis } =
    board;

  return {
    id: boardId,
    folderId: board.folderId,
    projectId: board.projectId,
    projectName: board.projectName,
    ...(board.projectId && {
      purposes: board.purposes.map(describePurpose),
      tags: board.purposes.map(describeTag),
      nextTagOffset: board.nextTagOffset,
    }),
    type: 'whiteboard',
    title,
    pinned,
    canManage,
    entryVersion: entryVersion?.toString(),
    revision: previewRevision?.toString(),
    updatedAt:
      updatedAtMillis === undefined ? undefined : new Date(Number(updatedAtMillis)).toISOString(),
    trashedAt:
      trashedAtMillis === undefined ? undefined : new Date(Number(trashedAtMillis)).toISOString(),
  };
}

function describeStandalone(
  work: CatalogHtmlPageSummary | CatalogWorkbookSummary | CatalogDocumentSummary,
  trashedAtMillis?: bigint,
) {
  const { title, pinned, canManage, entryVersion, updatedAtMillis, folderId } = work;
  return {
    projectId: work.projectId,
    projectName: work.projectName,
    ...(work.projectId && {
      purposes: work.purposes.map(describePurpose),
      tags: work.purposes.map(describeTag),
      nextTagOffset: work.nextTagOffset,
    }),
    title,
    pinned,
    canManage,
    entryVersion: entryVersion?.toString(),
    folderId,
    updatedAt:
      updatedAtMillis === undefined ? undefined : new Date(Number(updatedAtMillis)).toISOString(),
    trashedAt:
      trashedAtMillis === undefined ? undefined : new Date(Number(trashedAtMillis)).toISOString(),
  };
}

export function describeHtmlPage(page: CatalogHtmlPageSummary, trashedAtMillis?: bigint) {
  return { id: page.pageId, type: 'html-page', ...describeStandalone(page, trashedAtMillis) };
}

function describeWorkbook(workbook: CatalogWorkbookSummary, trashedAtMillis?: bigint) {
  return {
    id: workbook.workbookId,
    type: 'workbook',
    revision: workbook.headRevision?.toString(),
    ...describeStandalone(workbook, trashedAtMillis),
  };
}

export function describeDocument(document: CatalogDocumentSummary, trashedAtMillis?: bigint) {
  return {
    id: document.documentId,
    type: 'document',
    revision: document.headRevision?.toString(),
    ...describeStandalone(document, trashedAtMillis),
  };
}

function describeWork({ item, trashedAtMillis }: CatalogWorkItem) {
  switch (item.case) {
    case 'board':
      return describeArtifact(item.value, trashedAtMillis);
    case 'htmlPage':
      return describeHtmlPage(item.value, trashedAtMillis);
    case 'workbook':
      return describeWorkbook(item.value, trashedAtMillis);
    case 'document':
      return describeDocument(item.value, trashedAtMillis);
    case undefined:
      throw new BridgeError('UNAVAILABLE', '本机目录未返回作品摘要。');
  }
}

async function fetchArtifacts(
  options: ModelToolOptions,
  input: ArtifactListInput,
  pageSize: number,
  purposeLimit: number,
  signal: AbortSignal,
) {
  const request = {
    query: input.query ?? '',
    pinnedOnly: input.pinned ?? false,
    order: input.sort === 'title' ? BoardSortOrder.TITLE : BoardSortOrder.RECENT,
    pageSize,
    cursor: input.cursor,
    offset: input.offset,
    maxPurposesPerWork: purposeLimit,
  };
  const { listBoards, listTrashedBoards, listWorks } = BoardCatalogService.method;
  const scoped = input.projectId || input.unassignedOnly;
  const { tagFilter } = input;
  const includeExtraKinds = input.includeHtmlPages || input.includeDocuments;
  if (includeExtraKinds || scoped || input.kinds) {
    const { items, nextCursor } = await callModelRpc(
      options,
      listWorks,
      {
        ...request,
        trashed: input.trashed ?? false,
        projectId: input.projectId,
        unassignedOnly: input.unassignedOnly,
        includeWorkbooks: Boolean(scoped),
        includeDocuments: input.includeDocuments ?? false,
        purposeIds: input.purposeIds,
        tagFilter:
          tagFilter && 'ids' in tagFilter
            ? {
                ids: tagFilter.ids,
                match: tagFilter.match === 'all' ? CatalogTagMatch.ALL : CatalogTagMatch.ANY,
              }
            : tagFilter,
        kinds: catalogKinds(input, Boolean(scoped)),
      },
      signal,
      maxResponseBytes,
    );

    return { artifacts: items.map(describeWork), nextCursor };
  }
  if (input.trashed) {
    const { boards, nextCursor } = await callModelRpc(
      options,
      listTrashedBoards,
      request,
      signal,
      maxResponseBytes,
    );

    return {
      artifacts: boards.map(({ board, trashedAtMillis }) =>
        describeArtifact(board, trashedAtMillis),
      ),
      nextCursor,
    };
  }

  const { boards, nextCursor } = await callModelRpc(
    options,
    listBoards,
    request,
    signal,
    maxResponseBytes,
  );

  return { artifacts: boards.map((board) => describeArtifact(board)), nextCursor };
}

function catalogKinds(
  { kinds, includeHtmlPages, includeDocuments }: ArtifactListInput,
  scoped: boolean,
) {
  if (kinds) {
    return kinds.map((kind) => workKinds[kind]);
  }
  if (scoped && includeHtmlPages !== false) {
    return [];
  }

  return [
    workKinds.whiteboard,
    ...(includeHtmlPages !== false ? [workKinds['html-page']] : []),
    ...(includeDocuments ? [workKinds.document] : []),
  ];
}

async function fetchFittingPage(
  options: ModelToolOptions,
  input: ArtifactListInput,
  signal: AbortSignal,
) {
  for (let size = input.pageSize ?? input.limit ?? defaultPageSize; ; size = Math.ceil(size / 2)) {
    try {
      return await fetchArtifacts(options, input, size, maxPurposesPerWork, signal);
    } catch (error) {
      if (!(error instanceof BridgeError) || error.code !== 'TOO_LARGE') {
        throw error;
      }
      if (size === 1) {
        return fetchArtifacts(options, input, 1, previewPurposesPerWork, signal);
      }
    }
  }
}

export async function listArtifacts(
  options: ModelToolOptions,
  input: ArtifactListInput,
  signal: AbortSignal,
) {
  const { cursor, offset, pageSize, limit } = input;
  if (input.purposeIds && !input.projectId) {
    throw invalidArgument('按用途筛选时请指定用途所属的项目。');
  }
  if (input.tagFilter && (!input.projectId || input.purposeIds)) {
    throw invalidArgument('按标签筛选时须指定 projectId，并只使用 tagFilter。');
  }
  if (input.projectId && input.unassignedOnly) {
    throw invalidArgument('已指定项目和未归属范围不能同时使用。');
  }
  if (input.kinds?.includes('html-page') && input.includeHtmlPages === false) {
    throw invalidArgument('作品形式与 includeHtmlPages 不一致。');
  }
  if (cursor !== undefined && offset !== undefined) {
    throw invalidArgument('游标 cursor 和偏移 offset 只能使用其中一个。');
  }
  if (pageSize !== undefined && limit !== undefined && pageSize !== limit) {
    throw invalidArgument('pageSize 与 limit 同时提供时必须相等。');
  }

  const result = await fetchFittingPage(options, input, signal);
  if (cursor !== undefined) {
    return result;
  }

  const start = offset ?? 0;

  return {
    ...result,
    offset: start,
    nextOffset: result.nextCursor === undefined ? undefined : start + result.artifacts.length,
  };
}

const artifactTagListSchema = z.strictObject({
  projectId: artifactIdentifier,
  workKind: workKindSchema,
  workId: artifactIdentifier,
  pageSize,
  offset: z.number().int().min(0).max(0xff_ff_ff_ff).optional(),
});

export function registerArtifactTagList(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'artifact_tag_list',
    {
      title: '读取作品标签',
      description:
        '按作品读取当前启用的标签。使用 artifact_list 返回的 projectId、type 和 id 作为 projectId、workKind 和 workId。默认从首个标签开始，每页 10 个，最多 20 个。使用 nextOffset 续页，也可从作品摘要的 nextTagOffset 继续读。',
      inputSchema: artifactTagListSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ projectId, workKind, workId, pageSize = defaultPageSize, offset }, { signal }) => {
      try {
        const { tags, nextOffset } = await callModelRpc(
          options,
          BoardCatalogService.method.listWorkTags,
          { projectId, workKind: workKinds[workKind], workId, pageSize, offset },
          signal,
          maxResponseBytes,
        );

        return {
          content: [],
          structuredContent: {
            ok: true,
            data: { tags: tags.map(describeTag), purposes: tags.map(describePurpose), nextOffset },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
