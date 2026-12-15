import {
  parseDocumentContent,
  type DocumentContent,
  type DocumentSource,
  type DocumentTable,
  type DocumentBlock,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { DocumentError, type DocumentChange, type DocumentPlacement } from '../domain/index.js';
import type { DocumentRepository, DocumentRevision } from '../ports/index.js';

export function isDocumentError(error: unknown): error is DocumentError {
  return error instanceof DocumentError;
}

export const maxDocumentBytes = 2 * 1024 * 1024;
const maxInt64 = (1n << 63n) - 1n;
const invalidCharacters = /\p{Cc}/u;

export type DocumentFormat = 'docx' | 'markdown' | 'html';

export type WorkbookSource = Extract<DocumentSource, { kind: 'workbook' }>;
export type WorkbookReferenceExcerpt = Pick<DocumentTable, 'headers' | 'rows'> & {
  readonly truncated?: boolean;
};

interface DocumentEnvironment {
  now(): number;
  newId(): string;
  fingerprint(value: string): string;
  readWorkbookReference(
    actorId: string,
    source: WorkbookSource,
  ): WorkbookReferenceExcerpt | undefined;
  exportDocument(
    title: string,
    content: DocumentContent,
    format: DocumentFormat,
  ): Promise<{ filename: string; content: Uint8Array; contentType: string }>;
}

interface CreateInput extends DocumentPlacement {
  readonly commandId: string;
  readonly title: string;
  readonly blocksJson?: string;
}

function requireId(value: string) {
  if (!value.trim() || value.length > 128 || invalidCharacters.test(value)) {
    throw new DocumentError('invalid', '作品与操作编号必须有效。');
  }

  return value;
}

function requireTitle(value: string) {
  const title = value.trim();
  if (!title || title.length > 200 || invalidCharacters.test(title)) {
    throw new DocumentError('invalid', '请输入有效的文档名称。');
  }

  return title;
}

function requireVersion(version: bigint | undefined): bigint {
  if (version === undefined || version < 0n || version > maxInt64) {
    throw new DocumentError('invalid', '请提供有效的文档版本。');
  }

  return version;
}

function normalizeContent(source: string) {
  if (
    source.length > maxDocumentBytes ||
    new TextEncoder().encode(source).length > maxDocumentBytes
  ) {
    throw new DocumentError('tooLarge', '文档内容超过 2 MiB。');
  }

  try {
    const content = parseDocumentContent(JSON.parse(source));
    return { content, blocksJson: JSON.stringify(content) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DocumentError('invalid', '文档内容无效：' + reason, { cause: error });
  }
}

function normalizeChange(change: DocumentChange): DocumentChange {
  return change.kind === 'title' ? { ...change, title: requireTitle(change.title) } : change;
}

function referenceBlocks(
  block: DocumentBlock,
  resolve: (source: WorkbookSource) => WorkbookReferenceExcerpt | undefined,
): readonly DocumentBlock[] {
  if (block.kind !== 'reference' || block.source.kind !== 'workbook') {
    return [block];
  }

  const { address, revision } = block.source;
  const excerpt = resolve(block.source);
  const noteId = block.id + '-export-note';
  if (!excerpt) {
    return [
      block,
      {
        id: noteId,
        kind: 'text',
        markdown: '无法读取此工作簿的保存版 r' + revision + '、选区 ' + address + '。',
      },
    ];
  }

  const table = {
    id: block.id + '-export-table',
    kind: 'table',
    headers: excerpt.headers,
    rows: excerpt.rows,
  } as const;

  return excerpt.truncated
    ? [
        block,
        table,
        {
          id: noteId,
          kind: 'text',
          markdown:
            '此表只显示选区 ' +
            address +
            ' 的部分内容，完整数据请查阅工作簿保存版 r' +
            revision +
            '。',
        },
      ]
    : [block, table];
}

export function createDocumentApplication(
  repository: DocumentRepository,
  env: DocumentEnvironment,
) {
  function command(actorId: string, commandId: string, details: readonly unknown[]) {
    return {
      actorId,
      commandId: requireId(commandId),
      at: BigInt(env.now()),
      fingerprint: env.fingerprint(JSON.stringify(details)),
    };
  }

  function get(actorId: string, documentId: string, revision?: bigint) {
    return repository.get(
      actorId,
      requireId(documentId),
      revision === undefined ? undefined : requireVersion(revision),
    );
  }

  return {
    get,
    create(
      actorId: string,
      { title: inputTitle, commandId, blocksJson: input, ...placement }: CreateInput,
    ) {
      const title = requireTitle(inputTitle);
      const { content, blocksJson } = normalizeContent(input ?? '{"blocks":[]}');

      return repository.create({
        ...placement,
        ...command(actorId, commandId, ['create', placement, title, blocksJson]),
        documentId: env.newId(),
        title,
        content,
        blocksJson,
      });
    },
    update(
      actorId: string,
      documentId: string,
      commandId: string,
      currentRevision: bigint | undefined,
      input: string,
    ) {
      const expectedRevision = requireVersion(currentRevision);
      const { content, blocksJson } = normalizeContent(input);

      const fields = ['update', documentId, expectedRevision.toString(), blocksJson];

      return repository.update({
        ...command(actorId, commandId, fields),
        documentId: requireId(documentId),
        expectedRevision,
        content,
        blocksJson,
      });
    },
    manage(
      actorId: string,
      documentId: string,
      commandId: string,
      entryVersion: bigint | undefined,
      operation: DocumentChange,
    ) {
      const expectedEntryVersion = requireVersion(entryVersion);
      const change = normalizeChange(operation);

      const fields = ['manage', documentId, expectedEntryVersion.toString(), change];

      return repository.manage({
        ...command(actorId, commandId, fields),
        documentId: requireId(documentId),
        expectedEntryVersion,
        change,
      });
    },
    listRevisions(
      actorId: string,
      documentId: string,
      before?: bigint,
      pageSize = 20,
    ): { revisions: readonly DocumentRevision[]; nextBeforeRevision?: bigint } {
      const limit = Math.min(pageSize || 20, 100);
      const beforeRevision = before === undefined ? undefined : requireVersion(before);
      const revisions = repository.listRevisions(
        actorId,
        requireId(documentId),
        beforeRevision,
        limit + 1,
      );

      return {
        revisions: revisions.slice(0, limit),
        nextBeforeRevision: revisions.length > limit ? revisions[limit - 1]?.revision : undefined,
      };
    },
    export(
      actorId: string,
      documentId: string,
      revision: bigint | undefined,
      format: DocumentFormat,
    ) {
      const { entry, blocksJson } = get(actorId, documentId, revision);
      const content = parseDocumentContent(JSON.parse(blocksJson));
      const blocks = content.blocks.flatMap((block) =>
        referenceBlocks(block, (source) => env.readWorkbookReference(actorId, source)),
      );

      return env.exportDocument(entry.title, { blocks }, format);
    },
  };
}

export type DocumentApplication = ReturnType<typeof createDocumentApplication>;
