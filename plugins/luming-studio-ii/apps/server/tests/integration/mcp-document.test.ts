import { Buffer } from 'node:buffer';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { expect, test } from 'vitest';
import { createStudioMcpServer } from '../../src/entrypoints/mcp/index.js';
import { actorHeader } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const http = useWhiteboardTestServer();
const owner = 'mcp-document-owner';
const hiddenBody = '只属于超时处理';
const savedFirst = '前文丢弃当前帧🥾';
const savedLast = '继续接收后文';
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><path d="M1 1L20 10Z"/></svg>';
const blocks = [
  { id: 'protocol', kind: 'heading', level: 1, text: '通讯协议' },
  { id: 'receiver', kind: 'heading', level: 2, text: '接收流程' },
  { id: 'checksum', kind: 'heading', level: 3, text: '校验失败' },
  { id: 'first', kind: 'text', markdown: savedFirst },
  { id: 'last', kind: 'text', markdown: savedLast },
  { id: 'diagram', kind: 'figure', caption: '接收流程图', svg },
  { id: 'timeout', kind: 'heading', level: 3, text: '超时处理' },
  { id: 'unselected', kind: 'text', markdown: hiddenBody },
];

async function connect(actor = owner) {
  const server = createStudioMcpServer({
    html: '<html></html>',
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
  const client = new Client({ name: 'mcp-document-acceptance', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    listTools: () => client.listTools(),
    call: (name: string, args: Record<string, unknown>) =>
      client.callTool({ name, arguments: args }),
    async close() {
      await client.close();
      await server.close();
    },
  };
}

type Studio = Awaited<ReturnType<typeof connect>>;
type Result = Awaited<ReturnType<Studio['call']>>;

interface DocumentSummary {
  readonly documentId: string;
  readonly revision: string;
}

interface WorkbookSummary {
  readonly workbook: {
    readonly workbookId: string;
    readonly revision: string;
    readonly sheets: readonly { readonly sheetId: string }[];
  };
}

function data<T>(result: Result): T {
  expect(result.isError, JSON.stringify(result)).not.toBe(true);
  const view = result.structuredContent as { ok?: boolean; data?: T } | undefined;
  if (view?.ok !== true || view.data === undefined) {
    throw new Error('Expected successful document data. ' + JSON.stringify(view));
  }

  return view.data;
}

function markdown(result: Result) {
  const { content } = result;
  expect(result.isError, JSON.stringify(result)).not.toBe(true);
  expect(content).toHaveLength(1);
  const item = Array.isArray(content) ? content[0] : undefined;
  if (item?.type !== 'text') {
    throw new Error('Expected Markdown in a single MCP text content block.');
  }

  return item.text;
}

function saveFixture(studio: Studio, content: readonly object[] = blocks) {
  return studio.call('document_write', {
    action: 'create',
    commandId: 'protocol-document-create',
    title: '通讯协议手册',
    blocks: content,
  });
}

const tasks = [
  {
    kind: 'task',
    id: 'T1',
    title: '接收',
    markdown: '实现接收端。',
    dependsOn: [],
    relatedBlockIds: ['first', 'diagram'],
  },
  {
    kind: 'task',
    id: 'T2',
    title: '验证',
    markdown: '运行校验。',
    dependsOn: ['T1'],
    acceptanceSummary: '丢弃后可继续接收。',
    relatedBlockIds: ['first', 'last', 'diagram'],
  },
  { kind: 'task', id: 'legacy', title: '旧任务', markdown: hiddenBody },
];

async function readRange(
  studio: Studio,
  document: DocumentSummary,
  range: Record<string, unknown>,
) {
  return studio.call('artifact_context', {
    documentId: document.documentId,
    revision: document.revision,
    ...range,
  });
}

test('dispatches from a pinned work link and gives a fresh worker only its own context', async () => {
  const studio = await connect();
  const worker = await connect();
  try {
    const { documentId, revision } = data<DocumentSummary>(
      await saveFixture(studio, [...blocks, ...tasks]),
    );
    const workUri = `studio://works/document/${documentId}/${revision}`;
    const index = await studio.call('artifact_context', { workUri });
    const read = { documentId, revision, taskId: 'T2' };
    const result = data<{ tasks: { read: typeof read }[] }>(index);
    expect(result.tasks).toMatchObject([
      { taskId: 'T1', title: '接收', dependsOn: [] },
      {
        taskId: 'T2',
        title: '验证',
        dependsOn: ['T1'],
        acceptanceSummary: '丢弃后可继续接收。',
        read,
      },
      { taskId: 'legacy', title: '旧任务' },
    ]);
    expect(result.tasks[2]).not.toHaveProperty('dependsOn');
    expect(markdown(index)).toContain('丢弃后可继续接收');
    expect(markdown(index)).not.toContain('接收流程');
    expect(markdown(await readRange(studio, { documentId, revision }, {}))).toContain('接收流程');
    expect(JSON.stringify(index)).not.toMatch(/<svg|实现接收端|运行校验|只属于超时处理/u);
    const reply = await worker.call('artifact_context', result.tasks[1]!.read);
    expect(markdown(reply)).toContain(savedFirst);
    expect(markdown(reply)).toContain('运行校验');
    expect(markdown(reply)).toContain('丢弃后可继续接收');
    expect(JSON.stringify(reply)).not.toMatch(/<svg|实现接收端|只属于超时处理/u);
    const figure = data<{ media: Record<string, unknown>[] }>(reply).media[0]!;
    expect(figure).toEqual({ action: 'svg', documentId, revision, blockId: 'diagram' });
    expect(data(await worker.call('document_read', figure))).toMatchObject({ svg });
    const edited = data<DocumentSummary>(
      await studio.call('document_write', {
        action: 'replace_blocks',
        commandId: 'change-first-after-index',
        documentId,
        expectedRevision: revision,
        blocks: [{ kind: 'text', id: 'first', markdown: '变更后正文' }],
      }),
    );
    const original = await worker.call('artifact_context', { workUri, taskId: 'T2' });
    expect(markdown(original)).toContain(savedFirst);
    expect(markdown(original)).toContain('当前最新');
    expect(markdown(original)).not.toContain('变更后正文');
    expect(data(original)).toMatchObject({ revision, headRevision: edited.revision });
    expect(
      (await studio.call('artifact_context', { workUri, revision: edited.revision })).isError,
    ).toBe(true);
    expect((await studio.call('artifact_context', { workUri, documentId })).isError).toBe(true);
  } finally {
    await worker.close();
    await studio.close();
  }
});

test('combines related blocks once in document order and never carries read state across versions', async () => {
  const studio = await connect();
  try {
    const { documentId, revision } = data<DocumentSummary>(
      await saveFixture(studio, [...blocks, ...tasks]),
    );
    const target = { documentId, revision };
    const taskIds = ['T2', 'T1'];
    const combined = await readRange(studio, target, { taskIds });
    expect(data(combined)).toMatchObject({
      blockIds: ['first', 'last', 'diagram', 'T1', 'T2'],
      taskBlocks: [
        { taskId: 'T2', blockIds: ['first', 'last', 'diagram', 'T2'] },
        { taskId: 'T1', blockIds: ['first', 'diagram', 'T1'] },
      ],
    });
    expect(markdown(combined).split(savedFirst)).toHaveLength(2);
    expect(markdown(combined).split('接收流程图')).toHaveLength(2);
    expect(markdown(combined)).toContain('`first`\n\n' + savedFirst);
    expect(markdown(combined)).toContain('`last`\n\n' + savedLast);
    const knownBlocks = { ...target, blockIds: ['first', 'diagram', 'T1'] };
    const partial = await readRange(studio, target, { taskId: 'T2', knownBlocks });
    expect(data(partial)).toMatchObject({
      blockIds: ['last', 'T2'],
      skippedBlockIds: ['first', 'diagram'],
    });
    expect(markdown(partial)).not.toContain(savedFirst);
    expect(markdown(partial)).toContain(savedLast);
    expect(data(partial)).not.toHaveProperty('media');
    const complete = await readRange(studio, target, { taskId: 'T1', knownBlocks });
    expect(data(complete)).toMatchObject({ blockIds: [], skippedBlockIds: knownBlocks.blockIds });
    expect(markdown(complete)).toContain('已读');
    expect(markdown(await readRange(studio, target, { taskId: 'T2' }))).toContain(savedFirst);
    for (const input of [
      { taskIds, taskId: 'T1' },
      { taskIds, sectionId: 'checksum' },
      { taskIds: ['T1', 'T1'] },
      { taskIds: ['T1', 'first'] },
      { taskIds: ['missing'] },
      { knownBlocks },
      { taskIds, knownBlocks: { ...knownBlocks, revision: '999' } },
      { taskIds, knownBlocks: { ...knownBlocks, documentId: 'other' } },
    ]) {
      const rejected = await readRange(studio, target, input);
      expect(rejected.structuredContent).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } });
    }
  } finally {
    await studio.close();
  }
});

