import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { DocumentService } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from '../artifact-tool-input.js';
import { BridgeError, invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';
import { listArtifacts } from './artifact-list.js';

const searchTool = 'studio_mentions';
const workUri = 'studio://works/';
const resourceType = 'text/plain';
const resourceNotFound = -32002;
const mentionKind = z.enum(['document', 'workbook']);
const querySchema = z.strictObject({ query: z.string().trim().max(512) });
const referenceSchema = z.object({
  kind: mentionKind,
  id: artifactIdentifier,
  revision: artifactVersion,
});

export const composerMentions = { searchTool };

type MentionKind = z.infer<typeof mentionKind>;
type ArtifactPage = Awaited<ReturnType<typeof listArtifacts>>;
type WorkSummary = NonNullable<ArtifactPage['artifacts'][number]>;

function readInstructions(kind: MentionKind, id: string, revision: string) {
  const identity = { [kind === 'document' ? 'documentId' : 'workbookId']: id, revision };
  const locator = JSON.stringify(identity);

  if (kind === 'document') {
    return `Studio II 文档。用 artifact_context(${locator}) 获取章节和任务目录，再按用户指定的段落、章节或任务读取 Markdown。`;
  }

  return `Studio II 工作簿。用 workbook_read(${JSON.stringify({ action: 'info', ...identity })}) 确认工作表 ID，再用 artifact_context 指定工作簿、版次、工作表及 A1 范围读取用户要求的数据。`;
}

async function referenceExists(
  kind: MentionKind,
  id: string,
  revision: bigint,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  if (kind === 'document') {
    const { document } = await callModelRpc(
      options,
      DocumentService.method.readDocument,
      { documentId: id, revision },
      signal,
    );

    return document?.revision === revision;
  }

  const { workbook } = await callModelRpc(
    options,
    WorkbookService.method.getWorkbook,
    { workbookId: id, revision },
    signal,
  );

  return workbook?.revision === revision;
}

async function readReference(
  uri: URL,
  variables: Record<string, string | string[]>,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const { kind, id, revision } = readReferenceIdentity(variables);
  try {
    if (!(await referenceExists(kind, id, revision, options, signal))) {
      throw new McpError(resourceNotFound, '找不到所引用的作品或保存版次。');
    }
  } catch (error) {
    if (error instanceof BridgeError && error.code === 'NOT_FOUND') {
      throw new McpError(resourceNotFound, '找不到所引用的作品或保存版次。');
    }
    if (error instanceof BridgeError && error.code === 'FORBIDDEN') {
      throw new Error('当前身份无权读取所引用的作品。', { cause: error });
    }

    throw error;
  }

  return {
    contents: [
      {
        uri: uri.toString(),
        mimeType: resourceType,
        text: readInstructions(kind, id, String(revision)),
      },
    ],
  };
}

function readReferenceIdentity(variables: Record<string, string | string[]>) {
  try {
    const reference = referenceSchema.parse({
      ...variables,
      id: typeof variables.id === 'string' ? decodeURIComponent(variables.id) : variables.id,
    });

    const revision = modelVersion(reference.revision);
    if (revision !== undefined) {
      return { ...reference, revision };
    }
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof URIError || error instanceof BridgeError) {
      throw new McpError(ErrorCode.InvalidParams, '作品引用中的类型、标识或版次无效。');
    }

    throw error;
  }

  throw new McpError(ErrorCode.InvalidParams, '作品引用缺少保存版次。');
}

async function findProject(project: string, options: ModelToolOptions, signal: AbortSignal) {
  const matches = new Set<string>();
  let offset: number | undefined;
  do {
    const page = await callModelRpc(
      options,
      BoardCatalogService.method.listProjects,
      { pageSize: 100, offset },
      signal,
    );

    for (const item of page.projects) {
      if (item.projectId === project) {
        return item.projectId;
      }

      if (item.name === project) {
        matches.add(item.projectId);
      }
    }
    offset = page.nextOffset;
  } while (offset !== undefined);

  if (matches.size > 1) {
    throw invalidArgument('有多个同名项目，请用项目 ID 指定范围。');
  }

  return matches.values().next().value;
}

function scopeQuery(query: string) {
  const separator = ' / ';
  const split = query.indexOf(separator);
  if (split < 0) {
    return { title: query };
  }

  return {
    project: query.slice(0, split).trim(),
    title: query.slice(split + separator.length).trim(),
  };
}

async function folderPath(item: WorkSummary, options: ModelToolOptions, signal: AbortSignal) {
  if (!item.folderId || item.folderId === item.projectId) {
    return [];
  }

  const { path } = await callModelRpc(
    options,
    BoardCatalogService.method.listFolder,
    { folderId: item.folderId, projectId: item.projectId, pageSize: 1 },
    signal,
  );

  return path.filter((folder) => folder.folderId !== item.projectId).map((folder) => folder.name);
}

async function mentionCandidate(item: WorkSummary, options: ModelToolOptions, signal: AbortSignal) {
  const checked = referenceSchema.safeParse({ ...item, kind: item.type });
  if (!checked.success) {
    return undefined;
  }

  const { kind, id, revision } = checked.data;
  const location = [
    item.projectName ?? item.projectId ?? '未归属',
    ...(await folderPath(item, options, signal)),
  ];
  const kindLabel = kind === 'document' ? '文档' : '工作簿';
  return {
    type: 'resource_link' as const,
    name: `${item.title} · ${kindLabel} · ${location.join(' / ')}`,
    uri: `${workUri}${kind}/${encodeURIComponent(id)}/${revision}`,
    mimeType: resourceType,
    description: readInstructions(kind, id, String(revision)),
  };
}

type MentionCandidate = NonNullable<Awaited<ReturnType<typeof mentionCandidate>>>;

function distinguishTitles(candidates: MentionCandidate[]) {
  const labels = new Map<string, number>();
  for (const { name } of candidates) {
    labels.set(name, (labels.get(name) ?? 0) + 1);
  }

  return candidates.map((candidate) => {
    if (labels.get(candidate.name) === 1) {
      return candidate;
    }

    const id = new URL(candidate.uri).pathname.split('/')[2];
    return { ...candidate, name: `${candidate.name} · ${id}` };
  });
}

async function searchMentions(query: string, options: ModelToolOptions, signal: AbortSignal) {
  const target = scopeQuery(query);
  const projectId = target.project ? await findProject(target.project, options, signal) : undefined;
  if (target.project && !projectId) {
    return [];
  }

  const { artifacts } = await listArtifacts(
    options,
    { query: target.title, projectId, kinds: ['document', 'workbook'], pageSize: 10 },
    signal,
  );
  const candidates = await Promise.all(
    artifacts
      .filter((item) => item !== undefined)
      .map((item) => mentionCandidate(item, options, signal)),
  );

  return distinguishTitles(candidates.filter((candidate) => candidate !== undefined));
}

export function registerComposerMentions(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    searchTool,
    {
      title: '搜索要附加的 Studio II 作品',
      description: '按标题查找文档和工作簿。可输入「项目名 / 作品名」指定项目。',
      inputSchema: querySchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ['app'] } },
    },
    async ({ query }, { signal }) => {
      try {
        return {
          content: [],
          structuredContent: { items: await searchMentions(query, options, signal) },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );

  server.registerResource(
    'studio_work_reference',
    new ResourceTemplate(workUri + '{kind}/{id}/{revision}', { list: undefined }),
    { mimeType: resourceType, description: '文档或工作簿的保存版本，以及按需读取的方法。' },
    (uri, variables, { signal }) => readReference(uri, variables, options, signal),
  );
}
