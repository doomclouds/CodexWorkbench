import { expect, test } from 'vitest';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  ExportWorkbookRequestSchema,
  UpdateWorkbookRequestSchema,
  WorkbookChartType,
  WorkbookExportFormat,
  WorkbookService,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import {
  createWorkbookService,
  type WorkbookChart,
  type WorkbookSheetSnapshot,
} from '../../src/data/workbooks/index.js';

const chart: WorkbookChart = {
  id: 'balances',
  title: '余额',
  type: 'line',
  source: { startRow: 0, endRow: 2, startColumn: 0, endColumn: 1 },
  position: { row: 1, column: 3, offsetX: 18.5, offsetY: 7.25 },
};

const source: WorkbookSheetSnapshot[] = [
  {
    sheetId: 'ledger',
    name: '收支明细',
    columns: [
      { columnId: 'kind', name: '类别' },
      { columnId: 'balance', name: '余额' },
    ],
    rows: [
      { rowId: 'opening', values: ['0005', 8_400] },
      { rowId: 'settlement', values: ['=B2', { formula: '=B2+2500', value: 10_900 }] },
      { rowId: 'defaults', values: [false, 0] },
      { rowId: 'missing', values: [null, { formula: '=B4', value: null }] },
    ],
    nativeJson: JSON.stringify({
      dataVerification: { '1_0': { type: 'dropdown', value1: '收入,支出' } },
      frozen: { type: 'row' },
      config: { columnlen: { '1': 140 } },
      celldata: [{ r: 2, c: 1, v: { ct: { fa: '"¥"#,##0.00', t: 'n' }, bl: 1, ht: 2 } }],
    }),
    charts: [chart],
  },
];

test('encodes editor formulas separately from old text and restores chart definitions over protobuf', async () => {
  const editorService = createWorkbookService(async (path, request) => {
    expect(path).toBe('/luming.studio.v1.WorkbookService/UpdateWorkbook');
    const decoded = fromBinary(UpdateWorkbookRequestSchema, request);
    expect(decoded.expectedRevision).toBe(10n);
    expect(decoded.operation).toMatchObject({
      case: 'replaceSheets',
      value: {
        sheets: [
          {
            sheetId: 'ledger',
            charts: [{ id: chart.id, position: chart.position }],
            rows: [
              { values: [{ value: { case: 'text', value: '0005' } }, expect.anything()] },
              {
                values: [
                  { value: { case: 'text', value: '=B2' } },
                  { formula: '=B2+2500', value: { case: 'number', value: 10_900 } },
                ],
              },
              {
                values: [
                  { value: { case: 'boolean', value: false } },
                  { value: { case: 'number', value: 0 } },
                ],
              },
              {
                values: [
                  { value: { case: undefined } },
                  { formula: '=B4', value: { case: undefined } },
                ],
              },
            ],
          },
        ],
      },
    });

    if (decoded.operation.case === 'replaceSheets') {
      expect(decoded.operation.value.sheets[0]?.rows[1]?.values[0]?.formula).toBeUndefined();
    }
    const schema = WorkbookService.method.updateWorkbook.output;
    return toBinary(
      schema,
      create(schema, {
        workbook: {
          workbookId: 'workbook',
          revision: 11n,
          sheets: [
            {
              sheetId: 'ledger',
              charts: [
                { ...chart, type: WorkbookChartType.LINE },
                {
                  ...chart,
                  id: 'legacy',
                  type: WorkbookChartType.LINE,
                  position: { row: 4, column: 2 },
                },
              ],
            },
          ],
        },
      }),
    );
  });
  const saved = await editorService.update({
    workbookId: 'workbook',
    expectedRevision: 10n,
    commandId: 'save',
    operation: { kind: 'replaceSheets', sheets: source },
  });
  expect(saved.revision).toBe(11n);
  expect(saved.sheets[0]?.charts).toEqual([
    chart,
    { ...chart, id: 'legacy', position: { row: 4, column: 2, offsetX: 0, offsetY: 0 } },
  ]);
});

test('reuses presentation only for matching cell updates at the expected workbook revision', async () => {
  const requests: boolean[] = [];
  let revision = 8n;
  const service = createWorkbookService(async (path, request) => {
    expect(path).toBe('/luming.studio.v1.WorkbookService/UpdateWorkbook');
    const decoded = fromBinary(UpdateWorkbookRequestSchema, request);
    requests.push(decoded.includePresentation);
    const schema = WorkbookService.method.updateWorkbook.output;
    return toBinary(
      schema,
      create(schema, {
        workbook: {
          workbookId: 'book',
          revision,
          sheets: [
            {
              sheetId: 'ledger',
              nativeJson: decoded.includePresentation ? source[0]?.nativeJson : undefined,
              charts: decoded.includePresentation
                ? [{ ...chart, type: WorkbookChartType.LINE }]
                : [],
            },
          ],
        },
      }),
    );
  });
  const signal = new AbortController().signal;
  const edit = {
    workbookId: 'book',
    commandId: 'direct-edit',
    expectedRevision: 7n,
    operation: {
      kind: 'setCells' as const,
      sheetId: 'ledger',
      cells: [{ rowId: 'opening', columnId: 'balance', value: 44 }],
    },
  };
  const first = await service.update(edit, signal);
  expect(first.sheets[0]?.nativeJson).toBe(source[0]?.nativeJson);
  const second = {
    ...edit,
    commandId: 'change-balance',
    expectedRevision: 8n,
    reusePresentationFrom: first,
  };
  revision = 9n;
  const saved = await service.update(second, signal);
  expect(saved.sheets).toEqual(first.sheets);
  expect(await service.update(second, signal)).toEqual(saved);
  revision = 10n;
  await service.update({ ...second, expectedRevision: 9n }, signal);
  await service.update(
    { ...second, reusePresentationFrom: { ...first, workbookId: 'another' } },
    signal,
  );
  await service.update({ ...second, operation: { kind: 'replaceSheets', sheets: source } }, signal);
  const unexpected = await service.update(second, signal);
  expect(unexpected.sheets[0]?.nativeJson).toBeUndefined();
  expect(unexpected.sheets[0]?.charts).toEqual([]);
  expect(requests).toEqual([true, false, false, true, true, true, false]);
});

test('gives an actionable error when the downloaded HTML would be too large', async () => {
  const requestError = Object.assign(new Error('HTTP 413'), { status: 413 });
  const service = createWorkbookService(async (path, request) => {
    expect(path).toBe('/luming.studio.v1.WorkbookService/ExportWorkbook');
    expect(fromBinary(ExportWorkbookRequestSchema, request)).toMatchObject({
      workbookId: 'workbook',
      revision: 0n,
      format: WorkbookExportFormat.HTML,
    });

    throw requestError;
  });

  await expect(
    service.export({ workbookId: 'workbook', revision: 0n, format: 'html' }),
  ).rejects.toThrow('请改用 Excel 下载或缩小工作簿。');
});
