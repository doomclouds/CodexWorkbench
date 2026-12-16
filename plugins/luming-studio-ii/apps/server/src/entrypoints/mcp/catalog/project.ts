import {
  BoardCatalogService,
  CatalogWorkKind,
  type CatalogHostProjectRef,
  type CatalogProject,
  type CatalogPurpose,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { artifactIdentifier } from '../artifact-tool-input.js';
import { dataTool, parseOperation, type ModelToolOptions } from '../model-tool.js';
import { toolInput } from '../tool-input.js';

const withoutControlCharacters = /^[^\p{Cc}]*$/u;
const hostIdentity = z
  .string()
  .min(1)
  .max(256)
  .refine((value) => withoutControlCharacters.test(value) && /\S/u.test(value));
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
        'list 浏览项目。resolve 按 Studio projectId 或当前聊天已确认的 hostRef 查归属。未建档返回 unbound，宿主信息变化时返回 hostMetadataChanged。',
      inputSchema: toolInput(inputSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    dataTool(options, async (input, client) => {
      const request = parseOperation(
        operations,
        input,
        '查询项目时请指定 Studio 项目 ID 或已确认的宿主项目。',
      );

      if (request.action === 'list') {
        const { projects, nextOffset } = await client.rpc(BoardCatalogService.method.listProjects, {
          includeArchived: request.includeArchived,
          pageSize: request.pageSize ?? 10,
          offset: request.offset,
        });

        return { projects: projects.map(describeProject), nextOffset };
      }
      const { project, purposes, hostMetadataChanged } = await client.rpc(
        BoardCatalogService.method.resolveProject,
        { projectId: request.projectId, hostRef: request.hostRef },
      );
      const binding = project?.archived ? 'archived' : 'bound';
      return {
        status: project ? binding : 'unbound',
        project: project && describeProject(project),
        purposes: purposes.map(describePurpose),
        ...(hostMetadataChanged !== undefined && { hostMetadataChanged }),
      };
    }),
  );

  server.registerTool(
    'project_sync',
    {
      title: '同步已建档的宿主项目',
      description:
        '用已核实的 hostRef 更新已绑定项目名称和路径。省略 path 保留原路径，作品归属不变。',
      inputSchema: toolInput(z.strictObject({ hostRef: hostReference })),
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    dataTool(options, async ({ hostRef }, client) => {
      const { project } = await client.rpc(BoardCatalogService.method.syncProject, { hostRef });

      return { project: project && describeProject(project) };
    }),
  );
}
