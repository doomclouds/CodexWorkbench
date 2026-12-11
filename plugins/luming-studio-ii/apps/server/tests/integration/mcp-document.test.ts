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
