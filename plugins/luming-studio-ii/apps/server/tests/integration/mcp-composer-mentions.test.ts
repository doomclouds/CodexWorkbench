import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { BoardCatalogService } from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { DocumentService } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer } from '../../src/entrypoints/mcp/index.js';
import { actorHeader, callWhiteboard } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const http = useWhiteboardTestServer();
const owner = 'composer-mention-owner';

async function connect(actor = owner, html: string | Buffer = '<html></html>') {
  const server = createStudioMcpServer({
    html,
    pluginVersion: '1.0.0',
    now: () => 0,
    allocateId: () => '11111111-1111-4111-8111-111111111111',
    createFile: () => Promise.reject(new Error('Unexpected file spool.')),
    dispatch(request, signal) {
      return fetch(new URL(request.route, http.address), {
        method: request.method,
        headers: { [actorHeader]: actor, 'content-type': request.mediaType ?? '' },
        body: request.body instanceof Uint8Array ? Buffer.from(request.body) : request.body,
        signal,
      });
    },
    onError() {},
  });
  const client = new Client({ name: 'composer-mention-acceptance', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}

test('returns the UTF-8 panel snapshot on repeated resource reads', async () => {
  const text = '<html>鹿鸣 · 白板 🎨</html>';
  const client = await connect(owner, Buffer.from(text, 'utf8'));
  try {
    const uri = 'ui://luming-studio-ii/app';
    for (let i = 0; i < 2; i++) {
      const { contents } = await client.readResource({ uri });
      expect(contents).toMatchObject([{ uri, text, mimeType: 'text/html;profile=mcp-app' }]);
    }
  } finally {
    await client.close();
  }
});

async function project(label: string, path: string) {
  const { receipt } = await callWhiteboard(
    http.address,
    owner,
    BoardCatalogService.method.createBoard,
    {
      commandId: 'fixture-' + label,
      title: label + '白板',
      hostRef: { hostId: 'local', projectId: path, label, path },
    },
  );
  assert(receipt?.outcome.case === 'created' && receipt.outcome.value.projectId);
  return receipt.outcome.value.projectId;
}

async function createDocument(projectId: string, folderId: string) {
  await callWhiteboard(http.address, owner, BoardCatalogService.method.createFolder, {
    projectId,
    folderId,
    name: '接收流程',
  });
  const { document } = await callWhiteboard(
    http.address,
    owner,
    DocumentService.method.createDocument,
    {
      projectId,
      folderId,
      title: '通讯协议验收',
      commandId: 'mention-document',
      blocksJson: JSON.stringify({
        blocks: [
          { kind: 'heading', id: 'checksum', level: 1, text: '校验失败' },
          { kind: 'text', id: 'rule', markdown: '丢弃坏帧，继续解析。' },
          { kind: 'heading', id: 'irrelevant', level: 1, text: '本次无关' },
          { kind: 'text', id: 'other-rule', markdown: '无关正文。' },
        ],
      }),
    },
  );
  assert(document?.entry);
  return { id: document.entry.documentId, revision: String(document.revision) };
}

async function createWorkbook(projectId: string, commandId: string) {
  const { workbook } = await callWhiteboard(
    http.address,
    owner,
    WorkbookService.method.createWorkbook,
    {
      projectId,
      commandId,
      title: '通讯协议验收',
      sheets: [
        {
          name: '验收',
          columnNames: ['用例'],
          rows: [{ values: [{ value: { case: 'text', value: 'V07 校验失败' } }] }],
        },
      ],
    },
  );
  assert(workbook);
  return workbook;
}

test('publishes app-only mention search and resolves selected documents and workbooks', async () => {
  const current = await project('通讯项目', '/example/protocol');
  const other = await project('示例项目', '/example/other');
  const document = await createDocument(current, 'mentions-folder');
  const workbook = await createWorkbook(current, 'mention-workbook');
  await createWorkbook(other, 'mention-unrelated');
  const client = await connect();
  try {
    expect(client.getServerCapabilities()?.extensions?.['openai/mentions']).toEqual({
      searchTool: 'studio_mentions',
    });
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'studio_mentions');
    expect(tool).toMatchObject({
      annotations: { readOnlyHint: true },
      _meta: { ui: { visibility: ['app'] } },
    });
    const search = await client.callTool({
      name: 'studio_mentions',
      arguments: { query: '通讯项目 / 通讯协议' },
    });
    const result = search.structuredContent;
    assert(result && typeof result === 'object' && 'items' in result);
    const mentions = result.items;
    assert(Array.isArray(mentions));
    const documentUri = mentions.find((item) =>
      item.uri.startsWith('studio://works/document/'),
    )?.uri;
    const workbookUri = mentions.find((item) =>
      item.uri.startsWith('studio://works/workbook/'),
    )?.uri;
    assert.equal(documentUri, `studio://works/document/${document.id}/${document.revision}`);
    assert.equal(
      workbookUri,
      `studio://works/workbook/${workbook.workbookId}/${workbook.revision}`,
    );
    expect(search.content).toEqual([]);
    expect(search.structuredContent).toEqual({
      items: expect.arrayContaining([
        expect.objectContaining({
          type: 'resource_link',
          uri: documentUri,
          description: expect.stringContaining(JSON.stringify({ workUri: documentUri })),
          name: '通讯协议验收 · 文档 · 通讯项目 / 接收流程',
        }),
        expect.objectContaining({
          type: 'resource_link',
          uri: workbookUri,
          description: expect.stringContaining(JSON.stringify({ workUri: workbookUri })),
          name: '通讯协议验收 · 工作簿 · 通讯项目',
        }),
      ]),
    });
    expect(JSON.stringify(search.structuredContent)).not.toMatch(/无关正文|校验失败|示例项目/u);
    await callWhiteboard(http.address, owner, DocumentService.method.updateDocument, {
      documentId: document.id,
      commandId: 'mention-document-new-revision',
      expectedRevision: BigInt(document.revision),
      blocksJson: JSON.stringify({
        blocks: [
          { kind: 'heading', id: 'checksum', level: 1, text: '校验失败' },
          { kind: 'text', id: 'rule', markdown: '新版草稿，待确认。' },
        ],
      }),
    });
    const index = await client.callTool({
      name: 'artifact_context',
      arguments: { workUri: documentUri },
    });
    expect(index.structuredContent).toMatchObject({
      ok: true,
      data: {
        documentId: document.id,
        revision: document.revision,
        headRevision: String(BigInt(document.revision) + 1n),
      },
    });
    expect(JSON.stringify(index)).toContain('本次无关');
    expect(JSON.stringify(index)).not.toMatch(/继续解析|无关正文|新版草稿/u);
    const resources = await Promise.all([
      client.readResource({ uri: documentUri }),
      client.readResource({ uri: workbookUri }),
    ]);
    expect(resources[0]).toMatchObject({
      contents: [
        { uri: documentUri, text: expect.stringContaining(`"documentId":"${document.id}"`) },
      ],
    });
    expect(resources[1]).toMatchObject({
      contents: [
        {
          uri: workbookUri,
          text: expect.stringContaining(`"workbookId":"${workbook.workbookId}"`),
        },
      ],
    });
    const unknownRevision = documentUri.replace(/\/\d+$/u, '/9999');
    await expect(client.readResource({ uri: unknownRevision })).rejects.toMatchObject({
      code: -32002,
    });
    await expect(
      client.callTool({ name: 'artifact_context', arguments: { workUri: unknownRevision } }),
    ).resolves.toMatchObject({
      isError: true,
      structuredContent: { ok: false, error: { code: 'NOT_FOUND' } },
    });
    await expect(client.readResource({ uri: documentUri + 'word' })).rejects.toMatchObject({
      code: -32602,
    });
    const selection = await client.callTool({
      name: 'artifact_context',
      arguments: { documentId: document.id, revision: document.revision, sectionId: 'checksum' },
    });
    expect(selection.content).toEqual([
      expect.objectContaining({ type: 'text', text: expect.stringContaining('继续解析') }),
    ]);
    expect(JSON.stringify(selection.content)).not.toMatch(/无关正文|新版草稿/u);
    const linkedSelection = await client.callTool({
      name: 'artifact_context',
      arguments: { workUri: documentUri, sectionId: 'checksum' },
    });
    expect(linkedSelection).toEqual(selection);
    const data = await client.callTool({
      name: 'artifact_context',
      arguments: {
        workbookId: workbook.workbookId,
        revision: String(workbook.revision),
        sheetId: workbook.sheets[0]?.sheetId,
        address: 'A2',
      },
    });
    expect(data.isError).not.toBe(true);
    expect(JSON.stringify(data.structuredContent)).toContain('V07 校验失败');
    const linkedData = await client.callTool({
      name: 'artifact_context',
      arguments: { workUri: workbookUri, sheetId: workbook.sheets[0]?.sheetId, address: 'A2' },
    });
    expect(linkedData).toEqual(data);
  } finally {
    await client.close();
  }
});

test('does not select a project by similarity or show works outside the catalog actor', async () => {
  const chosen = await project('受限项目', '/example/private');
  const document = await createDocument(chosen, 'private-folder');
  const workbook = await createWorkbook(chosen, 'private-workbook');
  const ownClient = await connect();
  const otherClient = await connect('composer-mention-reader');
  try {
    for (const [client, query] of [
      [ownClient, '受限 / 通讯协议'],
      [otherClient, '通讯协议'],
    ] as const) {
      await expect(
        client.callTool({ name: 'studio_mentions', arguments: { query } }),
      ).resolves.toMatchObject({ content: [], structuredContent: { items: [] } });
    }
    for (const uri of [
      `studio://works/document/${document.id}/${document.revision}`,
      `studio://works/workbook/${workbook.workbookId}/${workbook.revision}`,
    ]) {
      await expect(otherClient.readResource({ uri })).rejects.toThrow(/找不到所引用|无权读取/u);
      const result = await otherClient.callTool({
        name: 'artifact_context',
        arguments: { workUri: uri },
      });
      expect(result).toMatchObject({
        isError: true,
        structuredContent: {
          ok: false,
          error: { code: expect.stringMatching(/^(NOT_FOUND|FORBIDDEN)$/u) },
        },
      });
      expect(JSON.stringify(result)).not.toMatch(/通讯协议验收|校验失败|继续解析/u);
    }
  } finally {
    await Promise.all([ownClient.close(), otherClient.close()]);
  }
});

test('rejects ambiguous, noncanonical and out-of-range work links', async () => {
  const client = await connect();
  try {
    const uri = 'studio://works/document/doc/1';
    for (const input of [
      { workUri: 'https://works/document/doc/1' },
      { workUri: 'studio://works@elsewhere/document/doc/1' },
      { workUri: 'studio://works/board/doc/1' },
      { workUri: 'studio://works/document/../document/doc/1' },
      { workUri: 'studio://works/document/d%2Foc/1' },
      { workUri: 'studio://works/document/doc/18446744073709551616' },
      { workUri: 'studio://works/document/doc/01' },
      { workUri: uri + '?revision=2' },
      { workUri: uri + '#task' },
      { workUri: uri + '/extra' },
      { workUri: uri, documentId: 'doc' },
      { workUri: uri, workbookId: 'book' },
      { workUri: uri, boardId: 'board' },
      { workUri: uri, revision: '2' },
    ]) {
      const result = await client.callTool({ name: 'artifact_context', arguments: input });
      expect(result, JSON.stringify(input)).toMatchObject({
        isError: true,
        structuredContent: { ok: false, error: { code: 'INVALID_ARGUMENT' } },
      });
    }
  } finally {
    await client.close();
  }
});
