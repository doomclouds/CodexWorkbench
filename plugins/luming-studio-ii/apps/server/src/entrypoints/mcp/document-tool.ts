import {
  documentOutline,
  parseDocumentContent,
  selectDocumentBlocks,
  DocumentSelectionError,
  type DocumentContent,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import {
  DocumentService,
  type DocumentSnapshot,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { artifactIdentifier, artifactVersion, modelVersion } from './artifact-tool-input.js';
import { hostReference } from './catalog/project.js';
import { BridgeError, invalidArgument, tooLarge } from './errors.js';
import { callModelRpc, modelToolFailure, type ModelToolOptions } from './model-tool.js';

const methods = DocumentService.method;
const inputBlock = z.looseObject({ id: artifactIdentifier });
const parsedBlocks = z.array(inputBlock);
const titleInput = z.string().trim().min(1).max(200);
const pageSize = z.number().int().min(1).max(30).optional();
const revisionInput = artifactVersion.optional();
const target = { documentId: artifactIdentifier, revision: revisionInput };
const blockIdsInput = z.array(artifactIdentifier).min(1).max(50);
const readSchema = z.strictObject({
  action: z.enum(['info', 'versions', 'blocks', 'svg']),
  ...target,
  beforeRevision: revisionInput,
  pageSize,
  blockIds: blockIdsInput.optional(),
  blockId: artifactIdentifier.optional(),
});
const readOperations = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('info'), ...target }),
  z.strictObject({
    action: z.literal('versions'),
    documentId: artifactIdentifier,
    beforeRevision: revisionInput,
    pageSize,
  }),
  z.strictObject({ action: z.literal('blocks'), ...target, blockIds: blockIdsInput }),
  z.strictObject({ action: z.literal('svg'), ...target, blockId: artifactIdentifier }),
]);
const writeTarget = { commandId: artifactIdentifier };
const placement = {
  folderId: artifactIdentifier.optional(),
  projectId: artifactIdentifier.optional(),
  hostRef: hostReference.optional(),
};
const writeSchema = z.strictObject({
  action: z.enum(['create', 'save', 'replace_blocks']),
  ...writeTarget,
  ...placement,
  title: titleInput.optional(),
  documentId: artifactIdentifier.optional(),
  expectedRevision: revisionInput,
  blocks: parsedBlocks.optional(),
});
const replaceTarget = {
  ...writeTarget,
  documentId: artifactIdentifier,
  expectedRevision: artifactVersion,
  blocks: parsedBlocks,
};
const writeOperations = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    ...writeTarget,
    ...placement,
    title: titleInput,
    blocks: parsedBlocks.optional(),
  }),
  z.strictObject({ action: z.literal('save'), ...replaceTarget }),
  z.strictObject({ action: z.literal('replace_blocks'), ...replaceTarget }),
]);
const maximumToolBytes = 32 * 1024;
const encoder = new TextEncoder();

type ReadInput = z.infer<typeof readOperations>;
type WriteInput = z.infer<typeof writeOperations>;
type ReadTarget = z.infer<typeof readSchema>;
type SnapshotTarget = Pick<ReadTarget, 'documentId' | 'revision'>;
type InputBlock = z.infer<typeof inputBlock>;

function metadata(document: DocumentSnapshot | undefined) {
  if (document?.entry === undefined || document.revision === undefined) {
    throw new BridgeError('UNAVAILABLE', '本机服务未返回文档及其保存版次。');
  }

  const { documentId, title, headRevision, folderId, projectId, entryVersion } = document.entry;
  return {
    documentId,
    title,
    revision: document.revision.toString(),
    headRevision: headRevision?.toString(),
    entryVersion: entryVersion?.toString(),
    ...(folderId && { folderId }),
    ...(projectId && { projectId }),
  };
}

function parseSavedContent(json: string) {
  try {
    return parseDocumentContent(JSON.parse(json));
  } catch (error) {
    throw new BridgeError('UNAVAILABLE', '无法解析保存的文档正文。', { cause: error });
  }
}

export async function readDocumentSnapshot(
  input: SnapshotTarget,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const revision = modelVersion(input.revision);
  const { document } = await callModelRpc(
    options,
    methods.readDocument,
    { documentId: input.documentId, revision },
    signal,
  );

  if (!document) {
    throw new BridgeError('NOT_FOUND', '找不到指定文档或保存版次。');
  }
  if (document.entry?.documentId !== input.documentId) {
    throw new BridgeError('CONFLICT', '返回文档 ID 与请求不匹配。');
  }
  if (revision !== undefined && document.revision !== revision) {
    throw new BridgeError('CONFLICT', '返回保存版次与请求不匹配。');
  }

  return { metadata: metadata(document), content: parseSavedContent(document.blocksJson) };
}

function getBlocks(content: DocumentContent, blockIds: readonly string[]) {
  try {
    return selectDocumentBlocks(content, { blockIds });
  } catch (error) {
    if (error instanceof DocumentSelectionError) {
      throw new BridgeError('INVALID_ARGUMENT', error.message, { cause: error });
    }

    throw error;
  }
}

