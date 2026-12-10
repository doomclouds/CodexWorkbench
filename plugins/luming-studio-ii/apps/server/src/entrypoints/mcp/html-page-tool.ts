import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
  type HtmlPageSnapshot,
  type ManageHtmlPageRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ArtifactReadFailure, readPageForScope, sourcePage } from './artifact-read-page.js';
import { artifactIdentifier, artifactVersion, modelVersion } from './artifact-tool-input.js';
import { describeHtmlPage } from './catalog/artifact-list.js';
import { folderIdSchema } from './catalog/folder-list.js';
import { projectCreateFields } from './catalog/project.js';
import { BridgeError, invalidArgument } from './errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from './model-tool.js';

const cursor = z.string().min(1).max(4096).optional();
const pageSize = z.number().int().min(1).max(20).optional();
const readSchema = z.strictObject({
  action: z.enum(['note', 'source', 'versions']),
  pageId: artifactIdentifier,
  noteId: artifactIdentifier.optional(),
  revision: artifactVersion.optional(),
  cursor,
  beforeRevision: artifactVersion.optional(),
  pageSize,
});
const readOperations = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('note'),
    pageId: artifactIdentifier,
    noteId: artifactIdentifier,
  }),
  z.strictObject({
    action: z.literal('source'),
    pageId: artifactIdentifier,
    revision: artifactVersion.optional(),
    cursor,
  }),
  z.strictObject({
    action: z.literal('versions'),
    pageId: artifactIdentifier,
    beforeRevision: artifactVersion.optional(),
    pageSize,
  }),
]);
const target = { pageId: artifactIdentifier, commandId: artifactIdentifier };
const entryTarget = { ...target, expectedEntryVersion: artifactVersion };
const title = z.string().trim().min(1).max(200);
const source = z
  .string()
  .min(1)
  .max(900 * 1024);
const writeSchema = z.strictObject({
  action: z.enum(['create', 'save', 'rename', 'pin', 'move', 'trash', 'restore', 'purge']),
  commandId: artifactIdentifier,
  pageId: artifactIdentifier.optional(),
  title: title.optional(),
  source: source.optional(),
  ...projectCreateFields,
  folderId: folderIdSchema.optional(),
  expectedRevision: artifactVersion.optional(),
  expectedEntryVersion: artifactVersion.optional(),
  pinned: z.boolean().optional(),
});
const writeOperations = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    commandId: artifactIdentifier,
    title,
    source,
    ...projectCreateFields,
    folderId: folderIdSchema.optional(),
  }),
  z.strictObject({
    action: z.literal('save'),
    ...target,
    expectedRevision: artifactVersion,
    source,
  }),
  z.strictObject({ action: z.literal('rename'), ...entryTarget, title }),
  z.strictObject({ action: z.literal('pin'), ...entryTarget, pinned: z.boolean() }),
  z.strictObject({
    action: z.literal('move'),
    ...entryTarget,
    projectId: artifactIdentifier.optional(),
    folderId: folderIdSchema.optional(),
  }),
  z.strictObject({ action: z.enum(['trash', 'restore', 'purge']), ...entryTarget }),
]);

type ReadInput = z.infer<typeof readOperations>;
type WriteInput = z.infer<typeof writeOperations>;
type ManageInput = Exclude<WriteInput, { readonly action: 'create' | 'save' }>;

const lifecycle = {
  trash: HtmlPageLifecycleAction.TRASH,
  restore: HtmlPageLifecycleAction.RESTORE,
  purge: HtmlPageLifecycleAction.PURGE,
};

function pageRecord(page: HtmlPageSnapshot | undefined) {
  if (page?.entry === undefined || page.revision === undefined) {
    throw new BridgeError('UNAVAILABLE', '本机服务未返回 HTML 页面及其修订。');
  }

  return {
    entry: describeHtmlPage(page.entry),
    revision: page.revision.toString(),
    source: page.source,
  };
}

function operation(
  input: ManageInput,
): MessageInitShape<typeof ManageHtmlPageRequestSchema>['operation'] {
  switch (input.action) {
    case 'rename':
      return { case: 'title', value: input.title };
    case 'pin':
      return { case: 'pinned', value: input.pinned };
    case 'move':
      return { case: 'move', value: { folderId: input.folderId, projectId: input.projectId } };
    case 'trash':
    case 'restore':
    case 'purge':
      return { case: 'lifecycle', value: lifecycle[input.action] };
  }
}

async function readHtmlPage(
  input: Exclude<ReadInput, { action: 'note' }>,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const { getHtmlPage, listHtmlPageRevisions } = HtmlPageService.method;
  if (input.action === 'versions') {
    const { revisions, nextBeforeRevision } = await callModelRpc(
      options,
      listHtmlPageRevisions,
      {
        pageId: input.pageId,
        beforeRevision: modelVersion(input.beforeRevision),
        pageSize: input.pageSize ?? 10,
      },
      signal,
    );

    return {
      revisions: revisions.map(({ revision, updatedAtMillis }) => ({
        revision: revision?.toString(),
        updatedAt: new Date(Number(updatedAtMillis)).toISOString(),
      })),
      nextBeforeRevision: nextBeforeRevision?.toString(),
    };
  }

  const { page } = await callModelRpc(
    options,
    getHtmlPage,
    {
      pageId: input.pageId,
      revision: modelVersion(input.revision),
    },
    signal,
  );
  const record = pageRecord(page);

  return sourcePage(
    record.source,
    'html',
    { page: record.entry, revision: record.revision },
    readPageForScope('html-page:' + input.pageId, record.revision, 32 * 1024, 1, input.cursor),
  );
}

