import {
  DocumentSelectionError,
  documentMarkdown,
  documentOutline,
  selectDocumentBlocks,
  selectDocumentTaskBlocks,
  type DocumentBlock,
  type DocumentContent,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { z } from 'zod';
import { readDocumentSnapshot } from './document-tool.js';
import { BridgeError, invalidArgument, tooLarge } from './errors.js';
import type { ModelToolOptions } from './model-tool.js';
import { readWorkbookContext } from './workbook-tool-context.js';

const documentIdInput = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);
const documentRevision = z.string().regex(/^(?:0|[1-9][0-9]{0,19})$/u);
const blockId = z.string().regex(/^[\p{L}\p{N}_-]{1,128}$/u);
const characterOffset = z.number().int().min(0);
const markdownBytes = 32 * 1024;
const encoder = new TextEncoder();

export const documentContextSchema = z.strictObject({
  documentId: documentIdInput.describe('独立文档 ID。可用 artifact_list 查找。'),
  revision: documentRevision.optional().describe('文档保存版次，使用十进制字符串。'),
  blockIds: z.array(blockId).min(1).max(50).optional().describe('指定一个或多个完整正文块。'),
  sectionId: blockId.optional().describe('读取指定标题及其下属内容，至下一个同级或上级标题前。'),
  taskId: blockId.optional().describe('读取指定任务及该任务引用的正文块。'),
  startBlockId: blockId.optional().describe('连续选区的起始块。必须同时提供 endBlockId。'),
  endBlockId: blockId.optional().describe('连续选区的结束块。必须同时提供 startBlockId。'),
  startOffset: characterOffset.optional().describe('起始块原文的 UTF-16 偏移，包含该位置。'),
  endOffset: characterOffset.optional().describe('结束块原文的 UTF-16 偏移，不含该位置。'),
});

type DocumentContextInput = z.infer<typeof documentContextSchema>;
type ReferenceBlock = Extract<DocumentBlock, { readonly kind: 'reference' }>;

function selectBlocks(content: DocumentContent, input: DocumentContextInput) {
  const { blockIds, sectionId, taskId, startBlockId, endBlockId, startOffset, endOffset } = input;
  const hasRange = [startBlockId, endBlockId, startOffset, endOffset].some(
    (part) => part !== undefined,
  );
  const selections = [blockIds, sectionId, taskId, hasRange || undefined].filter(Boolean);
  if (selections.length > 1) {
    throw invalidArgument('每次只指定一种文档选区。');
  }
  if (blockIds) {
    return selectDocumentBlocks(content, { blockIds });
  }
  if (sectionId) {
    return selectDocumentBlocks(content, { sectionId });
  }
  if (taskId) {
    return selectDocumentTaskBlocks(content, taskId);
  }
  if (!hasRange) {
    return;
  }
  if (!startBlockId || !endBlockId) {
    throw invalidArgument('连续选区需要同时提供起始块和结束块 ID。');
  }

  return selectDocumentBlocks(content, {
    range: {
      startBlockId,
      endBlockId,
      ...(startOffset !== undefined && { startOffset }),
      ...(endOffset !== undefined && { endOffset }),
    },
  });
}

function contextBlocks(content: DocumentContent, input: DocumentContextInput) {
  try {
    return selectBlocks(content, input);
  } catch (error) {
    if (error instanceof DocumentSelectionError) {
      throw new BridgeError('INVALID_ARGUMENT', error.message, { cause: error });
    }

    throw error;
  }
}

function escapeMarkdown(text: string) {
  return text.replace(/[\\`*_{}[\]()<>#.!|~]/gu, '\\$&').replace(/\s+/gu, ' ');
}

function outlineMarkdown(title: string, blocks: DocumentContent['blocks']) {
  const outline = documentOutline(blocks).map(
    ({ id, level, text }) =>
      '  '.repeat(level - 1) + '- ' + escapeMarkdown(text) + ' (`' + id + '`)',
  );
  const tasks = blocks.flatMap((block) =>
    block.kind === 'task' ? ['- ' + escapeMarkdown(block.title) + ' (`' + block.id + '`)'] : [],
  );
  const preface = '# ' + escapeMarkdown(title);
  return [
    preface,
    '## 目录',
    ...outline,
    ...(tasks.length ? ['## 任务', ...tasks] : []),
    '用 sectionId、taskId 或 blockIds 读取正文。用 document_read 的 info 查看正文块 ID。',
  ].join('\n');
}

function fencedCsv(csv: string) {
  const fence = '~'.repeat(
    Math.max(2, ...[...csv.matchAll(/~+/gu)].map(([run]) => run.length)) + 1,
  );

  return fence + 'csv\n' + csv + '\n' + fence;
}

async function workbookExcerpt(
  block: ReferenceBlock,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  if (block.source.kind !== 'workbook') {
    return '';
  }

  const { workbookId, sheetId, address, revision } = block.source;
  const heading = '**' + escapeMarkdown(block.label) + '** · ' + address + ' · r' + revision;
  try {
    const context = await readWorkbookContext(
      { workbookId, sheetId, address, revision },
      options,
      signal,
    );

    if (context.revision !== revision || context.workbookId !== workbookId) {
      throw new BridgeError('CONFLICT', '工作簿保存版次或 ID 与文档引用不匹配。');
    }

    const sheet = context.sheets[0];
    const csv = sheet?.csv !== undefined ? fencedCsv(sheet.csv) : '该范围无可返回的单元格。';
    const limit = context.truncated ? '\n\n此摘录超出读取限制，请按工作簿版次缩小范围。' : '';
    return heading + '\n\n' + csv + limit;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof BridgeError) {
      return heading + '\n\n无法读取工作簿引用（' + error.code + '）。';
    }

    throw error;
  }
}

function requireMarkdownBudget(markdown: string) {
  if (encoder.encode(markdown).byteLength > markdownBytes) {
    throw tooLarge('文档选区和引用超过单次读取限制，请缩小所选范围。');
  }
}

async function selectedMarkdown(
  blocks: readonly DocumentBlock[],
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  let markdown = documentMarkdown(blocks);
  requireMarkdownBudget(markdown);
  for (const block of blocks) {
    if (block.kind !== 'reference') {
      continue;
    }

    const excerpt = await workbookExcerpt(block, options, signal);
    if (excerpt) {
      markdown += '\n\n' + excerpt;
      requireMarkdownBudget(markdown);
    }
  }

  return markdown;
}

export function hasDocumentSelection(input: Omit<DocumentContextInput, 'documentId'>) {
  return [
    input.blockIds,
    input.sectionId,
    input.taskId,
    input.startBlockId,
    input.endBlockId,
    input.startOffset,
    input.endOffset,
  ].some((part) => part !== undefined);
}

export async function readDocumentContext(
  input: DocumentContextInput,
  options: ModelToolOptions,
  signal: AbortSignal,
) {
  const { documentId, revision } = input;
  const { metadata, content } = await readDocumentSnapshot(
    { documentId, revision },
    options,
    signal,
  );
  const blocks = contextBlocks(content, input);
  const markdown = blocks
    ? await selectedMarkdown(blocks, options, signal)
    : outlineMarkdown(metadata.title, content.blocks);
  requireMarkdownBudget(markdown);

  return {
    content: [{ type: 'text' as const, text: markdown }],
    structuredContent: {
      ok: true,
      data: {
        kind: 'document',
        format: 'markdown',
        ...metadata,
        ...(blocks && { blockIds: blocks.map(({ id }) => id) }),
      },
    },
  };
}
