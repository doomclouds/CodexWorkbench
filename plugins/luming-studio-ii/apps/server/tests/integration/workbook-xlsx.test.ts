import assert from 'node:assert/strict';
import {
  WorkbookChartType,
  WorkbookService,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { callWhiteboard } from '../support/whiteboard-client.js';
import { useWhiteboardTestServer } from './whiteboard-test-server.js';

const server = useWhiteboardTestServer();
const methods = WorkbookService.method;
const owner = 'workbook-owner';

function text(value: string) {
  return { value: { case: 'text' as const, value } };
}

function number(value: number) {
  return { value: { case: 'number' as const, value } };
}

function boolean(value: boolean) {
  return { value: { case: 'boolean' as const, value } };
}

test('XLSX retains ordered sheets, frozen headers, rows and typed values', async () => {
  const description = '确认报文校验通过后回填设备状态。'.repeat(8);
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'create-protocol',
    title: '通讯协议',
    sheets: [
      {
        name: '通讯 & 字段 _x0041_x0041_123456789',
        columnNames: ['字段号', '说明', '数值', '确认'],
        rows: [
          { values: [text('0012'), text('=1+2'), number(0), boolean(false)] },
          { values: [{}, text(' <&_x0041_\r\n中文> '), number(12.5), boolean(true)] },
          { values: [{}, text(description)] },
          { values: [{}, {}, {}, {}] },
        ],
      },
      {
        name: '指令',
        columnNames: ['指令', '用途'],
        rows: [{ values: [text('123456789012345678901'), text('检查协议标识符')] }],
      },
    ],
  });
  assert.ok(workbook);
  const { content, fileName } = await callWhiteboard(
    server.address,
    owner,
    methods.exportWorkbook,
    {
      workbookId: workbook.workbookId,
      revision: workbook.revision,
    },
  );
  expect(fileName).toBe('通讯协议.xlsx');
  const entries = unzipSync(content);
  function xml(name: string) {
    return strFromU8(entries[name]!);
  }

  const workbookXml = xml('xl/workbook.xml');
  expect(workbookXml).toMatch(
    /name="通讯 &amp; 字段 _x005F_x0041_x005F_x0041_123456789".*name="指令"/u,
  );
  const sheet = xml('xl/worksheets/sheet1.xml');
  expect(sheet).toContain('state="frozen"');
  expect(sheet).toContain('ySplit="1"');
  expect(sheet).toContain('topLeftCell="A2"');
  expect(sheet).toMatch(/<c r="A2"[^>]* t="s"[^>]*><v>\d+<\/v><\/c>/u);
  expect(sheet).toMatch(/<c r="B2"[^>]* t="s"[^>]*><v>\d+<\/v><\/c>/u);
  expect(sheet).toMatch(/<c r="C2"[^>]*><v>0<\/v><\/c>/u);
  expect(sheet).toMatch(/<c r="D2"[^>]* t="b"[^>]*><v>0<\/v><\/c>/u);
  expect(sheet).toMatch(/<c r="C3"[^>]*><v>12.5<\/v><\/c>/u);
  expect(sheet).toMatch(/<c r="D3"[^>]* t="b"[^>]*><v>1<\/v><\/c>/u);
  expect(sheet).toContain('<row r="5"');
  expect(sheet).not.toContain('<f>');
  expect(sheet).toContain('width="52"');
  expect(Number(sheet.match(/<row r="4" ht="(\d+)"/u)?.[1])).toBeGreaterThan(40);
  const styles = xml('xl/styles.xml');
  expect(styles).toContain('rgb="FF263748"');
  expect(styles).toContain('wrapText="1"');
  const strings = xml('xl/sharedStrings.xml');
  expect(strings).toContain('>字段号<');
  expect(strings).toContain('>0012<');
  expect(strings).toContain('>=1+2<');
  expect(strings).toContain(' &lt;&amp;_x005F_x0041__x000D_\n中文&gt; ');
  expect(strings).toContain('>123456789012345678901<');
});

