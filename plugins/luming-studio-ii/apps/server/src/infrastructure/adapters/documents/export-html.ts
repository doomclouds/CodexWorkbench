import {
  documentMarkdown,
  type DocumentBlock,
} from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { escapeHtml, renderExportMarkdown } from './export-content.js';
import { documentFigure } from './export-figure.js';

const style = `
  :root {
    color: #212b35;
    background: #f3f1ed;
    font: 15px/1.78 "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    --accent: #345d86;
    --muted: #56646c;
    --rule: #c9d5e0;
    --table-rule: #d3d9db;
    --table-head: #e9eff5;
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: clamp(12px, 4vw, 48px); }
  main {
    max-width: 900px;
    margin: auto;
    padding: clamp(20px, 5vw, 66px);
    overflow-wrap: anywhere;
    background: #fff;
    border: 1px solid #d9d9d2;
    box-shadow: 0 3px 9px #332d2010;
  }
  header {
    padding: 8px 0 9px;
    border-block-start: 4px solid var(--accent);
    border-block-end: 1px solid var(--rule);
    color: var(--muted);
  }
  h1, h2, h3, h4 { font-weight: 650; line-height: 1.25; }
  h1 { margin: 0; font-size: 12px; font-weight: 500; }
  h2 { margin: 2rem 0 .55rem; font-size: 30px; }
  h3 { margin: 1.5rem 0 .45rem; font-size: 22px; }
  h4 { margin: 1.1rem 0 .4rem; font-size: 17px; }
  a { color: var(--accent); text-underline-offset: .18em; }
  nav { margin: .9rem 0 1.7rem; color: var(--muted); font-size: 13px; }
  nav a { display: block; width: fit-content; }
  nav a[data-level="2"] { margin-inline-start: 1.25rem; }
  nav a[data-level="3"] { margin-inline-start: 2.5rem; }
  p, ul, ol { margin: .55rem 0 .8rem; }
  .document-table { margin: 1.1rem 0; overflow-x: auto; }
  table { width: 100%; margin: 1.1rem 0; border-collapse: collapse; font-size: 13px; }
  .document-table > table { margin: 0; }
  th, td {
    padding: 8px 10px;
    border-block-end: 1px solid var(--table-rule);
    text-align: start;
    vertical-align: top;
  }
  th { color: #24323c; background: var(--table-head); font-weight: 650; }
  figure { margin: 1.5rem 0; text-align: center; }
  figure img { display: block; max-width: 100%; height: auto; margin: 0 auto; }
  figcaption { margin-top: .4rem; color: #62676b; font-size: 12px; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; }
  pre { padding: 1rem; overflow: auto; background: #f3f6f9; }
  blockquote, .document-task {
    margin: 1.15rem 0;
    padding-inline-start: 11px;
    border-inline-start: 2px solid var(--accent);
  }
  .document-task { font-size: 13px; }
  @media print {
    :root { background: #fff; print-color-adjust: exact; }
    body, main { padding: 0; }
    main { max-width: none; border: 0; box-shadow: none; }
    .document-table { overflow: visible; }
    nav, figure, tr { break-inside: avoid; }
    h2, h3, h4 { break-after: avoid; }
  }
`;

function figureMarkup(anchor: string, caption: string, mimeType: string, data: string) {
  const text = escapeHtml(caption);

  return (
    '<figure id="' +
    anchor +
    '"><img src="data:' +
    mimeType +
    ';base64,' +
    data +
    '" alt="' +
    text +
    '"><figcaption>' +
    text +
    '</figcaption></figure>'
  );
}

function tableMarkup(table: Extract<DocumentBlock, { kind: 'table' }>, anchor: string) {
  const headers = table.headers.map((value) => '<th scope="col">' + escapeHtml(value) + '</th>');
  const rows = table.rows.map((row) => {
    const cells = row.map((value) => '<td>' + escapeHtml(value).replaceAll('\n', '<br>') + '</td>');
    return '<tr>' + cells.join('') + '</tr>';
  });

  return (
    '<div class="document-table"><table id="' +
    anchor +
    '"><thead><tr>' +
    headers.join('') +
    '</tr></thead><tbody>' +
    rows.join('') +
    '</tbody></table></div>'
  );
}

function articleBlock(block: DocumentBlock, anchor: string) {
  if (block.kind === 'heading') {
    const level = block.level + 1;
    return '<h' + level + ' id="' + anchor + '">' + escapeHtml(block.text) + '</h' + level + '>';
  }
  if (block.kind === 'figure') {
    const data = Buffer.from(documentFigure(block).markup).toString('base64');
    return figureMarkup(anchor, block.caption, 'image/svg+xml', data);
  }
  if (block.kind === 'image') {
    return figureMarkup(anchor, block.caption, block.mimeType, block.base64);
  }
  if (block.kind === 'table') {
    return tableMarkup(block, anchor);
  }

  const styleClass = block.kind === 'task' ? ' class="document-task"' : '';
  return (
    '<section id="' +
    anchor +
    '"' +
    styleClass +
    '>' +
    renderExportMarkdown(documentMarkdown([block])) +
    '</section>'
  );
}

export function exportDocumentHtml(title: string, blocks: readonly DocumentBlock[]) {
  const anchors = blocks.map((_, index) => 'section-' + (index + 1));
  const navigation = blocks.flatMap((block, index) => {
    if (block.kind !== 'heading') {
      return [];
    }

    return (
      '<a href="#' +
      anchors[index] +
      '" data-level="' +
      block.level +
      '">' +
      escapeHtml(block.text) +
      '</a>'
    );
  });
  const body = blocks.map((block, index) => articleBlock(block, anchors[index]!)).join('');
  const name = escapeHtml(title);
  const toc = navigation.length ? '<nav aria-label="目录">' + navigation.join('') + '</nav>' : '';

  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">" +
    '<title>' +
    name +
    '</title><style>' +
    style +
    '</style></head><body><main><header><h1>' +
    name +
    '</h1></header>' +
    toc +
    body +
    '</main></body></html>'
  );
}
