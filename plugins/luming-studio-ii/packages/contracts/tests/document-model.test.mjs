import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeDocumentImage,
  documentMarkdown,
  documentOutline,
  DocumentSelectionError,
  parseDocumentContent,
  selectDocumentBlocks,
  selectDocumentTaskBlocks,
} from '../src/document-model.ts';

const heading = (id, level, text) => ({ id, kind: 'heading', level, text });
const body = (id, markdown) => ({ id, kind: 'text', markdown });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40"><path d="M0 0L10 20Z"/></svg>';
const screenshot = {
  id: 'screenshot',
  kind: 'image',
  mimeType: 'image/png',
  caption: '失败状态',
  base64: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAFElEQVR4nGN0aDjAwMDAxAAGUAoAHFQBhrzYfPQAAAAASUVORK5CYII=',
};
const source = {
  kind: 'workbook',
  workbookId: 'protocol-examples',
  sheetId: 'vectors',
  address: 'D8:E9',
  revision: '9007199254740993',
};
const plan = {
  blocks: [
    heading('protocol', 1, '通讯协议'),
    heading('receiver', 2, '接收流程'),
    heading('checksum', 3, '校验失败'),
    body('rule', '失败后 **丢弃当前帧**，继续解析下一帧。'),
    { id: 'flow', kind: 'figure', caption: '图 3 接收端校验流程', svg },
    { id: 'vectors', kind: 'reference', label: '测试向量', source },
    { id: 'T-07', kind: 'task', title: '实现校验失败处理', markdown: '验证 V07 和 V08。', relatedBlockIds: ['rule', 'vectors'] },
    heading('timeout', 3, '超时处理'),
    body('unrelated', '超时后重新发送。'),
  ],
};

test('round-trips stable document blocks and keeps heading levels in document order', () => {
  const content = parseDocumentContent(JSON.parse(JSON.stringify(plan)));
  assert.deepEqual(content, plan);
  assert.deepEqual(documentOutline(content.blocks).map(({ id, level }) => [id, level]), [
    ['protocol', 1], ['receiver', 2], ['checksum', 3], ['timeout', 3],
  ]);
  assert.deepEqual(parseDocumentContent({ blocks: [] }), { blocks: [] });
});

test('returns only the selected section, ordered explicit blocks, and task evidence', () => {
  const content = parseDocumentContent(plan);
  const section = selectDocumentBlocks(content, { sectionId: 'checksum' });
  assert.deepEqual(section.map(({ id }) => id), ['checksum', 'rule', 'flow', 'vectors', 'T-07']);
  assert.deepEqual(
    selectDocumentBlocks(content, { blockIds: ['flow', 'rule'] }).map(({ id }) => id),
    ['rule', 'flow'],
  );
  const taskBlocks = selectDocumentBlocks(content, { taskId: 'T-07' });
  assert.deepEqual(taskBlocks, selectDocumentTaskBlocks(content, 'T-07'));
  const task = documentMarkdown(taskBlocks);
  assert.match(task, /丢弃当前帧/u);
  assert.match(task, /D8:E9/u);
  assert.match(task, /9007199254740993/u);
  assert.match(task, /T-07/u);
  assert.match(task, /V07 和 V08/u);
  assert.doesNotMatch(task, /超时后重新发送/u);
  assert.throws(() => selectDocumentBlocks(content, { blockIds: ['missing'] }), DocumentSelectionError);
  assert.throws(() => selectDocumentBlocks(content, { sectionId: 'rule' }), DocumentSelectionError);
  assert.throws(() => selectDocumentBlocks(content, { blockIds: [] }), DocumentSelectionError);
});

