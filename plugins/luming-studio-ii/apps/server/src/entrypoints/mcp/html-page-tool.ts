import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  HtmlPageLifecycleAction,
  HtmlPageService,
  type HtmlPageSnapshot,
  type ManageHtmlPageRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod';
import { toolInput } from './tool-input.js';
import { readPageForScope, sourcePage } from './artifact-read-page.js';
import {
  action,
  actionNames,
  artifactIdentifier,
  artifactVersion,
  modelVersion,
} from './artifact-tool-input.js';
import { describeHtmlPage } from './catalog/artifact-list.js';
import { folderIdSchema } from './catalog/folder-list.js';
import { projectCreateFields } from './catalog/project.js';
import { BridgeError } from './errors.js';
import { type ModelRequest, operationTool, type ModelToolOptions } from './model-tool.js';

const cursor = z.string().min(1).max(4096).optional();
const pageSize = z.number().int().min(1).max(20).optional();
const pageId = artifactIdentifier;
const noteId = artifactIdentifier;
const sourceFields = { revision: artifactVersion.optional(), cursor };
const versionFields = { beforeRevision: artifactVersion.optional(), pageSize };
const readOperations = z.discriminatedUnion('action', [
  action('note', { pageId, noteId }),
  action('source', { pageId, ...sourceFields }),
  action('versions', { pageId, ...versionFields }),
]);
const readSchema = z.strictObject({
  action: actionNames(readOperations),
  pageId,
  noteId: noteId.optional(),
  ...sourceFields,
  ...versionFields,
});
const target = { pageId: artifactIdentifier, commandId: artifactIdentifier };
const entryTarget = { ...target, expectedEntryVersion: artifactVersion };
const title = z.string().trim().min(1).max(200);
const source = z
  .string()
  .min(1)
  .max(900 * 1024);
const placement = { ...projectCreateFields, folderId: folderIdSchema.optional() };
const sourceOperations = z.discriminatedUnion('action', [
  action('create', { commandId: artifactIdentifier, title, source, ...placement }),
  action('save', { ...target, expectedRevision: artifactVersion, source }),
]);

const entryOperations = z.discriminatedUnion('action', [
  action('rename', { ...entryTarget, title }),
  action('pin', { ...entryTarget, pinned: z.boolean() }),
  action('move', { ...entryTarget, projectId: placement.projectId, folderId: placement.folderId }),
  action('trash', entryTarget),
  action('restore', entryTarget),
  action('purge', entryTarget),
]);
const writeOperations = z.discriminatedUnion('action', [
  ...sourceOperations.options,
  ...entryOperations.options,
]);
const writeSchema = z.strictObject({
  action: actionNames(writeOperations),
  commandId: artifactIdentifier,
  pageId: artifactIdentifier.optional(),
  title: title.optional(),
  source: source.optional(),
  ...placement,
  expectedRevision: artifactVersion.optional(),
  expectedEntryVersion: artifactVersion.optional(),
  pinned: z.boolean().optional(),
});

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

async function readHtmlPage(input: Exclude<ReadInput, { action: 'note' }>, client: ModelRequest) {
  const { getHtmlPage, listHtmlPageRevisions } = HtmlPageService.method;
  if (input.action === 'versions') {
    const { revisions, nextBeforeRevision } = await client.rpc(listHtmlPageRevisions, {
      pageId: input.pageId,
      beforeRevision: modelVersion(input.beforeRevision),
      pageSize: input.pageSize ?? 10,
    });

    return {
      revisions: revisions.map(({ revision, updatedAtMillis }) => ({
        revision: revision?.toString(),
        updatedAt: new Date(Number(updatedAtMillis)).toISOString(),
      })),
      nextBeforeRevision: nextBeforeRevision?.toString(),
    };
  }

  const { page } = await client.rpc(getHtmlPage, {
    pageId: input.pageId,
    revision: modelVersion(input.revision),
  });
  const record = pageRecord(page);

  return sourcePage(
    record.source,
    'html',
    { page: record.entry, revision: record.revision },
    readPageForScope('html-page:' + input.pageId, record.revision, 32 * 1024, 1, input.cursor),
  );
}