test('XLSX keeps live ledger formulas, currency, editable lists and four native charts', async () => {
  const ledger = [
    ['项目预付款', '收入', null, 8000],
    ['设备租赁', '支出', 1200, null],
    ['现场交通', '支出', 320, null],
    ['阶段回款', '收入', null, 3500],
    ['联调材料', '支出', 680, null],
    ['场地费用', '支出', 900, null],
    ['验收尾款', '收入', null, 2500],
  ] as const;
  const rows = ledger.map(([title, category, expense, income], index) => {
    const line = index + 2;
    return [
      text(title),
      text(category),
      expense === null ? {} : number(expense),
      income === null ? {} : number(income),
      formula(
        index ? '=E' + String(line - 1) + '+D' + String(line) + '-C' + String(line) : '=D2-C2',
      ),
    ];
  });
  rows.push([text('合计'), {}, formula('=SUM(C2:C8)'), formula('=SUM(D2:D8)'), formula('=E8')]);
  const { workbook } = await callWhiteboard(server.address, owner, methods.createWorkbook, {
    commandId: 'create-ledger-for-xlsx',
    title: '项目收支明细',
    sheets: [
      {
        name: '收支明细',
        columnNames: ['摘要', '类别', '支出金额', '收入金额', '余额'],
        rows: rows.map((values) => ({ values })),
      },
      {
        name: '月度汇总',
        columnNames: ['标签', '净额'],
        rows: [{ values: [text('本月'), formula("='收支明细'!E9")] }],
      },
    ],
  });
  assert.ok(workbook);
  const { workbookId, revision } = workbook;
  const snapshots = await Promise.all(
    workbook.sheets.map(async (sheet) => {
      const range = await callWhiteboard(server.address, owner, methods.readWorkbookRange, {
        workbookId,
        sheetId: sheet.sheetId,
      });

      return { sheetId: sheet.sheetId, name: sheet.name, columns: sheet.columns, rows: range.rows };
    }),
  );
  const [ledgerSheet, summary] = snapshots;
  assert.ok(ledgerSheet && summary);
  const nativeJson = JSON.stringify({
    celldata: [
      { r: 0, c: 4, v: { ct: { fa: '¥#,##0.00', t: 'n' } } },
      { r: 2, c: 3, v: { ct: { fa: '¥#,##0.00', t: 'n' } } },
      { r: 7, c: 4, v: { ct: { fa: '¥#,##0.00', t: 'n' }, ht: 2 } },
      { r: 8, c: 4, v: { ct: { fa: '"¥"#,##0.00', t: 'n' }, bl: 1, bg: '#EDEAE0' } },
    ],
    config: {
      columnlen: { '4': 125 },
      rowlen: { '8': 34 },
      borderInfo: [
        rangeBorder('border-all', '#b45f06', '4', [1, 2], [0, 1]),
        rangeBorder('border-slash', '#254778', '3', [1, 1], [0, 0]),
        rangeBorder('border-outside', '#2e6662', '8', [2, 3], [3, 4]),
        rangeBorder('border-slash', '#2e6662', '8', [3, 3], [4, 4]),
        rangeBorder('border-none', '#000', '1', [3, 3], [4, 4]),
        rangeBorder('border-all', '#b45f06', '4', [4, 4], [1, 1]),
        {
          rangeType: 'cell',
          value: { row_index: 4, col_index: 1, l: { color: '#036', style: 3 } },
        },
        rangeBorder('border-bottom', '#851206', '7', [4, 4], [1, 1]),
        rangeBorder('border-slash', '#5d6322', '4', [7, 7], [4, 4]),
        rangeBorder('border-slash', '#116630', '8', [11, 11], [7, 7]),
      ],
    },
    frozen: { type: 'row' },
    dataVerification: Object.fromEntries(
      ledger.map((_, i) => [
        String(i + 1) + '_1',
        { type: 'dropdown', value1: '收入,支出', prohibitInput: true },
      ]),
    ),
  });
  const chartTypes = [
    WorkbookChartType.COLUMN,
    WorkbookChartType.BAR,
    WorkbookChartType.LINE,
    WorkbookChartType.PIE,
  ];
  const charts = chartTypes.map((type, index) => ({
    id: 'ledger-chart-' + String(index + 1),
    title: '收支 & 余额',
    type,
    source: { startRow: 0, endRow: 7, startColumn: 0, endColumn: 4 },
    position:
      type === WorkbookChartType.LINE
        ? { row: 3, column: 6, offsetX: 12.5, offsetY: 18.25 }
        : { row: 0, column: 5 + index * 6 },
  }));
  const saved = await callWhiteboard(server.address, owner, methods.updateWorkbook, {
    commandId: 'format-and-chart-ledger',
    workbookId,
    expectedRevision: revision,
    operation: {
      case: 'replaceSheets',
      value: { sheets: [{ ...ledgerSheet, nativeJson, charts }, summary] },
    },
  });
  const { content } = await callWhiteboard(server.address, owner, methods.exportWorkbook, {
    workbookId,
    revision: saved.workbook?.revision,
  });
  const entries = unzipSync(content);
  function xml(name: string) {
    return strFromU8(entries[name]!);
  }

  const mainSheet = xml('xl/worksheets/sheet1.xml');
  expect(mainSheet).toMatch(/<c r="E8"[^>]*><f>E7\+D8-C8<\/f><v>10900<\/v><\/c>/u);
  expect(mainSheet).toMatch(/<c r="D9"[^>]*><f>SUM\(D2:D8\)<\/f><v>14000<\/v><\/c>/u);
  expect(mainSheet).toMatch(/<c r="C9"[^>]*><f>SUM\(C2:C8\)<\/f><v>3100<\/v><\/c>/u);
  expect(mainSheet).toContain(
    'sqref="B2 B3 B4 B5 B6 B7 B8"><formula1>&quot;收入,支出&quot;</formula1>',
  );
  expect(mainSheet.indexOf('<dataValidations')).toBeLessThan(mainSheet.indexOf('<drawing'));
  expect(mainSheet).toContain('topLeftCell="A2"');
  expect(mainSheet).toContain('r:id="rId-drawing-1"');
  expect(xml('xl/styles.xml')).toContain('formatCode="&quot;¥&quot;#,##0.00"');
  expect(xml('xl/styles.xml')).toContain('formatCode="[$¥-804]#,##0.00"');
  expect(xml('xl/styles.xml')).toContain('rgb="FFEDEAE0"');
  expectExportedBorders(mainSheet, xml('xl/styles.xml'));
  expect(xml('xl/workbook.xml')).toContain('fullCalcOnLoad="1"');
  expect(xml('xl/worksheets/sheet2.xml')).toMatch(/<f>收支明细!E9<\/f><v>10900<\/v>/u);
  const types = ['<c:barDir val="col"/>', '<c:barDir val="bar"/>', '<c:lineChart>', '<c:pieChart>'];
  for (const [index, type] of types.entries()) {
    const name = 'chart1_' + String(index + 1) + '.xml';
    expect(xml('[Content_Types].xml')).toContain('PartName="/xl/charts/' + name + '"');
    expect(xml('xl/drawings/_rels/drawing1.xml.rels')).toContain('Target="../charts/' + name + '"');
    const chart = xml('xl/charts/' + name);
    expect(chart).toContain(type);
    expect(chart).toContain('收支 &amp; 余额');
    expect(chart).toContain('!$A$2:$A$8');
    expect(chart).toContain('!$C$2:$C$8');
  }
  expect(xml('xl/charts/chart1_3.xml')).toContain('<c:v>10900</c:v>');
  const drawing = xml('xl/drawings/drawing1.xml');
  expect(drawing.match(/<xdr:oneCellAnchor>/gu)).toHaveLength(4);
  expect(drawing).toContain(
    '<xdr:col>5</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff>',
  );
  expect(drawing).toMatch(
    /<xdr:col>6<\/xdr:col><xdr:colOff>119063<\/xdr:colOff><xdr:row>3<\/xdr:row><xdr:rowOff>173831<\/xdr:rowOff>[^]*?r:id="rId3"/u,
  );
});

