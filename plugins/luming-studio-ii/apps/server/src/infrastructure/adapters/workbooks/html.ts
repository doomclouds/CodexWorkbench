import {
  WorkbookError,
  type WorkbookCell,
  type WorkbookSheet,
  type WorkbookSnapshot,
} from '../../../modules/workbooks/domain/index.js';
import { visiblePixels, workbookCellStyle, workbookCellText } from './html-format.js';
import { nativeMetadata, record } from './xlsx-format.js';
import { cellAddress, escapeXml as escapeHtml } from './xlsx-xml.js';

const maximumFileBytes = 32 * 1024 * 1024;

type Append = (html: string) => void;
type CellStyle = Record<string, unknown>;

const stylesheet = `
  *{box-sizing:border-box}
  body{margin:0;background:#f6f7f9;color:#172333;font:15px/1.55 system-ui,sans-serif}
  header,nav,main{padding-inline:clamp(16px,4vw,48px)}
  header{padding-block:24px 16px;background:white;border-bottom:1px solid #dce2e8}
  h1{margin:0;font-size:clamp(22px,4vw,32px);overflow-wrap:anywhere}
  h2{margin:0 0 12px;font-size:19px;overflow-wrap:anywhere}
  h3{margin:0;font-size:15px}
  header p{margin:4px 0 0;color:#49586b}
  nav{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:8px;padding-block:16px;background:#f6f7f9}
  nav a{padding:6px 12px;border:1px solid #b9c4d2;border-radius:6px;background:#fff;color:#233649;text-decoration:none;overflow-wrap:anywhere}
  nav a:hover,nav a:focus-visible{border-color:#a65b00;color:#814600}
  main{padding-bottom:24px}
  .sheet{display:none;scroll-margin-top:100px}
  .sheet:target,main:not(:has(.sheet:target)) .sheet:first-child{display:block}
  .grid{overflow:auto;border:1px solid #bcc6d2;border-radius:6px;background:white}
  table{table-layout:fixed;border-collapse:collapse}
  th,td{padding:6px 9px;border-bottom:1px solid #dce2e8;border-right:1px solid #dce2e8;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left;vertical-align:top}
  .blank-cells{background:var(--blank-grid) right/var(--table-width) 100% no-repeat}
  th{background:#263748;color:white}
  aside{margin-top:16px}
  aside ul{margin:6px 0 0;padding-inline-start:24px;overflow-wrap:anywhere}
  @media print{header,nav,main{padding-inline:0}nav{display:none}.sheet{display:block;break-before:page}.sheet:first-child{break-before:auto}.grid{overflow:visible}table{width:100%!important}th{color:black;background:white}}
`;

const chartTypes = { column: '柱状图', bar: '条形图', line: '折线图', pie: '饼图' } as const;

function chartSources(charts: WorkbookSheet['charts']) {
  if (!charts?.length) {
    return '';
  }

  const list = charts.map(({ title, type, source }) => {
    const start = cellAddress(source.startRow, source.startColumn);
    const end = cellAddress(source.endRow, source.endColumn);
    return '<li>' + escapeHtml(title || chartTypes[type]) + ' · ' + start + ':' + end + '</li>';
  });

  return '<aside><h3>图表源区域</h3><ul>' + list.join('') + '</ul></aside>';
}

function cellMarkup(cell: WorkbookCell, settings: CellStyle, header: boolean) {
  const value = cell !== null && typeof cell === 'object' ? cell.value : cell;
  const text = escapeHtml(workbookCellText(value, settings));
  const style = workbookCellStyle(settings, value);
  const styleAttribute = style ? ' style="' + style + '"' : '';
  return header
    ? '<th scope="col"' + styleAttribute + '>' + text + '</th>'
    : '<td' + styleAttribute + '>' + text + '</td>';
}

function rowStyles(entries: unknown) {
  const rows = new Map<number, Map<number, CellStyle>>();
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      const { r, c, v } = record(entry);
      if (typeof r === 'number' && typeof c === 'number') {
        const styles = rows.get(r) ?? new Map();
        styles.set(c, record(v));
        rows.set(r, styles);
      }
    }
  }

  return rows;
}

function blankGrid(widths: readonly number[]) {
  let edge = 0;
  const stops = [];
  for (const width of widths.slice(0, -1)) {
    const next = edge + width;
    stops.push('transparent ' + edge + 'px ' + Math.max(edge, next - 1) + 'px');
    stops.push('#dce2e8 ' + Math.max(edge, next - 1) + 'px ' + next + 'px');
    edge = next;
  }

  return 'linear-gradient(to right,' + [...stops, 'transparent ' + edge + 'px'].join(',') + ')';
}

