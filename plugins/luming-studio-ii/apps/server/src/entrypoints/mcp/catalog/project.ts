import {
  BoardCatalogService,
  CatalogWorkKind,
  type CatalogHostProjectRef,
  type CatalogProject,
  type CatalogPurpose,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { artifactIdentifier } from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';

const withoutControlCharacters = /^[^\p{Cc}]*$/u;
const hostIdentity = z.string().min(1).max(256).regex(withoutControlCharacters).regex(/\S/u);
export const purposeName = z.string().trim().min(1).max(200).regex(withoutControlCharacters);
export const hostReference = z.strictObject({
  hostId: hostIdentity,
  projectId: hostIdentity,
  label: hostIdentity,
  path: z.string().max(4096).regex(withoutControlCharacters).optional(),
});

export const projectCreateFields = {
  projectId: artifactIdentifier.optional(),
  hostRef: hostReference.optional(),
  purposeNames: z.array(purposeName).optional(),
  tagIds: z.array(artifactIdentifier).optional().describe('已有项目内已启用的标签 ID。'),
};

export const workKindSchema = z.enum(['whiteboard', 'html-page', 'workbook', 'document']);
export const workKinds = {
  whiteboard: CatalogWorkKind.WHITEBOARD,
  'html-page': CatalogWorkKind.HTML_PAGE,
  workbook: CatalogWorkKind.WORKBOOK,
  document: CatalogWorkKind.DOCUMENT,
} as const;

export function describePurpose({ purposeId, name, retired, version }: CatalogPurpose) {
  return { purposeId, name, retired, version: version.toString() };
}

export function describeTag({
  purposeId,
  name,
  retired,
  version,
  color,
  affectedWorks,
}: CatalogPurpose) {
  return {
    tagId: purposeId,
    name,
    retired,
    version: version.toString(),
    color,
    ...(affectedWorks !== undefined && { affectedWorks }),
  };
}

function describeHost({ hostId, projectId, label, path }: CatalogHostProjectRef) {
  return { hostId, projectId, label, path };
}

function describeProject({ projectId, name, hostRef, archived }: CatalogProject) {
  return { projectId, name, archived, hostRef: hostRef && describeHost(hostRef) };
}

const projectPage = {
  includeArchived: z.boolean().optional(),
  pageSize: z.number().int().min(1).max(20).optional(),
  offset: z.number().int().min(0).max(0xff_ff_ff_ff).optional(),
};
const projectIdentity = {
  projectId: artifactIdentifier.optional(),
  hostRef: hostReference.optional(),
};
const inputSchema = z.strictObject({
  action: z.enum(['list', 'resolve']),
  ...projectPage,
  ...projectIdentity,
});
const operations = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('list'),
    ...projectPage,
  }),
  z
    .strictObject({
      action: z.literal('resolve'),
      ...projectIdentity,
    })
    .refine((input) => Boolean(input.projectId) !== Boolean(input.hostRef), {
      message: '请指定 Studio 项目 ID 或已确认的宿主项目。',
    }),
]);

export function registerProjectCatalog(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'project_catalog',
    {
      title: '查找作品库项目',
      description:
        'list 浏览已建档项目，可用 includeArchived 查看归档项。resolve 按 Studio 项目 ID 或当前聊天已确认的宿主引用查项目和用途。未建档时返回 unbound。hostMetadataChanged 为 true 时，可用 project_sync 更新已建档项目的名称和路径。',
      inputSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        const operation = operations.safeParse(input);
        if (!operation.success) {
          throw invalidArgument('查询项目时请指定 Studio 项目 ID 或已确认的宿主项目。');
        }

        const request = operation.data;
        if (request.action === 'list') {
          const { projects, nextOffset } = await callModelRpc(
            options,
            BoardCatalogService.method.listProjects,
            {
              includeArchived: request.includeArchived,
              pageSize: request.pageSize ?? 10,
              offset: request.offset,
            },
            signal,
          );

          return {
            content: [],
            structuredContent: {
              ok: true,
              data: { projects: projects.map(describeProject), nextOffset },
            },
          };
        }
        const { project, purposes, hostMetadataChanged } = await callModelRpc(
          options,
          BoardCatalogService.method.resolveProject,
          { projectId: request.projectId, hostRef: request.hostRef },
          signal,
        );
        const binding = project?.archived ? 'archived' : 'bound';
        return {
          content: [],
          structuredContent: {
            ok: true,
            data: {
              status: project ? binding : 'unbound',
              project: project && describeProject(project),
              purposes: purposes.map(describePurpose),
              ...(hostMetadataChanged !== undefined && { hostMetadataChanged }),
            },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );

  server.registerTool(
    'project_sync',
    {
      title: '同步已建档的宿主项目',
      description:
        '使用当前已核对的宿主项目引用，同步已绑定 Studio 项目的名称和路径。保留 Studio 项目 ID 及作品归属。未提供 path 时保留已有路径。',
      inputSchema: z.strictObject({ hostRef: hostReference }),
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ hostRef }, { signal }) => {
      try {
        const { project } = await callModelRpc(
          options,
          BoardCatalogService.method.syncProject,
          { hostRef },
          signal,
        );

        return {
          content: [],
          structuredContent: { ok: true, data: { project: project && describeProject(project) } },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
