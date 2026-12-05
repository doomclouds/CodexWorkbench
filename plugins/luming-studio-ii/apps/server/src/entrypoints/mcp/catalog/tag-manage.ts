import {
  BoardCatalogService,
  CatalogPurposeAction,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';
import { describeTag, purposeName, workKindSchema, workKinds } from './project.js';

const actions = {
  list: CatalogPurposeAction.LIST,
  create: CatalogPurposeAction.CREATE,
  update: CatalogPurposeAction.UPDATE,
  attach: CatalogPurposeAction.ATTACH,
  detach: CatalogPurposeAction.DETACH,
  preview_retire: CatalogPurposeAction.PREVIEW_RETIRE,
  retire: CatalogPurposeAction.RETIRE,
  undo_retire: CatalogPurposeAction.UNDO_RETIRE,
} as const;

const project = { projectId: artifactIdentifier };
const tag = { ...project, tagId: artifactIdentifier };
const mutation = { commandId: artifactIdentifier };
const versionedMutation = { ...mutation, expectedVersion: artifactVersion };
const work = { workId: artifactIdentifier, workKind: workKindSchema };
const optionalWork = { workId: work.workId.optional(), workKind: work.workKind.optional() };
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/u);
const optionalEdits = { name: purposeName.optional(), color: color.optional() };

const inputSchema = z.strictObject({
  action: z.enum(Object.keys(actions) as (keyof typeof actions)[]),
  ...project,
  tagId: tag.tagId.optional().describe('本项目的标签 ID。除 list 和 create 外必填。'),
  commandId: mutation.commandId.optional().describe('写入必填。重试使用相同 ID 和参数。'),
  name: optionalEdits.name.describe('create 必填。update 可改名。'),
  color: optionalEdits.color.describe('create 或 update 使用的颜色，格式为 #RRGGBB。'),
  workId: optionalWork.workId.describe('作品 ID。attach 和 detach 必填，create 可指定。'),
  workKind: optionalWork.workKind.describe('作品形式。与 workId 同时提供。'),
  expectedVersion: versionedMutation.expectedVersion
    .optional()
    .describe('update、retire 或 undo_retire 必填，使用标签当前 version。'),
});

const operations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), ...project }),
  z
    .strictObject({
      action: z.literal('create'),
      ...project,
      ...mutation,
      name: purposeName,
      color: optionalEdits.color,
      ...optionalWork,
    })
    .refine(({ workId, workKind }) => (workId === undefined) === (workKind === undefined)),
  z
    .strictObject({
      action: z.literal('update'),
      ...tag,
      ...versionedMutation,
      ...optionalEdits,
    })
    .refine(({ name, color }) => name !== undefined || color !== undefined),
  z.strictObject({ action: z.enum(['attach', 'detach']), ...tag, ...work, ...mutation }),
  z.strictObject({ action: z.literal('preview_retire'), ...tag }),
  z.strictObject({ action: z.enum(['retire', 'undo_retire']), ...tag, ...versionedMutation }),
]);

export function registerTagManage(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'tag_manage',
    {
      title: '管理项目作品标签',
      description:
        'list 查看项目标签。create 按名称新建或复用活跃标签，可同时给一件作品加上标签。update 修改标签名称或颜色。attach 和 detach 调整单件作品。停用前先用 preview_retire 核对影响件数和版本，再用 retire，undo_retire 可撤销这次停用。写入重试使用相同 commandId 和参数。',
      inputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        if (!operations.safeParse(input).success) {
          throw invalidArgument('请按标签操作填写标签、作品和版本参数。写入须提供 commandId。');
        }

        const { purposes, purpose, affectedWorks, created } = await callModelRpc(
          options,
          BoardCatalogService.method.managePurpose,
          {
            action: actions[input.action],
            projectId: input.projectId,
            commandId: input.commandId,
            purposeId: input.tagId,
            name: input.name,
            color: input.color,
            workId: input.workId,
            workKind: input.workKind && workKinds[input.workKind],
            expectedVersion: modelVersion(input.expectedVersion),
          },
          signal,
        );

        return {
          content: [],
          structuredContent: {
            ok: true,
            data: {
              projectId: input.projectId,
              tags: purposes.map(describeTag),
              tag: purpose && describeTag(purpose),
              workId: input.workId,
              workKind: input.workKind,
              affectedWorks,
              created,
            },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
