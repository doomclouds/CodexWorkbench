import {
  BoardCatalogService,
  CatalogPurposeAction,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from '../artifact-tool-input.js';
import { invalidArgument } from '../errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from '../model-tool.js';
import { describePurpose, purposeName, workKindSchema, workKinds } from './project.js';

const project = { projectId: artifactIdentifier };
const purpose = { ...project, purposeId: artifactIdentifier };
const mutation = { commandId: artifactIdentifier };
const operations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), ...project }),
  z.strictObject({ action: z.literal('enable'), ...project, ...mutation, name: purposeName }),
  z.strictObject({
    action: z.enum(['attach', 'detach']),
    ...purpose,
    ...mutation,
    workId: artifactIdentifier,
    workKind: workKindSchema,
  }),
  z.strictObject({ action: z.literal('preview_retire'), ...purpose }),
  z.strictObject({
    action: z.enum(['retire', 'undo_retire']),
    ...purpose,
    ...mutation,
    expectedVersion: artifactVersion,
  }),
]);

const actions = {
  list: CatalogPurposeAction.LIST,
  enable: CatalogPurposeAction.ENABLE,
  attach: CatalogPurposeAction.ATTACH,
  detach: CatalogPurposeAction.DETACH,
  preview_retire: CatalogPurposeAction.PREVIEW_RETIRE,
  retire: CatalogPurposeAction.RETIRE,
  undo_retire: CatalogPurposeAction.UNDO_RETIRE,
};

const inputSchema = z.strictObject({
  action: z.enum(['list', 'enable', 'attach', 'detach', 'preview_retire', 'retire', 'undo_retire']),
  ...project,
  purposeId: artifactIdentifier.optional(),
  commandId: artifactIdentifier.optional(),
  name: purposeName.optional(),
  workId: artifactIdentifier.optional(),
  workKind: workKindSchema.optional(),
  expectedVersion: artifactVersion.optional(),
});

export function registerPurposeManage(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'purpose_manage',
    {
      title: '管理项目内的作品用途',
      description:
        'list 查看项目用途，enable 按名称启用用途，attach 和 detach 只调整单件作品。撤掉整个项目的某一用途时，先用 preview_retire 核对用途及受影响作品数，再用 retire 和返回的用途版本停用。undo_retire 恢复该次停用的关联。写入重试沿用相同 commandId。',
      inputSchema,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        if (!operations.safeParse(input).success) {
          throw invalidArgument('请按用途操作填写作品、用途和版本参数，写入时须提供 commandId。');
        }

        const {
          purposes,
          purpose: updated,
          affectedWorks,
        } = await callModelRpc(
          options,
          BoardCatalogService.method.managePurpose,
          {
            action: actions[input.action],
            projectId: input.projectId,
            commandId: input.commandId,
            purposeId: input.purposeId,
            name: input.name,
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
              purposes: purposes.map(describePurpose),
              purpose: updated && describePurpose(updated),
              affectedWorks,
            },
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