test('slices only the selected UTF-16 range and rejects an offset inside a Unicode character', () => {
  const content = parseDocumentContent({ blocks: [body('first', 'A中🐱B'), body('last', '测试通过')] });
  const same = selectDocumentBlocks(content, {
    range: { startBlockId: 'first', endBlockId: 'first', startOffset: 1, endOffset: 4 },
  });
  assert.equal(documentMarkdown(same), '中🐱');
  const multiple = selectDocumentBlocks(content, {
    range: { startBlockId: 'first', endBlockId: 'last', startOffset: 4, endOffset: 2 },
  });
  assert.equal(documentMarkdown(multiple), 'B\n\n测试');
  assert.throws(() => selectDocumentBlocks(content, {
    range: { startBlockId: 'first', endBlockId: 'first', startOffset: 3, endOffset: 4 },
  }), DocumentSelectionError);
  assert.throws(() => selectDocumentBlocks(content, {
    range: { startBlockId: 'last', endBlockId: 'first' },
  }), DocumentSelectionError);
  assert.throws(() => selectDocumentBlocks(content, {
    range: { startBlockId: 'first', endBlockId: 'first', startOffset: 1, endOffset: 1 },
  }), DocumentSelectionError);
});

test('keeps SVG out of agent Markdown and includes a relative image path for export', () => {
  const content = parseDocumentContent(plan);
  const markdown = documentMarkdown(content.blocks);
  assert.match(markdown, /### 校验失败/u);
  assert.match(markdown, /图 3 接收端校验流程/u);
  assert.doesNotMatch(markdown, /<svg/u);
  const exported = documentMarkdown(content.blocks, { figurePath: (figure) => `assets/${figure.id}.svg` });
  assert.match(exported, /!\[图 3 接收端校验流程\]\(assets\/flow\.svg\)/u);
  const table = { id: 'budget', kind: 'table', headers: ['输入', '预期'], rows: [['0 | 1', '*字面文字*']] };
  assert.equal(documentMarkdown(parseDocumentContent({ blocks: [table] }).blocks),
    '| 输入 | 预期 |\n| --- | --- |\n| 0 \\| 1 | \\*字面文字\\* |');
});

test('recognizes pasted image data and omits the binaries from Markdown context', () => {
  const content = parseDocumentContent({ blocks: [screenshot] });
  assert.deepEqual(content.blocks, [screenshot]);
  const { data, width, height } = decodeDocumentImage(screenshot);
  assert.deepEqual([width, height], [2, 3]);
  assert.equal(data[0], 0x89);
  assert.equal(documentMarkdown(content.blocks), '失败状态 · 图片 `screenshot`');
  assert.match(
    documentMarkdown(content.blocks, { imagePath: () => 'assets/screenshot.png' }),
    /!\[失败状态\]\(assets\/screenshot\.png\)/u,
  );
  assert.throws(() => parseDocumentContent({ blocks: [{ ...screenshot, mimeType: 'image/jpeg' }] }));
  assert.throws(() => parseDocumentContent({ blocks: [{ ...screenshot, base64: 'a'.repeat(1024 * 1024 + 4) }] }));
  assert.throws(() => parseDocumentContent({ blocks: [{ ...screenshot, base64: screenshot.base64.slice(0, -12) }] }));
});

test('rejects malformed content, unstable targets, and SVG that fetches or executes', () => {
  const invalidBlocks = [
    [heading('same', 1, '一'), body('same', '重复')],
    [heading('level', 4, '未支持的标题')],
    [{ id: 'table', kind: 'table', headers: ['字段'], rows: [['多余', '列']] }],
    [{ id: 'ref', kind: 'reference', label: '表', source: { ...source, address: 'B0' } }],
    [{ id: 'ref', kind: 'reference', label: '表', source: { ...source, revision: 2 } }],
    [{ id: 'task', kind: 'task', title: '验证', markdown: '', relatedBlockIds: ['missing'] }],
    [{ id: 'image', kind: 'figure', caption: '', svg: '<svg><script>alert(1)</script></svg>' }],
    [{ id: 'image', kind: 'figure', caption: '', svg: '<svg><use href="https://example.com/a.svg#mark"/></svg>' }],
    [{ id: 'image', kind: 'figure', caption: '', svg: '<svg><path style="fill:url(&#x68;ttps://example.com/x)"/></svg>' }],
    [{ id: 'image', kind: 'figure', caption: '', svg: '<svg><g></svg>' }],
  ];

  for (const blocks of invalidBlocks) {
    assert.throws(() => parseDocumentContent({ blocks }), Error, JSON.stringify(blocks));
  }
});
