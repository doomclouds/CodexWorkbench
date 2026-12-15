import {
  DocumentSelectionError,
  documentMarkdown,
  documentOutline,
  selectDocumentBlocks,
  selectDocumentTaskBlocks,
  type DocumentBlock,
  type DocumentContent,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import * as z from 'zod';
import { studioId, decimalRevision } from './artifact-tool-input.js';
import { readDocumentSnapshot } from './document-tool.js';
import { BridgeError, invalidArgument, tooLarge } from './errors.js';
import { type ModelRequest } from './model-tool.js';
import { readWorkbookContext } from './workbook-tool-context.js';

const blockId = z.string().regex(/^[\p{L}\p{N}_-]{1,128}$/u);
const taskIds = z.array(blockId).min(1).max(50);
const knownBlocks = z.strictObject({
  documentId: studioId,
  revision: decimalRevision,
  blockIds: z.array(blockId).min(1).max(500),
});
const characterOffset = z.number().int().min(0);
const markdownBytes = 32 * 1024;
const encoder = new TextEncoder();

export const documentContextSchema = z.strictObject({
  documentId: studioId.describe('独立文档 ID。可用 artifact_list 查找。'),
  revision: decimalRevision.optional().describe('文档保存版次，使用十进制字符串。'),
  blockIds: z.array(blockId).min(1).max(50).optional().describe('指定一个或多个完整正文块。'),
  sectionId: blockId.optional().describe('读取指定标题及其下属内容，至下一个同级或上级标题前。'),
  taskId: blockId.optional().describe('读取指定任务及该任务引用的正文块。'),
  taskIds: taskIds.optional().describe('同一执行者批量读取 1–50 个任务，共用正文按块返回一次。'),
  knownBlocks: knownBlocks
    .optional()
    .describe(
      '仅在当前会话已有同一文档同版完整块时，传 documentId、revision、blockIds 省略已读块。独立执行者请省略此项。',
    ),
  startBlockId: blockId.optional().describe('连续选区的起始块。必须同时提供 endBlockId。'),
  endBlockId: blockId.optional().describe('连续选区的结束块。必须同时提供 startBlockId。'),
  startOffset: characterOffset.optional().describe('起始块原文的 UTF-16 偏移，包含该位置。'),
  endOffset: characterOffset.optional().describe('结束块原文的 UTF-16 偏移，不含该位置。'),
});

type DocumentContextInput = z.infer<typeof documentContextSchema>;
type ReferenceBlock = Extract<DocumentBlock, { readonly kind: 'reference' }>;

function selectTasks(
  content: DocumentContent,
  ids: readonly string[],
  known: DocumentContextInput['knownBlocks'],
) {
  const requested = new Set(ids);
  if (requested.size !== ids.length) {
    throw invalidArgument('批量读取时，请勿重复指定同一个任务。');
  }
  if (ids.length === 1 && !known) {
    return { blocks: selectDocumentTaskBlocks(content, ids[0]!) };
  }

  const referencesByTask = new Map<string, readonly string[]>();
  for (const block of content.blocks) {
    if (block.kind === 'task' && requested.has(block.id)) {
      referencesByTask.set(block.id, block.relatedBlockIds ?? []);
    }
  }

  const tasksByBlock = new Map<string, { blockIds: string[] }[]>();
  const taskBlocks = ids.map((taskId) => {
    const references = referencesByTask.get(taskId);
    if (!references) {
      throw new DocumentSelectionError(`Document task ${taskId} was not found`);
    }

    const task = { taskId, blockIds: [] as string[] };
    for (const id of [...references, taskId]) {
      const matches = tasksByBlock.get(id);
      if (matches) {
        matches.push(task);
      } else {
        tasksByBlock.set(id, [task]);
      }
    }

    return task;
  });
  const seen = new Set(known?.blockIds);
  const skippedBlockIds: string[] = [];
  const blocks = content.blocks.filter(({ id }) => {
    const matches = tasksByBlock.get(id);
    if (!matches) {
      return false;
    }

    for (const task of matches) {
      task.blockIds.push(id);
    }

    if (seen.has(id)) {
      skippedBlockIds.push(id);
      return false;
    }

    return true;
  });

  return {
    blocks,
    ...(ids.length > 1 && { taskBlocks }),
    ...(skippedBlockIds.length && { skippedBlockIds }),
  };
}

function selectBlocks(content: DocumentContent, input: DocumentContextInput, revision: string) {
  const {
    blockIds,
    sectionId,
    taskId,
    taskIds,
    knownBlocks,
    startBlockId,
    endBlockId,
    startOffset,
    endOffset,
  } = input;
  const hasRange = [startBlockId, endBlockId, startOffset, endOffset].some(
    (part) => part !== undefined,
  );
  const selections = [blockIds, sectionId, taskId, taskIds, hasRange || undefined].filter(Boolean);
  if (selections.length > 1) {
    throw invalidArgument('每次只指定一种文档选区。');
  }

  const requestedTasks = taskId ? [taskId] : taskIds;
  const sameSnapshot =
    knownBlocks?.documentId === input.documentId && knownBlocks.revision === revision;

  if (knownBlocks && (!requestedTasks || !sameSnapshot)) {
    throw invalidArgument('已读块只能用于同一文档、同一保存版次的任务读取。');
  }
  if (requestedTasks) {
    return selectTasks(content, requestedTasks, knownBlocks);
  }
  if (blockIds) {
    return { blocks: selectDocumentBlocks(content, { blockIds }) };
  }
  if (sectionId) {
    return { blocks: selectDocumentBlocks(content, { sectionId }) };
  }
  if (!hasRange) {
    return;
  }
  if (!startBlockId || !endBlockId) {
    throw invalidArgument('连续选区需要同时提供起始块和结束块 ID。');
  }

  return {
    blocks: selectDocumentBlocks(content, {
      range: {
        startBlockId,
        endBlockId,
        ...(startOffset !== undefined && { startOffset }),
        ...(endOffset !== undefined && { endOffset }),
      },
    }),
  };
}

function contextBlocks(content: DocumentContent, input: DocumentContextInput, revision: string) {
  try {
    return selectBlocks(content, input, revision);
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

type DocumentIdentity = Pick<DocumentContextInput, 'documentId'> & { revision: string };

function documentIndex(
  title: string,
  blocks: DocumentContent['blocks'],
  target: DocumentIdentity,
  preferTasks: boolean,
) {
  const tasks = blocks
    .filter((block) => block.kind === 'task')
    .map(({ id, title, dependsOn, acceptanceSummary }) => ({
      taskId: id,
      title,
      ...(dependsOn && { dependsOn }),
      ...(acceptanceSummary && { acceptanceSummary }),
      read: { ...target, taskId: id },
    }));
  const outline =
    preferTasks && tasks.length
      ? []
      : documentOutline(blocks).map(
          ({ id, level, text }) =>
            '  '.repeat(level - 1) + '- ' + escapeMarkdown(text) + ' (`' + id + '`)',
        );
  const taskNames = tasks.map(
    ({ taskId, title }) => '- ' + escapeMarkdown(title) + ' (`' + taskId + '`)',
  );
  const taskLines = tasks.map(({ dependsOn, acceptanceSummary }, index) => {
    const prerequisites = dependsOn === undefined ? '未声明' : dependsOn.join('、') || '无';
    const summary = acceptanceSummary ? ' · 验收摘要 ' + escapeMarkdown(acceptanceSummary) : '';
    return taskNames[index] + ' · 前置 ' + prerequisites + summary;
  });
  const preface = '# ' + escapeMarkdown(title);
  const markdown = [
    preface,
    ...(outline.length ? ['## 目录'] : []),
    ...outline,
    ...(tasks.length ? ['## 任务', ...taskLines] : []),
    ...(outline.length || tasks.length
      ? []
      : blocks.map(({ id, kind }) => '- ' + kind + ' (`' + id + '`)')),
    '用 artifact_context ' +
      JSON.stringify(target) +
      ' 加 sectionId、taskId 或 blockIds 读取正文。',
  ].join('\n');

  if (encoder.encode(markdown).byteLength > markdownBytes) {
    const compact = [
      preface,
      '## 目录',
      ...outline,
      ...(tasks.length ? ['## 任务', ...taskNames] : []),
      '详细索引过大。用 sectionId、taskId 或 blockIds 读取正文。用 document_read 的 info 查看正文块 ID。',
    ].join('\n');

    return { markdown: compact, details: { indexNotice: '仅返回目录和任务名称。' } };
  }
  const details = fitsDetails({ tasks })
    ? { tasks }
    : { indexNotice: '请将目录中的任务 ID 与本次文档 ID 和版次一同传给 artifact_context。' };

  return { markdown, details };
}

function fitsDetails(details: object) {
  return encoder.encode(JSON.stringify(details)).byteLength <= markdownBytes;
}

function mediaReads(blocks: readonly DocumentBlock[], target: DocumentIdentity) {
  return blocks
    .filter(({ kind }) => kind === 'figure' || kind === 'image')
    .map(({ id, kind }) =>
      kind === 'figure'
        ? { ...target, action: 'svg', blockId: id }
        : { ...target, action: 'image', blockId: id },
    );
}

function fencedCsv(csv: string) {
  const fence = '~'.repeat(
    Math.max(2, ...[...csv.matchAll(/~+/gu)].map(([run]) => run.length)) + 1,
  );

  return fence + 'csv\n' + csv + '\n' + fence;
}

async function workbookExcerpt(block: ReferenceBlock, client: ModelRequest) {
  if (block.source.kind !== 'workbook') {
    return '';
  }

  const { workbookId, sheetId, address, revision } = block.source;
  const heading = '**' + escapeMarkdown(block.label) + '** · ' + address + ' · r' + revision;
  try {
    const context = await readWorkbookContext({ workbookId, sheetId, address, revision }, client);

    if (context.revision !== revision || context.workbookId !== workbookId) {
      throw new BridgeError('CONFLICT', '工作簿保存版次或 ID 与文档引用不匹配。');
    }

    const sheet = context.sheets[0];
    const csv = sheet?.csv !== undefined ? fencedCsv(sheet.csv) : '该范围无可返回的单元格。';
    const limit = context.truncated ? '\n\n此摘录超出读取限制，请按工作簿版次缩小范围。' : '';
    return heading + '\n\n' + csv + limit;
  } catch (error) {
    client.signal.throwIfAborted();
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
  client: ModelRequest,
  batch: boolean,
) {
  let markdown = batch
    ? blocks
        .map((block) => {
          const body = documentMarkdown([block]);
          if (block.kind === 'figure' || block.kind === 'image' || block.kind === 'task') {
            return body;
          }

          return '`' + block.id + '`\n\n' + body;
        })
        .join('\n\n')
    : documentMarkdown(blocks);
  requireMarkdownBudget(markdown);
  for (const block of blocks) {
    if (block.kind !== 'reference') {
      continue;
    }

    const excerpt = await workbookExcerpt(block, client);
    if (excerpt) {
      markdown += '\n\n' + (batch ? '`' + block.id + '` ' : '') + excerpt;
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
    input.taskIds,
    input.knownBlocks,
    input.startBlockId,
    input.endBlockId,
    input.startOffset,
    input.endOffset,
  ].some((part) => part !== undefined);
}

async function selectionContext(
  selection: NonNullable<ReturnType<typeof selectBlocks>>,
  target: DocumentIdentity,
  client: ModelRequest,
) {
  const { blocks, ...mapping } = selection;
  const media = mediaReads(blocks, target);
  const markdown = blocks.length
    ? await selectedMarkdown(blocks, client, 'taskBlocks' in mapping)
    : '所选任务的正文块均已读。';
  const details = { blockIds: blocks.map(({ id }) => id), ...mapping };
  if ('taskBlocks' in mapping && !fitsDetails(details)) {
    throw tooLarge('任务关联信息超出单次读取限制，请减少任务数量。');
  }
  if (media.length && !fitsDetails({ ...details, media })) {
    return {
      markdown,
      details: {
        ...details,
        mediaNotice:
          '用本次 documentId、revision 和图旁的 blockId 调用 document_read，插图用 svg，截图用 image。',
      },
    };
  }

  return {
    markdown,
    details: { ...details, ...(media.length && { media }) },
  };
}

export async function readDocumentContext(
  input: DocumentContextInput,
  client: ModelRequest,
  preferTasks: boolean,
) {
  const { documentId, revision } = input;
  const { metadata, content } = await readDocumentSnapshot({ documentId, revision }, client);
  const target = { documentId, revision: metadata.revision };
  const selection = contextBlocks(content, input, target.revision);
  const result = selection
    ? await selectionContext(selection, target, client)
    : documentIndex(metadata.title, content.blocks, target, preferTasks);
  const notice =
    metadata.headRevision && metadata.headRevision !== metadata.revision
      ? `读取的是指定保存版 r${metadata.revision}，当前最新为 r${metadata.headRevision}。`
      : undefined;
  const taskOrIndex = !selection || input.taskId || input.taskIds;
  const markdown = notice && taskOrIndex ? notice + '\n\n' + result.markdown : result.markdown;
  requireMarkdownBudget(markdown);

  return {
    content: [{ type: 'text' as const, text: markdown }],
    structuredContent: {
      ok: true,
      data: {
        kind: 'document',
        format: 'markdown',
        ...metadata,
        ...result.details,
        ...(notice && { revisionNotice: notice }),
      },
    },
  };
}