test('orders shared evidence and referenced tasks by document position even when already read', async () => {
  const studio = await connect();
  try {
    const target = data<DocumentSummary>(
      await saveFixture(studio, [
        { kind: 'task', id: 'A', title: '起草', markdown: 'A', relatedBlockIds: ['end', 'mid'] },
        { kind: 'text', id: 'mid', markdown: '共有依据' },
        { kind: 'task', id: 'B', title: '发布', markdown: 'B', relatedBlockIds: ['end', 'A'] },
        { kind: 'text', id: 'end', markdown: '共用证据' },
      ]),
    );
    const result = await readRange(studio, target, {
      taskIds: ['B', 'A'],
      knownBlocks: { documentId: target.documentId, revision: target.revision, blockIds: ['end'] },
    });
    expect(data(result)).toMatchObject({
      blockIds: ['A', 'mid', 'B'],
      skippedBlockIds: ['end'],
      taskBlocks: [
        { taskId: 'B', blockIds: ['A', 'B', 'end'] },
        { taskId: 'A', blockIds: ['A', 'mid', 'end'] },
      ],
    });
    expect(markdown(result)).not.toContain('共用证据');
  } finally {
    await studio.close();
  }
});

test('keeps a readable legacy outline and section when repeated read parameters would overflow', async () => {
  const studio = await connect();
  try {
    const document = data<DocumentSummary>(
      await saveFixture(studio, [
        ...Array.from({ length: 300 }, (_, i) => ({
          kind: 'task',
          id: 'T' + i,
          title: '功能' + i,
          markdown: hiddenBody,
        })),
        { kind: 'heading', id: 'pictures', level: 1, text: '流程示意' },
        ...Array.from({ length: 320 }, (_, i) => ({
          kind: 'figure',
          id: 'F' + i,
          caption: '图' + i,
          svg,
        })),
      ]),
    );
    const index = await readRange(studio, document, {});
    expect(markdown(index)).toContain('T299');
    expect(markdown(index)).not.toContain(hiddenBody);
    expect(JSON.stringify(data(index)).length).toBeLessThan(32768);
    const section = await readRange(studio, document, { sectionId: 'pictures' });
    expect(markdown(section)).toContain('F319');
    expect(markdown(section)).not.toContain('<svg');
    expect(JSON.stringify(data(section)).length).toBeLessThan(32768);
  } finally {
    await studio.close();
  }
});