async function writeHtmlPage(input: WriteInput, options: ModelToolOptions, signal: AbortSignal) {
  const { createHtmlPage, saveHtmlPage, manageHtmlPage } = HtmlPageService.method;
  if (input.action === 'create') {
    const { commandId, title, source, folderId, projectId, hostRef, purposeNames, tagIds } = input;
    const { page } = await callModelRpc(
      options,
      createHtmlPage,
      { commandId, title, source, folderId, projectId, hostRef, purposeNames, tagIds },
      signal,
    );
    const record = pageRecord(page);

    return { page: record.entry, revision: record.revision };
  }
  if (input.action === 'save') {
    const { pageId, commandId, expectedRevision, source } = input;
    const { page } = await callModelRpc(
      options,
      saveHtmlPage,
      {
        pageId,
        commandId,
        expectedRevision: modelVersion(expectedRevision),
        source,
      },
      signal,
    );
    const record = pageRecord(page);

    return { page: record.entry, revision: record.revision };
  }

  const { entry } = await callModelRpc(
    options,
    manageHtmlPage,
    {
      pageId: input.pageId,
      commandId: input.commandId,
      expectedEntryVersion: modelVersion(input.expectedEntryVersion),
      operation: operation(input),
    },
    signal,
  );

  if (!entry) {
    throw new BridgeError('UNAVAILABLE', '本机服务未返回 HTML 页面条目。');
  }

  return { page: describeHtmlPage(entry) };
}

export function registerHtmlPageTools(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'html_page_read',
    {
      title: '读取 HTML 页面',
      description:
        '读取当前账号的独立 HTML 作品。source 按修订返回源码，续页用相同 pageId 和修订并传 nextCursor。versions 按 beforeRevision 分页返回修订。旧附件带有 noteId 时，用 note 按 pageId、noteId 读取原版次、选区和页面元素摘录。',
      inputSchema: readSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args, { signal }) => {
      try {
        const operation = readOperations.safeParse(args);
        if (!operation.success) {
          throw invalidArgument('请按 HTML 读取方式填写页 ID、备注或版本参数。');
        }

        const input = operation.data;
        if (input.action === 'note') {
          const { note } = await callModelRpc(
            options,
            HtmlPageService.method.getHtmlPageNote,
            { pageId: input.pageId, noteId: input.noteId },
            signal,
          );

          if (note?.revision === undefined) {
            throw new Error('Missing HTML note revision.');
          }

          const {
            pageId,
            noteId,
            text,
            steps,
            viewportWidth,
            viewportHeight,
            x,
            y,
            width,
            height,
            resolved,
            targets,
          } = note;

          return {
            content: [],
            structuredContent: {
              ok: true,
              data: {
                pageId,
                noteId,
                revision: note.revision.toString(),
                text,
                steps,
                viewportWidth,
                viewportHeight,
                ...(note.scroll && { scroll: { x: note.scroll.x, y: note.scroll.y } }),
                x,
                y,
                width,
                height,
                resolved,
                targets: targets.map(({ nodeId, selector, tag, excerpt }) => ({
                  nodeId,
                  selector,
                  tag,
                  excerpt,
                })),
              },
            },
          };
        }
        return {
          content: [],
          structuredContent: { ok: true, data: await readHtmlPage(input, options, signal) },
        };
      } catch (error) {
        if (error instanceof ArtifactReadFailure) {
          return {
            isError: true,
            content: [{ type: 'text', text: error.message }],
            structuredContent: { ok: false, error: { code: error.code, message: error.message } },
          };
        }

        return modelToolFailure(error, options.onError);
      }
    },
  );
  server.registerTool(
    'html_page_manage',
    {
      title: '管理 HTML 页面',
      description:
        '创建、保存和整理当前账号的独立 HTML 作品。create 按 projectId 或已确认的 hostRef 归入项目，可传 folderId 和项目已有的 tagIds，兼容旧 purposeNames。创建和保存接收 HTML 源码。保存校验 expectedRevision，目录操作校验 expectedEntryVersion。每次写入使用稳定 commandId，重试传相同请求。永久删除只用于已移入回收站且用户确认的页面。',
      inputSchema: writeSchema,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        const operation = writeOperations.safeParse(input);
        if (!operation.success) {
          throw invalidArgument('请按 HTML 写入动作填写内容、目标或版本参数。');
        }

        return {
          content: [],
          structuredContent: {
            ok: true,
            data: await writeHtmlPage(operation.data, options, signal),
          },
        };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
