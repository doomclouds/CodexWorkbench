import {
  BoardCatalogService,
  CatalogPurposeAction,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';
import { callModelRpc, dataTool, type ModelToolOptions } from '../model-tool.js';
import { describePurpose, describeTag, purposeName, workKindSchema, workKinds } from './project.js';

const tagActions = {
  list: CatalogPurposeAction.LIST,
  create: CatalogPurposeAction.CREATE,
  update: CatalogPurposeAction.UPDATE,
  attach: CatalogPurposeAction.ATTACH,
  detach: CatalogPurposeAction.DETACH,
  preview_retire: CatalogPurposeAction.PREVIEW_RETIRE,
  retire: CatalogPurposeAction.RETIRE,
  undo_retire: CatalogPurposeAction.UNDO_RETIRE,
} as const;

const actions = { ...tagActions, enable: CatalogPurposeAction.ENABLE };

const project = { projectId: artifactIdentifier };
const purpose = { ...project, purposeId: artifactIdentifier };
const tag = { ...project, tagId: artifactIdentifier };
const mutation = { commandId: artifactIdentifier };
const versionedMutation = { ...mutation, expectedVersion: artifactVersion };
const work = { workId: artifactIdentifier, workKind: workKindSchema };
const optionalWork = { workId: work.workId.optional(), workKind: work.workKind.optional() };
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/u);
const optionalEdits = { name: purposeName.optional(), color: color.optional() };

const tagSchema = z.strictObject({
  action: z.enum(Object.keys(tagActions) as (keyof typeof tagActions)[]),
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

const purposeSchema = z.strictObject({
  action: z.enum(['list', 'enable', 'attach', 'detach', 'preview_retire', 'retire', 'undo_retire']),
  ...project,
  purposeId: artifactIdentifier.optional(),
  commandId: artifactIdentifier.optional(),
  name: optionalEdits.name,
  ...optionalWork,
  expectedVersion: artifactVersion.optional(),
});

function associations(target: typeof purpose | typeof tag) {
  return [
    z.strictObject({ action: z.enum(['attach', 'detach']), ...target, ...work, ...mutation }),
    z.strictObject({ action: z.literal('preview_retire'), ...target }),
    z.strictObject({ action: z.enum(['retire', 'undo_retire']), ...target, ...versionedMutation }),
  ] as const;
}

const purposeOperations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), ...project }),
  z.strictObject({ action: z.literal('enable'), ...project, ...mutation, name: purposeName }),
  ...associations(purpose),
]);

const tagOperations = z.discriminatedUnion('action', [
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
  ...associations(tag),
]);

type ManageInput = Omit<z.infer<typeof tagSchema>, 'action' | 'tagId'> & {
  action: keyof typeof actions;
  purposeId?: string;
};

function manage(
  options: ModelToolOptions,
  { action, workKind, expectedVersion, ...fields }: ManageInput,
  signal: AbortSignal,
) {
  return callModelRpc(
    options,
    BoardCatalogService.method.managePurpose,
    {
      ...fields,
      action: actions[action],
      workKind: workKind && workKinds[workKind],
      expectedVersion: modelVersion(expectedVersion),
    },
    signal,
  );
}

export function registerTagManage(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'purpose_manage',
    {
      title: '管理项目内的作品用途',
      description:
        'list 查看项目用途，enable 按名称启用用途，attach 和 detach 只调整单件作品。撤掉整个项目的某一用途时，先用 preview_retire 核对用途及受影响作品数，再用 retire 和返回的用途版本停用。undo_retire 恢复该次停用的关联。写入重试沿用相同 commandId。',
      inputSchema: purposeSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    dataTool(options, async (input, signal) => {
      if (!purposeOperations.safeParse(input).success) {
        throw invalidArgument('请按用途操作填写作品、用途和版本参数，写入时须提供 commandId。');
      }

      const { purposes, purpose: updated, affectedWorks } = await manage(options, input, signal);
      return {
        projectId: input.projectId,
        purposes: purposes.map(describePurpose),
        purpose: updated && describePurpose(updated),
        affectedWorks,
      };
    }),
  );
  server.registerTool(
    'tag_manage',
    {
      title: '管理项目作品标签',
      description:
        'list 查看项目标签。create 按名称新建或复用活跃标签，可同时给一件作品加上标签。update 修改标签名称或颜色。attach 和 detach 调整单件作品。停用前先用 preview_retire 核对影响件数和版本，再用 retire，undo_retire 可撤销这次停用。写入重试使用相同 commandId 和参数。',
      inputSchema: tagSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    dataTool(options, async (input, signal) => {
      if (!tagOperations.safeParse(input).success) {
        throw invalidArgument('请按标签操作填写标签、作品和版本参数。写入须提供 commandId。');
      }

      const { tagId, ...request } = input;
      const { purposes, purpose, affectedWorks, created } = await manage(
        options,
        { ...request, purposeId: tagId },
        signal,
      );

      return {
        projectId: input.projectId,
        tags: purposes.map(describeTag),
        tag: purpose && describeTag(purpose),
        workId: input.workId,
        workKind: input.workKind,
        affectedWorks,
        created,
      };
    }),
  );
}