test('returns outline, scoped Markdown, precise Unicode ranges and separately addressable SVG', async () => {
  const studio = await connect();
  try {
    const discovery = await studio.listTools();
    expect(discovery.tools.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['document_read', 'document_write', 'artifact_context']),
    );
    const document = data<DocumentSummary>(await saveFixture(studio));
    const outline = markdown(await readRange(studio, document, {}));
    expect(outline).toContain('    - 校验失败 (`checksum`)');
    expect(outline).not.toContain(savedFirst);

    const section = await readRange(studio, document, { sectionId: 'checksum' });
    expect(data(section)).toMatchObject({
      kind: 'document',
      format: 'markdown',
      documentId: document.documentId,
      revision: document.revision,
      blockIds: ['checksum', 'first', 'last', 'diagram'],
    });
    expect(markdown(section)).toContain('### 校验失败');
    expect(markdown(section)).toContain('接收流程图');
    expect(markdown(section)).not.toContain('<svg');
    expect(markdown(section)).not.toContain(hiddenBody);

    const range = { startBlockId: 'first', endBlockId: 'last', startOffset: 2, endOffset: 4 };
    expect(markdown(await readRange(studio, document, range))).toBe('丢弃当前帧🥾\n\n继续接收');
    const source = await studio.call('document_read', {
      action: 'svg',
      documentId: document.documentId,
      revision: document.revision,
      blockId: 'diagram',
    });
    expect(data(source)).toMatchObject({ svg, revision: document.revision });

    const invalidSelections = [
      { blockIds: ['missing'] },
      { blockIds: ['first'], sectionId: 'checksum' },
      { startOffset: 0 },
      { ...range, endOffset: 404 },
      { ...range, startOffset: savedFirst.length - 1 },
      { workbookId: 'mixed-artifact', sectionId: 'checksum' },
    ];

    for (const input of invalidSelections) {
      const rejected = await readRange(studio, document, input);
      expect(rejected.isError).toBe(true);
      expect(rejected.structuredContent).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } });
      expect(rejected.content).not.toEqual([{ type: 'text', text: hiddenBody }]);
    }
  } finally {
    await studio.close();
  }
});