function sheetTable(sheet: WorkbookSheet, append: Append) {
  const native = nativeMetadata(sheet.nativeJson);
  const config = record(native.config);
  const hiddenColumns = record(config.colhidden);
  const hiddenRows = record(config.rowhidden);
  const widths = record(config.columnlen);
  const heights = record(config.rowlen);
  const styles = rowStyles(native.celldata);
  const defaultWidth = visiblePixels(native.defaultColWidth, 164, 1_785);
  const defaultHeight = visiblePixels(native.defaultRowHeight, 32, 545);
  const columns = sheet.columns.map(({ name }, index) => ({
    index,
    name,
    width: visiblePixels(widths[index], defaultWidth, 1_785),
  }));
  const visible = columns.filter(({ index }) => hiddenColumns[index] == null);

  function row(index: number, values: readonly WorkbookCell[], header = false) {
    if (hiddenRows[index] != null) {
      return;
    }

    const height = visiblePixels(heights[index], defaultHeight, 545);
    const presentation = styles.get(index);
    const lastOccupied = Math.max(
      values.findLastIndex((value) => value !== null),
      ...(presentation?.keys() ?? []),
    );
    const contentColumns = header
      ? visible.length
      : visible.findLastIndex(({ index: column }) => column <= lastOccupied) + 1;
    const cells = visible
      .slice(0, contentColumns)
      .map(({ index: column }) =>
        cellMarkup(values[column] ?? null, presentation?.get(column) ?? {}, header),
      );
    const blankColumns = visible.length - contentColumns;
    const tail = blankColumns ? '<td class="blank-cells" colspan="' + blankColumns + '"></td>' : '';

    append('<tr style="height:' + height + 'px">' + cells.join('') + tail + '</tr>');
  }

  const colgroup = visible.map(({ width }) => '<col style="width:' + width + 'px">').join('');
  const width = visible.reduce((total, column) => total + column.width, 0);
  const grid =
    visible.length > 1 ? ';--blank-grid:' + blankGrid(visible.map((column) => column.width)) : '';
  append(
    '<div class="grid"><table style="--table-width:' +
      width +
      'px;width:var(--table-width)' +
      grid +
      '"><colgroup>' +
      colgroup +
      '</colgroup><thead>',
  );
  row(
    0,
    columns.map(({ name }) => name),
    true,
  );
  append('</thead><tbody>');
  for (const [index, { values }] of sheet.rows.entries()) {
    row(index + 1, values);
  }

  append('</tbody></table></div>');
}

export function exportWorkbookHtml(snapshot: WorkbookSnapshot): Uint8Array {
  const title = escapeHtml(snapshot.title);
  const activeSheetSelectors = snapshot.sheets.map(
    (_, index) => 'body:has(#sheet-' + index + ':target) nav a:nth-child(' + (index + 1) + ')',
  );
  const activeTabStyles =
    ['body:not(:has(.sheet:target)) nav a:first-child', ...activeSheetSelectors].join(',') +
    '{background:#fff0db;border-color:#a65b00;color:#814600}';
  const tabs = snapshot.sheets.map(
    ({ name }, index) => '<a href="#sheet-' + index + '">' + escapeHtml(name) + '</a>',
  );
  const parts: string[] = [];
  let bytes = 0;
  const append: Append = (part) => {
    bytes += Buffer.byteLength(part, 'utf8');
    if (bytes > maximumFileBytes) {
      throw new WorkbookError('tooLarge', '离线 HTML 超过 32 MiB。请改用 Excel 下载或缩小工作簿。');
    }

    parts.push(part);
  };

  append(
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">" +
      '<title>' +
      title +
      '</title><style>' +
      stylesheet +
      activeTabStyles +
      '</style></head><body><header><h1>' +
      title +
      '</h1><p>保存版本 r' +
      snapshot.revision +
      '</p></header><nav aria-label="工作表">' +
      tabs.join('') +
      '</nav><main>',
  );

  for (const [index, sheet] of snapshot.sheets.entries()) {
    append(
      '<section class="sheet" id="sheet-' + index + '"><h2>' + escapeHtml(sheet.name) + '</h2>',
    );
    sheetTable(sheet, append);
    append(chartSources(sheet.charts) + '</section>');
  }

  append('</main></body></html>');
  return new TextEncoder().encode(parts.join(''));
}