function formula(expression: string) {
  return { formula: expression };
}

function rangeBorder(
  borderType: string,
  color: string,
  style: string,
  row: readonly [number, number],
  column: readonly [number, number],
) {
  return { rangeType: 'range', borderType, color, style, range: [{ row, column }] };
}

function cellBorderXml(worksheet: string, styles: string, address: string) {
  const cell = [...worksheet.matchAll(/<c r="([A-Z]+[0-9]+)" s="([0-9]+)"/gu)].find(
    (match) => match[1] === address,
  );
  assert.ok(cell, 'Expected a styled cell at ' + address);
  const cellStyleXml = /<cellXfs[^>]*>([\s\S]+?)<\/cellXfs>/u.exec(styles)?.[1] ?? '';
  const style = [...cellStyleXml.matchAll(/<xf\b[^>]*>/gu)][Number(cell[2])]?.[0] ?? '';
  const borderId = Number(/borderId="([0-9]+)"/u.exec(style)?.[1] ?? 0);
  return [...styles.matchAll(/<border(?:\s[^>]*)?>[\s\S]*?<\/border>/gu)][borderId]?.[0] ?? '';
}

function expectExportedBorders(sheet: string, styles: string) {
  const all = cellBorderXml(sheet, styles, 'A2');
  for (const side of ['left', 'right', 'top', 'bottom']) {
    expect(all).toContain('<' + side + ' style="dashed"><color rgb="FFB45F06"/>');
  }
  expect(all).toContain('<border diagonalDown="1">');
  expect(all).toContain('<diagonal style="dotted"><color rgb="FF254778"/>');
  expect(all).not.toContain('diagonalUp="1"');
  const outside = cellBorderXml(sheet, styles, 'D3');
  expect(outside).toContain('<left style="medium"><color rgb="FF2E6662"/>');
  expect(outside).toContain('<top style="medium"><color rgb="FF2E6662"/>');
  expect(outside).not.toContain('<right style="medium">');
  const cleared = cellBorderXml(sheet, styles, 'E4');
  expect(cleared).not.toContain('style=');
  expect(cleared).not.toContain('<color');
  expect(cleared).not.toContain('diagonalDown=');
  const superseded = cellBorderXml(sheet, styles, 'B5');
  expect(superseded).toContain('<left style="dotted"><color rgb="FF003366"/>');
  expect(superseded).toContain('<bottom style="double"><color rgb="FF851206"/>');
  expect(superseded).not.toContain('FFB45F06');
  const amount = cellBorderXml(sheet, styles, 'E8');
  expect(amount).toContain('<border diagonalDown="1">');
  expect(amount).toContain('<diagonal style="dashed"><color rgb="FF5D6322"/>');
  const blank = cellBorderXml(sheet, styles, 'H12');
  expect(blank).toContain('<border diagonalDown="1">');
  expect(blank).toContain('<diagonal style="medium"><color rgb="FF116630"/>');
}