test('keeps the saved selection across a later block edit and rejects another actor', async () => {
  const studio = await connect();
  const other = await connect('another-actor');
  try {
    const previous = data<DocumentSummary>(await saveFixture(studio));
    const edit = {
      action: 'replace_blocks',
      documentId: previous.documentId,
      expectedRevision: previous.revision,
      commandId: 'replace-protocol-paragraph',
      blocks: [{ id: 'first', kind: 'text', markdown: '新版规则' }],
    };
    const current = data<DocumentSummary>(await studio.call('document_write', edit));
    expect(current.revision).not.toBe(previous.revision);
    expect(data(await studio.call('document_write', edit))).toEqual(current);
    const stale = await studio.call('document_write', {
      ...edit,
      commandId: 'stale-document-edit',
    });
    expect(stale.isError).toBe(true);
    expect(stale.structuredContent).toMatchObject({ error: { code: 'CONFLICT' } });

    const selected = { blockIds: ['first', 'last'] };
    expect(markdown(await readRange(studio, current, selected))).toBe('新版规则\n\n' + savedLast);
    expect(markdown(await readRange(studio, previous, selected))).toBe(
      savedFirst + '\n\n' + savedLast,
    );
    const denied = await readRange(other, previous, selected);
    expect(denied.isError).toBe(true);
    expect(JSON.stringify(denied)).not.toContain(savedFirst);
  } finally {
    await other.close();
    await studio.close();
  }
});

test('requires a smaller selection when Markdown exceeds the response budget', async () => {
  const studio = await connect();
  try {
    const paragraph = '阈值'.repeat(6_000);
    const document = data<DocumentSummary>(
      await saveFixture(studio, [{ id: 'boundary', kind: 'text', markdown: paragraph }]),
    );
    const rejected = await readRange(studio, document, { blockIds: ['boundary'] });
    expect(rejected.isError).toBe(true);
    expect(rejected.structuredContent).toMatchObject({ error: { code: 'TOO_LARGE' } });
    const selected = await readRange(studio, document, {
      startBlockId: 'boundary',
      endBlockId: 'boundary',
      startOffset: 0,
      endOffset: 10,
    });
    expect(markdown(selected)).toBe('阈值'.repeat(5));
  } finally {
    await studio.close();
  }
});

