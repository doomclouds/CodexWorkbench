import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import type { DescMessage, DescMethodUnary, MessageInitShape } from '@bufbuild/protobuf';
import { parseDocumentContent } from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import {
  DocumentExportFormat,
  DocumentLifecycleAction,
  DocumentService as wireService,
  type DocumentSnapshot as WireSnapshot,
  ManageDocumentRequestSchema,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import type { DocumentService, DocumentSnapshot } from './contracts.js';

type DocumentPost = (path: string, body: Uint8Array, signal?: AbortSignal) => Promise<Uint8Array>;
type ManageInput = Parameters<DocumentService['manage']>[0];

function readSnapshot(snapshot: WireSnapshot | undefined): DocumentSnapshot {
  const entry = snapshot?.entry;
  if (!entry?.documentId || snapshot?.revision === undefined) {
    throw new Error('文档响应缺少作品信息或修订。');
  }

  const { documentId, title, updatedAtMillis, entryVersion } = entry;
  if (updatedAtMillis === undefined || entryVersion === undefined) {
    throw new Error('文档响应缺少版本信息。');
  }

  return {
    documentId,
    title,
    updatedAtMillis,
    entryVersion,
    revision: snapshot.revision,
    blocks: parseDocumentContent(JSON.parse(snapshot.blocksJson)).blocks,
  };
}

const lifecycleActions = {
  trash: DocumentLifecycleAction.TRASH,
  restore: DocumentLifecycleAction.RESTORE,
  purge: DocumentLifecycleAction.PURGE,
};

const exportFormats = {
  docx: DocumentExportFormat.DOCX,
  markdown: DocumentExportFormat.MARKDOWN,
  html: DocumentExportFormat.HTML,
};

function operationInput(
  operation: ManageInput['operation'],
): MessageInitShape<typeof ManageDocumentRequestSchema>['operation'] {
  switch (operation.kind) {
    case 'title':
      return { case: 'title', value: operation.title };
    case 'pinned':
      return { case: 'pinned', value: operation.pinned };
    case 'move':
      return {
        case: 'move',
        value: { folderId: operation.folderId, projectId: operation.projectId },
      };
    case 'trash':
    case 'restore':
    case 'purge':
      return { case: 'lifecycle', value: lifecycleActions[operation.kind] };
  }
}

export function createDocumentService(post: DocumentPost): DocumentService {
  const method = wireService.method;

  async function request<Input extends DescMessage, Output extends DescMessage>(
    rpc: DescMethodUnary<Input, Output>,
    input: MessageInitShape<Input>,
    signal?: AbortSignal,
  ) {
    const bytes = toBinary(rpc.input, create(rpc.input, input));
    const result = await post('/' + rpc.parent.typeName + '/' + rpc.name, bytes, signal);

    return fromBinary(rpc.output, result, { readUnknownFields: false });
  }

  async function getDocument(input: Parameters<DocumentService['get']>[0], signal?: AbortSignal) {
    const { document } = await request(method.readDocument, input, signal);
    const snapshot = readSnapshot(document);
    if (
      snapshot.documentId !== input.documentId ||
      (input.revision !== undefined && snapshot.revision !== input.revision)
    ) {
      throw new Error('文档响应与请求的作品或版次不符。');
    }

    return snapshot;
  }

  async function manageDocument({ operation, ...input }: ManageInput, signal?: AbortSignal) {
    return request(
      method.manageDocument,
      { ...input, operation: operationInput(operation) },
      signal,
    );
  }

  return {
    async create({ blocks, ...input }, signal) {
      const { document } = await request(
        method.createDocument,
        { ...input, blocksJson: blocks && JSON.stringify({ blocks }) },
        signal,
      );

      return readSnapshot(document);
    },
    get: getDocument,
    async save({ blocks, ...input }, signal) {
      const { document } = await request(
        method.updateDocument,
        { ...input, blocksJson: JSON.stringify({ blocks }) },
        signal,
      );

      return readSnapshot(document);
    },
    async rename({ title, ...input }, signal) {
      const { entry } = await manageDocument(
        { ...input, operation: { kind: 'title', title } },
        signal,
      );

      return getDocument({ documentId: input.documentId, revision: entry?.headRevision }, signal);
    },
    async manage(input, signal) {
      await manageDocument(input, signal);
    },
    async listRevisions(input, signal) {
      const { revisions, nextBeforeRevision } = await request(
        method.listDocumentRevisions,
        input,
        signal,
      );

      return {
        revisions: revisions.map(({ revision, updatedAtMillis }) => {
          if (revision === undefined) {
            throw new Error('文档历史响应缺少修订。');
          }

          return { revision, updatedAtMillis };
        }),
        nextBeforeRevision,
      };
    },
    async export({ format, ...input }, signal) {
      const { filename, content, contentType } = await request(
        method.exportDocument,
        { ...input, format: exportFormats[format] },
        signal,
      );

      if (!filename || !contentType) {
        throw new Error('文档导出响应缺少文件信息。');
      }

      return { filename, content, mimeType: contentType };
    },
  };
}