async function readDocument(input: ReadInput, options: ModelToolOptions, signal: AbortSignal) {
  if (input.action === 'versions') {
    const { revisions, nextBeforeRevision } = await callModelRpc(
      options,
      methods.listDocumentRevisions,
      {
        documentId: input.documentId,
        beforeRevision: modelVersion(input.beforeRevision),
        pageSize: input.pageSize ?? 10,
      },
      signal,
    );

    return {
      documentId: input.documentId,
      revisions: revisions.map(({ revision, updatedAtMillis }) => ({
        revision: revision?.toString(),
        updatedAtMillis: updatedAtMillis.toString(),
      })),
      nextBeforeRevision: nextBeforeRevision?.toString(),
    };
  }

  const { metadata: entry, content } = await readDocumentSnapshot(input, options, signal);
  if (input.action === 'blocks') {
    return { ...entry, blocks: getBlocks(content, input.blockIds) };
  }

  if (input.action === 'svg') {
    const [figure] = getBlocks(content, [input.blockId]);
    if (figure?.kind !== 'figure') {
      throw invalidArgument('请提供 SVG 插图块的 ID。');
    }

    return { ...entry, blockId: figure.id, caption: figure.caption, svg: figure.svg };
  }

  const outline = documentOutline(content.blocks);
  const blockIndex = content.blocks.map(({ id, kind }) => ({ id, kind }));
  return { ...entry, outline, blockIndex };
}

function inputContent(blocks: unknown) {
  try {
    return parseDocumentContent({ blocks });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new BridgeError('INVALID_ARGUMENT', '文档正文无效。' + detail, { cause: error });
  }
}

async function writeDocument(input: WriteInput, options: ModelToolOptions, signal: AbortSignal) {
  if (input.action === 'create') {
    const { commandId, title, folderId, projectId, hostRef } = input;
    const content = inputContent(input.blocks ?? []);
    const { document } = await callModelRpc(
      options,
      methods.createDocument,
      { commandId, title, folderId, projectId, hostRef, blocksJson: JSON.stringify(content) },
      signal,
    );

    return metadata(document);
  }

  const { documentId, commandId, expectedRevision } = input;
  const content =
    input.action === 'replace_blocks'
      ? await replaceBlocks(documentId, expectedRevision, input.blocks, options, signal)
      : inputContent(input.blocks);
  const { document } = await callModelRpc(
    options,
    methods.updateDocument,
    {
      documentId,
      commandId,
      expectedRevision: modelVersion(expectedRevision),
      blocksJson: JSON.stringify(content),
    },
    signal,
  );

  return metadata(document);
}

async function replaceBlocks(
  documentId: string,
  revision: SnapshotTarget['revision'],
  replacement: readonly InputBlock[],
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const { content } = await readDocumentSnapshot({ documentId, revision }, options, signal);
  const entries = new Map(replacement.map((block) => [block.id, block]));
  if (entries.size !== replacement.length) {
    throw invalidArgument('同一正文块 ID 只可替换一次。');
  }

  getBlocks(content, [...entries.keys()]);

  return inputContent(content.blocks.map((block) => entries.get(block.id) ?? block));
}

export function registerDocumentTools(server: McpServer, options: ModelToolOptions) {
  server.registerTool(
    'document_read',
    {
      title: '定位或精读文档',
      description:
        'info 查看章节和正文块 ID，versions 查看保存版次，blocks 按 blockIds 返回原始块，svg 读取单张图。任务上下文的 Markdown 使用 artifact_context。',
      inputSchema: readSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        const request = readOperations.safeParse(input);
        if (!request.success) {
          throw invalidArgument('请按文档读取方式提供 ID、保存版次或正文块。');
        }

        const data = await readDocument(request.data, options, signal);
        const structuredContent = { ok: true, data };
        if (
          request.data.action !== 'svg' &&
          encoder.encode(JSON.stringify(structuredContent)).byteLength > maximumToolBytes
        ) {
          throw tooLarge('文档返回内容超过单次读取限制，请减少正文块数量。');
        }

        return { content: [], structuredContent };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
  server.registerTool(
    'document_write',
    {
      title: '创建或保存文档',
      description:
        'create 创建文档，replace_blocks 按现有 ID 替换指定正文块，save 用 blocks 保存整份正文。更新需要 expectedRevision，重试沿用 commandId。用 document_read 查看原始块。',
      inputSchema: writeSchema,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (input, { signal }) => {
      try {
        const request = writeOperations.safeParse(input);
        if (!request.success) {
          throw invalidArgument('请按文档写入方式提供参数；保存需要正文块和预期保存版次。');
        }

        const data = await writeDocument(request.data, options, signal);
        return { content: [], structuredContent: { ok: true, data } };
      } catch (error) {
        return modelToolFailure(error, options.onError);
      }
    },
  );
}
