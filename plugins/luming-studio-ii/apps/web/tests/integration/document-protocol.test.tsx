import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  CatalogDocumentPreviewLineKind,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import {
  DocumentExportFormat,
  DocumentService,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { expect, test } from 'vitest';
import { createBoardCatalogService } from '../../src/data/catalog/index.js';
import { createDocumentService, type DocumentBlock } from '../../src/data/documents/index.js';

const entry = {
  documentId: 'protocol-guide',
  title: '通讯协议手册',
  folderId: 'notes',
  headRevision: 2n,
  entryVersion: 1n,
  updatedAtMillis: 100n,
  canManage: true,
};
const blocks: readonly DocumentBlock[] = [
  { kind: 'heading', id: 'error', level: 2, text: '异常处理' },
  { kind: 'text', id: 'crc', markdown: '坏帧保留 **错误计数**。' },
];
const blocksJson = JSON.stringify({ blocks });

test('reads and writes Markdown blocks with a revision check and sends exports from the selected revision', async () => {
  const revision = 2n;
  const data = new TextEncoder().encode('## 异常处理');
  const { updateDocument, exportDocument, readDocument } = DocumentService.method;
  const service = createDocumentService(async (path, request) => {
    switch (path.slice(path.lastIndexOf('/') + 1)) {
      case 'UpdateDocument':
        expect(fromBinary(updateDocument.input, request)).toMatchObject({
          commandId: 'save-crc',
          documentId: entry.documentId,
          expectedRevision: 1n,
          blocksJson,
        });

        return toBinary(
          updateDocument.output,
          create(updateDocument.output, {
            document: { entry, revision, blocksJson },
          }),
        );
      case 'ExportDocument':
        expect(fromBinary(exportDocument.input, request)).toMatchObject({
          documentId: entry.documentId,
          revision,
          format: DocumentExportFormat.MARKDOWN,
        });

        return toBinary(
          exportDocument.output,
          create(exportDocument.output, {
            filename: '通讯协议手册.md',
            contentType: 'text/markdown',
            content: data,
          }),
        );
      case 'ReadDocument':
        expect(fromBinary(readDocument.input, request).revision).toBe(3n);

        return toBinary(
          readDocument.output,
          create(readDocument.output, {
            document: { entry, revision, blocksJson },
          }),
        );
      default:
        throw new Error('Unexpected document RPC: ' + path);
    }
  });

  await expect(
    service.save({
      documentId: entry.documentId,
      expectedRevision: 1n,
      commandId: 'save-crc',
      blocks,
    }),
  ).resolves.toMatchObject({ title: entry.title, revision, blocks });
  await expect(service.get({ documentId: entry.documentId, revision: 3n })).rejects.toThrow(
    '版次不符',
  );
  const file = await service.export({
    documentId: entry.documentId,
    revision,
    format: 'markdown',
  });
  expect(file).toMatchObject({ filename: '通讯协议手册.md', mimeType: 'text/markdown' });
  expect([...file.content]).toEqual([...data]);
});

test('decodes document cards in both project directories and filtered catalog results', async () => {
  const { listWorks, listFolder } = BoardCatalogService.method;
  const value = {
    ...entry,
    preview: {
      lines: [
        { kind: CatalogDocumentPreviewLineKind.HEADING, text: '异常处理' },
        { kind: CatalogDocumentPreviewLineKind.TEXT, text: '坏帧保留错误计数。' },
        { kind: CatalogDocumentPreviewLineKind.TABLE, text: '用例 · 输入 · 结果' },
        { kind: CatalogDocumentPreviewLineKind.FIGURE, text: '图 1　接收流程' },
        { kind: CatalogDocumentPreviewLineKind.UNSPECIFIED, text: '未知行类型' },
      ],
    },
  };
  const item = { item: { case: 'document', value } } as const;
  const catalog = createBoardCatalogService(async (path, request) => {
    if (path.endsWith('/ListWorks')) {
      expect(fromBinary(listWorks.input, request)).toMatchObject({
        kinds: [CatalogWorkKind.DOCUMENT],
        includeDocuments: true,
      });

      return toBinary(listWorks.output, create(listWorks.output, { items: [item] }));
    }

    expect(fromBinary(listFolder.input, request)).toMatchObject({
      folderId: entry.folderId,
      includeDocuments: true,
    });

    return toBinary(listFolder.output, create(listFolder.output, { items: [item] }));
  });
  const expected = [
    {
      kind: 'document',
      documentEntry: {
        ...entry,
        preview: {
          lines: [
            { kind: 'heading', text: '异常处理' },
            { kind: 'text', text: '坏帧保留错误计数。' },
            { kind: 'table', text: '用例 · 输入 · 结果' },
            { kind: 'figure', text: '图 1　接收流程' },
          ],
        },
      },
    },
  ];

  await expect(
    catalog.listWorks({
      query: '',
      pageSize: 20,
      order: 'recent',
      workKind: 'document',
      includeDocuments: true,
    }),
  ).resolves.toMatchObject({ items: expected });
  await expect(
    catalog.folders.listFolder({
      folderId: entry.folderId,
      pageSize: 20,
      includeDocuments: true,
    }),
  ).resolves.toMatchObject({ items: expected });
});