async function writeHtmlPage(input: WriteInput, client: ModelRequest) {
  const { createHtmlPage, saveHtmlPage, manageHtmlPage } = HtmlPageService.method;
  if (input.action === 'create') {
    const { commandId, title, source, folderId, projectId, hostRef, purposeNames, tagIds } = input;
    const { page } = await client.rpc(createHtmlPage, {
      commandId,
      title,
      source,
      folderId,
      projectId,
      hostRef,
      purposeNames,
      tagIds,
    });
    const record = pageRecord(page);

    return { page: record.entry, revision: record.revision };
  }
  if (input.action === 'save') {
    const { pageId, commandId, expectedRevision, source } = input;
    const { page } = await client.rpc(saveHtmlPage, {
      pageId,
      commandId,
      expectedRevision: modelVersion(expectedRevision),
      source,
    });
    const record = pageRecord(page);

    return { page: record.entry, revision: record.revision };
  }

  const { entry } = await client.rpc(manageHtmlPage, {
    pageId: input.pageId,
    commandId: input.commandId,
    expectedEntryVersion: modelVersion(input.expectedEntryVersion),
    operation: operation(input),
  });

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
        '按版次读源码。续页保持 pageId、revision，将 nextCursor 传为 cursor。note 读取旧备注。',
      inputSchema: toolInput(readSchema),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      readOperations,
      '请按 HTML 读取方式填写页 ID、备注或版本参数。',
      async (input, client) => {
        if (input.action === 'note') {
          const { note } = await client.rpc(HtmlPageService.method.getHtmlPageNote, {
            pageId: input.pageId,
            noteId: input.noteId,
          });

          if (note?.revision === undefined) {
            throw new Error('Missing HTML note revision.');
          }

          return {
            pageId: note.pageId,
            noteId: note.noteId,
            revision: note.revision.toString(),
            text: note.text,
            steps: note.steps,
            viewportWidth: note.viewportWidth,
            viewportHeight: note.viewportHeight,
            ...(note.scroll && { scroll: { x: note.scroll.x, y: note.scroll.y } }),
            x: note.x,
            y: note.y,
            width: note.width,
            height: note.height,
            resolved: note.resolved,
            targets: note.targets.map(({ nodeId, selector, tag, excerpt }) => ({
              nodeId,
              selector,
              tag,
              excerpt,
            })),
          };
        }
        return readHtmlPage(input, client);
      },
    ),
  );
  server.registerTool(
    'html_page_write',
    {
      title: '写入 HTML 源码',
      description:
        '创建传 title，保存传 pageId 和 expectedRevision。source 是完整页面，重试沿用 commandId。',
      inputSchema: toolInput(
        writeSchema.omit({ expectedEntryVersion: true, pinned: true, purposeNames: true }).extend({
          action: actionNames(sourceOperations),
          source,
        }),
      ),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      sourceOperations,
      '创建需标题，更新需页面 ID 和已读取的保存版次。',
      writeHtmlPage,
    ),
  );
  server.registerTool(
    'html_page_manage',
    {
      title: '整理 HTML 页面',
      description:
        '修改目录项用 expectedEntryVersion。永久删除须确认且已回收。改源码用 html_page_write。',
      inputSchema: toolInput(
        writeSchema,
        writeSchema.pick({ title: true, folderId: true, projectId: true, pinned: true }).extend({
          ...entryTarget,
          action: actionNames(entryOperations),
        }),
      ),
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    operationTool(
      options,
      writeOperations,
      '请按 HTML 写入动作填写内容、目标或版本参数。',
      writeHtmlPage,
    ),
  );
}
