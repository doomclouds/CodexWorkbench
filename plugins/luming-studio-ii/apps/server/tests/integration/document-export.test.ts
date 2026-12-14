import assert from 'node:assert/strict';
import {
  parseDocumentContent,
  type DocumentContent,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import {
  DocumentExportFormat,
  DocumentService,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { callWhiteboard } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const methods = DocumentService.method;
const owner = 'document-export-owner';
let command = 0;

const formats = {
  docx: DocumentExportFormat.DOCX,
  markdown: DocumentExportFormat.MARKDOWN,
  html: DocumentExportFormat.HTML,
} as const;

async function exportDocument(
  title: string,
  content: DocumentContent,
  format: keyof typeof formats,
) {
  command += 1;
  const { document } = await callWhiteboard(server.address, owner, methods.createDocument, {
    commandId: 'create-document-' + command,
    title,
    blocksJson: JSON.stringify(content),
  });
  assert.ok(document?.entry);
  return callWhiteboard(server.address, owner, methods.exportDocument, {
    documentId: document.entry.documentId,
    revision: document.revision,
    format: formats[format],
  });
}

const svg =
  '<svg viewBox="0 0 320 120"><rect width="320" height="120" fill="#ececec"/><text x="30" y="63" fill="#2d3142">接收数据</text></svg>';
const protocol = parseDocumentContent({
  blocks: [
    { id: 'h-main', kind: 'heading', level: 1, text: '接收流程' },
    { id: 'h-child', kind: 'heading', level: 2, text: '异常处理' },
    { id: 'h-leaf', kind: 'heading', level: 3, text: '校验失败' },
    {
      id: 'rule',
      kind: 'text',
      markdown:
        '**丢弃当前帧**，继续解析 `nextFrame()`。\n\n3. 输入坏帧\n4. 输入有效帧\n\n[协议参考](https://example.com/guide)',
    },
    { id: 'flow', kind: 'figure', caption: '图 3 接收流程', svg },
    {
      id: 'tests',
      kind: 'table',
      headers: ['用例', '输入', '预期结果'],
      rows: [
        ['V07', '00 | 7E', '丢弃'],
        ['V08', '00 07', '接受'],
      ],
    },
    { id: 'T-07', kind: 'task', title: '处理校验失败', markdown: '验证 V07 和 V08。' },
  ],
});

test('Word applies engineering layout to native headings, table cells and captions', async () => {
  const file = await exportDocument('验收手册', protocol, 'docx');
  expect(file.filename).toBe('验收手册.docx');
  expect(file.contentType).toBe(
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  );
  const entries = unzipSync(file.content);
  const document = strFromU8(entries['word/document.xml']!);
  for (const style of [
    'Title',
    'Heading1',
    'Heading2',
    'Heading3',
    'StudioTableText',
    'Caption',
    'StudioTaskTitle',
    'StudioTaskBody',
  ]) {
    expect(document).toContain('<w:pStyle w:val="' + style + '"/>');
  }

  const styles = strFromU8(entries['word/styles.xml']!);
  const header = strFromU8(entries['word/header1.xml']!);
  const footer = strFromU8(entries['word/footer1.xml']!);
  expect(header).toContain('<w:pStyle w:val="StudioRunningTitle"/>');
  expect(header).toContain('>验收手册<');
  expect(footer).toContain('>PAGE<');
  expect(styles).toContain('w:color="345D86"');
  expect(styles).toContain('w:color="C9D5E0"');
  expect(styles).toContain('w:eastAsia="Microsoft YaHei"');
  expect(styles).toContain('<w:outlineLvl w:val="2"/>');
  expect(document).toContain('w:fill="E9EFF5"');
  expect(document).toContain('<w:insideV w:val="nil"/>');
  expect(document).toMatch(/<w:insideH[^>]+w:color="D3D9DB"/u);
  expect(document).toContain('<w:b/>');
  expect(document).toContain('<w:tbl>');
  expect(document).toContain('<w:tblHeader/>');
  expect(document).toContain('>00 | 7E<');
  expect(document).toContain('T-07');
  expect(document).toContain('<w:numPr>');
  expect(strFromU8(entries['word/numbering.xml']!)).toContain('<w:start w:val="3"/>');
  expect(strFromU8(entries['word/_rels/document.xml.rels']!)).toContain(
    'https://example.com/guide',
  );
  const assets = Object.entries(entries).filter(([filename]) => filename.startsWith('word/media/'));
  const original = assets.find(([filename]) => filename.endsWith('.svg'))?.[1];
  const compatibilityImage = assets.find(([filename]) => filename.endsWith('.png'))?.[1];
  assert.ok(original && compatibilityImage);
  expect(strFromU8(original)).toContain('接收数据');
  expect(Array.from(compatibilityImage.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});

test('Markdown stays a plain file until there are portable SVG assets', async () => {
  const text = await exportDocument('NUL', { blocks: protocol.blocks.slice(0, 4) }, 'markdown');
  expect(text.filename).toBe('文档-NUL.md');
  expect(strFromU8(text.content)).toContain('校验失败');
  const file = await exportDocument('../通讯协议', protocol, 'markdown');
  expect(file.filename).toBe('-通讯协议.zip');
  const entries = unzipSync(file.content);
  expect(Object.keys(entries).sort()).toEqual(['-通讯协议.md', 'assets/figure-1.svg']);
  const markdown = strFromU8(entries['-通讯协议.md']!);
  expect(markdown).toContain('![图 3 接收流程](assets/figure-1.svg)');
  expect(markdown).toContain('00 \\| 7E');
  expect(strFromU8(entries['assets/figure-1.svg']!)).toContain('接收数据');
});

test('offline HTML contains document navigation and images with no remote dependencies', async () => {
  const content = parseDocumentContent({
    blocks: [
      ...protocol.blocks,
      {
        id: 'offline',
        kind: 'text',
        markdown:
          '<script src="https://example.com/script.js"></script>\n\n![远程图](https://example.com/image.png) [点击](javascript:alert%281%29)',
      },
    ],
  });
  const file = await exportDocument('通讯 & 协议', content, 'html');
  const html = strFromU8(file.content);
  expect(file.filename).toBe('通讯 & 协议.html');
  expect(html).toContain('<title>通讯 &amp; 协议</title>');
  expect(html).toContain('<main><header><h1>通讯 &amp; 协议</h1></header>');
  expect(html).toContain('<section id="section-7" class="document-task">');
  expect(html).toContain('--accent: #345d86');
  expect(html).toContain('--table-head: #e9eff5');
  expect(html).toContain('<a href="#section-3" data-level="3">校验失败</a>');
  expect(html).toContain('<h4 id="section-3">校验失败</h4>');
  expect(html).toContain('<strong>丢弃当前帧</strong>');
  expect(html).toContain('<ol start="3">');
  expect(html).toContain('<td>00 | 7E</td>');
  expect(html).toContain('<figcaption>图 3 接收流程</figcaption>');
  const encoded = /src="data:image\/svg\+xml;base64,([^"]+)"/u.exec(html)?.[1];
  assert.ok(encoded);
  expect(Buffer.from(encoded, 'base64').toString()).toContain('接收数据');
  expect(html).not.toMatch(/<(script|iframe)\b/u);
  expect(html).not.toMatch(/(?:src="https?:|href="javascript:)/u);
});

test('saved task prerequisites and acceptance summaries appear in all document exports', async () => {
  const content = {
    blocks: [
      { id: 'T1', kind: 'task', title: '设计协议', markdown: '定义接口。', dependsOn: [] },
      {
        id: 'T2',
        kind: 'task',
        title: '实现接口',
        markdown: '实现协议。',
        dependsOn: ['T1'],
        acceptanceSummary: '坏帧后继续接收。',
      },
    ],
  } as const;

  for (const format of ['docx', 'html', 'markdown'] as const) {
    const file = await exportDocument('交接', content, format);
    const source = format === 'docx' ? unzipSync(file.content)['word/document.xml']! : file.content;
    const text = strFromU8(source);
    expect(text).toContain('前置任务：无');
    expect(text).toContain('前置任务：T1');
    expect(text).toContain('验收摘要：坏帧后继续接收。');
  }
});

test('an embedded screenshot survives each export as the original PNG', async () => {
  const base64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j+VsAAAAASUVORK5CYII=';
  const content = parseDocumentContent({
    blocks: [
      { id: 'screenshot', kind: 'image', caption: '回归截图', mimeType: 'image/png', base64 },
    ],
  });
  const png = Buffer.from(base64, 'base64');
  const docx = await exportDocument('验证', content, 'docx');
  const wordAssets = Object.entries(unzipSync(docx.content));
  const nativePicture = wordAssets.find(
    ([path]) => path.startsWith('word/media/') && path.endsWith('.png'),
  )?.[1];
  assert.ok(nativePicture);
  expect(Buffer.from(nativePicture)).toEqual(png);
  const markdown = await exportDocument('验证', content, 'markdown');
  const markdownAssets = unzipSync(markdown.content);
  expect(Buffer.from(markdownAssets['assets/figure-1.png']!)).toEqual(png);
  expect(strFromU8(markdownAssets['验证.md']!)).toContain('![回归截图](assets/figure-1.png)');
  const html = await exportDocument('验证', content, 'html');
  expect(strFromU8(html.content)).toContain('data:image/png;base64,' + base64);
});

async function createChangedWorkbook() {
  const workbooks = WorkbookService.method;
  const { workbook } = await callWhiteboard(server.address, owner, workbooks.createWorkbook, {
    title: '报文验收表',
    commandId: 'source-workbook',
    sheets: [
      {
        name: '测试向量',
        columnNames: ['用例', '预期结果'],
        rows: [
          {
            values: [
              { value: { case: 'text', value: 'V07' } },
              { value: { case: 'text', value: '确认版丢弃当前帧' } },
            ],
          },
        ],
      },
    ],
  });
  const sheetId = workbook?.sheets[0]?.sheetId;
  assert.ok(workbook && sheetId);
  const range = await callWhiteboard(server.address, owner, workbooks.readWorkbookRange, {
    workbookId: workbook.workbookId,
    sheetId,
  });
  const row = range.rows[0];
  const column = range.columns[1];
  assert.ok(row && column);
  await callWhiteboard(server.address, owner, workbooks.updateWorkbook, {
    commandId: 'edit-source-workbook',
    workbookId: workbook.workbookId,
    expectedRevision: workbook.revision,
    operation: {
      case: 'setCells',
      value: {
        sheetId,
        cells: [
          {
            rowId: row.rowId,
            columnId: column.columnId,
            value: { value: { case: 'text', value: '后来调整为保留当前帧' } },
          },
        ],
      },
    },
  });

  return {
    kind: 'workbook' as const,
    workbookId: workbook.workbookId,
    sheetId,
    address: 'A1:B2',
    revision: String(workbook.revision),
  };
}

test('all exports carry the pinned workbook range and identify an unavailable source version', async () => {
  const source = await createChangedWorkbook();
  const document = parseDocumentContent({
    blocks: [
      { id: 'pinned-range', kind: 'reference', label: '保留的用例', source },
      {
        id: 'missing-range',
        kind: 'reference',
        label: '已无法读取的用例',
        source: { ...source, revision: '999' },
      },
    ],
  });
  const docx = await exportDocument('交接', document, 'docx');
  const files = unzipSync(docx.content);
  const markdown = await exportDocument('交接', document, 'markdown');
  const html = await exportDocument('交接', document, 'html');
  for (const output of [files['word/document.xml']!, markdown.content, html.content]) {
    const text = strFromU8(output);
    expect(text).toContain('确认版丢弃当前帧');
    expect(text).not.toContain('后来调整为保留当前帧');
    expect(text).toContain('已无法读取的用例');
    expect(text).toContain('r999');
    expect(text).toContain('无法读取此工作簿的保存版 r999');
  }
});