test('task Markdown includes the saved workbook rows and reports an unavailable reference', async () => {
  const studio = await connect();
  try {
    const { workbook } = data<WorkbookSummary>(
      await studio.call('workbook_manage', {
        action: 'create',
        commandId: 'create-vectors',
        title: '报文验收表',
        sheets: [
          {
            name: '测试向量',
            columnNames: ['用例', '预期'],
            rows: [
              { values: ['V07', '丢弃'] },
              { values: ['V08', '解析'] },
              { values: ['V09', '私用'] },
            ],
          },
        ],
      }),
    );
    const { workbookId, revision } = workbook;
    const sheetId = workbook.sheets[0]!.sheetId;
    const workbookRef = {
      kind: 'workbook',
      workbookId,
      sheetId,
      address: 'A2:B3',
      revision,
    };
    const document = data<DocumentSummary>(
      await saveFixture(studio, [
        ...blocks,
        { id: 'vectors', kind: 'reference', label: '测试向量', source: workbookRef },
        {
          id: 'missing',
          kind: 'reference',
          label: '失效引用',
          source: { ...workbookRef, sheetId: 'gone' },
        },
        {
          id: 'T-07',
          kind: 'task',
          title: '验收接收端',
          markdown: '验证 V07 和 V08。',
          relatedBlockIds: ['first', 'vectors', 'missing'],
        },
      ]),
    );
    data(
      await studio.call('workbook_manage', {
        action: 'apply_batch',
        workbookId,
        expectedRevision: revision,
        commandId: 'update-vectors',
        edits: [{ kind: 'write_range', sheetId, address: 'B2', rows: [{ values: ['新版值'] }] }],
      }),
    );

    const reply = await readRange(studio, document, { taskId: 'T-07' });
    expect(data(reply)).toMatchObject({ blockIds: ['first', 'vectors', 'missing', 'T-07'] });
    const text = markdown(reply);
    expect(text).toContain('验证 V07 和 V08。');
    expect(text).toContain('~~~csv\nV07,丢弃\r\nV08,解析\n~~~');
    expect(text).toContain('无法读取工作簿引用');
    expect(text).not.toContain('新版值');
    expect(text).not.toContain('V09');
    expect(text).not.toContain(hiddenBody);
  } finally {
    await studio.close();
  }
});

async function largeDocumentPng() {
  const { pngImage } = await import('../fixtures/board-image-bytes.js');
  const comment = Buffer.from('Comment\0' + 'X'.repeat(32 * 1024));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(comment.length);
  const commentCrc = Buffer.from('1f2d8455', 'hex');
  return Buffer.concat([
    pngImage.subarray(0, -12),
    length,
    Buffer.from('tEXt'),
    comment,
    commentCrc,
    pngImage.subarray(-12),
  ]);
}

test('reads a single saved image outside the raw block budget without duplicating its bytes', async () => {
  const studio = await connect();
  const outsider = await connect('document-image-outsider');
  try {
    const png = await largeDocumentPng();
    expect(png.byteLength).toBeGreaterThan(32 * 1024);
    const image = {
      kind: 'image',
      id: 'capture',
      caption: '接收窗口',
      mimeType: 'image/png',
      base64: png.toString('base64'),
    };
    const { documentId, revision } = data<DocumentSummary>(
      await saveFixture(studio, [...blocks, image]),
    );
    const target = { documentId, revision };
    const context = await readRange(studio, target, { blockIds: [image.id] });
    expect(JSON.stringify(context)).not.toContain(image.base64);
    const request = data<{ media: Record<string, unknown>[] }>(context).media[0]!;
    expect(request).toEqual({ ...target, action: 'image', blockId: image.id });
    const raw = await studio.call('document_read', {
      ...target,
      action: 'blocks',
      blockIds: [image.id],
    });
    expect(raw.structuredContent).toMatchObject({ error: { code: 'TOO_LARGE' } });
    const head = data<DocumentSummary>(
      await studio.call('document_write', {
        action: 'replace_blocks',
        commandId: 'remove-image-after-handoff',
        documentId,
        expectedRevision: revision,
        blocks: [{ id: image.id, kind: 'text', markdown: '新版本已移除截图' }],
      }),
    );
    const result = await studio.call('document_read', request);
    expect(result.content).toEqual([
      { type: 'image', mimeType: image.mimeType, data: image.base64 },
    ]);
    expect(data(result)).toMatchObject({
      ...target,
      headRevision: head.revision,
      blockId: image.id,
      caption: image.caption,
      mimeType: image.mimeType,
    });
    expect(JSON.stringify(result.structuredContent)).not.toContain(image.base64);
    for (const invalid of [
      { ...request, revision: head.revision },
      { ...request, blockId: 'diagram' },
      { ...request, blockIds: [image.id] },
    ]) {
      const rejected = await studio.call('document_read', invalid);
      expect(rejected.structuredContent).toMatchObject({ error: { code: 'INVALID_ARGUMENT' } });
    }
    const denied = await outsider.call('document_read', request);
    expect(denied.isError).toBe(true);
    expect(JSON.stringify(denied)).not.toContain(image.base64);
  } finally {
    await Promise.all([studio.close(), outsider.close()]);
  }
});
