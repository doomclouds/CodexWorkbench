import { createRequest } from '../rpc/unary.js';
import type { MessageInitShape } from '@bufbuild/protobuf';
import {
  ManageWorkbookRequestSchema,
  UpdateWorkbookRequestSchema,
  WorkbookLifecycleAction,
  WorkbookExportFormat,
  WorkbookChartType as WireChartType,
  WorkbookService as wireService,
  WorkbookChartSchema,
  WorkbookValueSchema,
  type Workbook as WireWorkbook,
  type WorkbookChart as WireWorkbookChart,
  type WorkbookValue as WireWorkbookValue,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import type {
  CreateWorkbookSheet,
  ManageWorkbookOperation,
  UpdateWorkbookOperation,
  Workbook,
  WorkbookCell,
  WorkbookChart,
  WorkbookChartType,
  WorkbookPost,
  WorkbookScalar,
  WorkbookService,
} from './contracts.js';

function readWorkbook(workbook: WireWorkbook | undefined, id?: string): Workbook {
  if (!workbook?.workbookId || (id !== undefined && workbook.workbookId !== id)) {
    throw new Error('工作簿响应缺少对应作品。');
  }

  const { $typeName: _type, $unknown: _unknown, ...saved } = workbook;
  return {
    ...saved,
    sheets: workbook.sheets.map(({ charts, ...sheet }) => ({
      ...sheet,
      charts: charts.map(readChart),
    })),
  };
}

const wireChartTypes = {
  column: WireChartType.COLUMN,
  bar: WireChartType.BAR,
  line: WireChartType.LINE,
  pie: WireChartType.PIE,
} satisfies Record<WorkbookChartType, WireChartType>;

function readChart({ id, title, type, source, position }: WireWorkbookChart): WorkbookChart {
  const entry = (Object.keys(wireChartTypes) as WorkbookChartType[]).find(
    (key) => wireChartTypes[key] === type,
  );

  if (!entry || !source || !position) {
    throw new Error('工作簿响应缺少图表定义。');
  }

  const { startRow, endRow, startColumn, endColumn } = source;
  return {
    id,
    title,
    type: entry,
    source: { startRow, endRow, startColumn, endColumn },
    position: {
      row: position.row,
      column: position.column,
      offsetX: position.offsetX ?? 0,
      offsetY: position.offsetY ?? 0,
    },
  };
}

function wireChart(chart: WorkbookChart): MessageInitShape<typeof WorkbookChartSchema> {
  return { ...chart, type: wireChartTypes[chart.type] };
}

function scalarValue(value: WorkbookScalar): WireWorkbookValue['value'] {
  if (value === null) {
    return { case: undefined };
  }
  if (typeof value === 'number') {
    return { case: 'number', value };
  }
  if (typeof value === 'boolean') {
    return { case: 'boolean', value };
  }

  return { case: 'text', value };
}

function wireValue(value: WorkbookCell): WireWorkbookValue {
  const $typeName = WorkbookValueSchema.typeName;
  return value !== null && typeof value === 'object'
    ? { $typeName, value: scalarValue(value.value), formula: value.formula }
    : { $typeName, value: scalarValue(value) };
}

function readCell({ value, formula }: WireWorkbookValue): WorkbookCell {
  const cached = value.value ?? null;
  return formula === undefined ? cached : { formula, value: cached };
}

function wireRows(rows: CreateWorkbookSheet['rows']) {
  return rows.map((row) => ({ values: row.map(wireValue) }));
}

function wireSheet(sheet: CreateWorkbookSheet) {
  return { name: sheet.name, columnNames: [...sheet.columnNames], rows: wireRows(sheet.rows) };
}

function wireOperation(
  operation: UpdateWorkbookOperation,
): MessageInitShape<typeof UpdateWorkbookRequestSchema>['operation'] {
  if (operation.kind === 'replaceSheets') {
    return {
      case: 'replaceSheets',
      value: {
        sheets: operation.sheets.map(({ columns, rows, charts, ...sheet }) => ({
          ...sheet,
          columns: [...columns],
          rows: rows.map(({ rowId, values }) => ({ rowId, values: values.map(wireValue) })),
          charts: charts?.map(wireChart),
        })),
      },
    };
  }
  if (operation.kind === 'addSheet') {
    return { case: 'addSheet', value: wireSheet(operation) };
  }

  const { kind, sheetId } = operation;
  switch (kind) {
    case 'setCells':
      return {
        case: kind,
        value: {
          sheetId,
          cells: operation.cells.map(({ rowId, columnId, value }) => ({
            rowId,
            columnId,
            value: wireValue(value),
          })),
        },
      };
    case 'appendRows':
      return { case: kind, value: { sheetId, rows: wireRows(operation.rows) } };
    case 'appendColumns':
      return { case: kind, value: { sheetId, columnNames: [...operation.columnNames] } };
    case 'renameColumn':
      return { case: kind, value: { sheetId, columnId: operation.columnId, name: operation.name } };
    case 'renameSheet':
      return { case: kind, value: { sheetId, name: operation.name } };
  }
}

function wireLifecycle(
  operation: ManageWorkbookOperation,
): MessageInitShape<typeof ManageWorkbookRequestSchema>['operation'] {
  switch (operation.kind) {
    case 'title':
      return { case: 'title', value: operation.title };
    case 'pinned':
      return { case: 'pinned', value: operation.pinned };
    case 'move':
      return {
        case: 'move',
        value: { projectId: operation.projectId, folderId: operation.folderId },
      };
    case 'trash':
      return { case: 'lifecycle', value: WorkbookLifecycleAction.TRASH };
    case 'restore':
      return { case: 'lifecycle', value: WorkbookLifecycleAction.RESTORE };
    case 'purge':
      return { case: 'lifecycle', value: WorkbookLifecycleAction.PURGE };
  }
}

export function createWorkbookService(post: WorkbookPost): WorkbookService {
  const request = createRequest(post);
  const method = wireService.method;

  return {
    async create({ sheets, tagIds, ...input }, signal) {
      const { workbook } = await request(
        method.createWorkbook,
        { ...input, sheets: sheets?.map(wireSheet), tagIds: tagIds ? [...tagIds] : undefined },
        signal,
      );

      return readWorkbook(workbook);
    },
    async get(input, signal) {
      const { workbook } = await request(
        method.getWorkbook,
        { ...input, includePresentation: true },
        signal,
      );

      return readWorkbook(workbook, input.workbookId);
    },
    listRevisions(input, signal) {
      return request(method.listWorkbookRevisions, input, signal);
    },
    async readRange(input, signal) {
      const range = await request(method.readWorkbookRange, input, signal);
      if (range.sheetId !== input.sheetId || range.revision !== input.revision) {
        throw new Error('工作表响应与请求版本不符。');
      }

      return {
        ...range,
        rows: range.rows.map(({ rowId, values }) => ({
          rowId,
          values: values.map(readCell),
        })),
      };
    },
    async update({ operation, reusePresentationFrom, ...input }, signal) {
      const prior =
        operation.kind === 'setCells' &&
        reusePresentationFrom?.workbookId === input.workbookId &&
        reusePresentationFrom.revision === input.expectedRevision
          ? reusePresentationFrom
          : undefined;
      const { workbook } = await request(
        method.updateWorkbook,
        { ...input, operation: wireOperation(operation), includePresentation: !prior },
        signal,
      );

      const saved = readWorkbook(workbook, input.workbookId);
      if (!prior || saved.revision !== input.expectedRevision + 1n) {
        return saved;
      }

      return {
        ...saved,
        sheets: saved.sheets.map((sheet, index) => {
          const previous = prior.sheets[index];
          return previous?.sheetId === sheet.sheetId
            ? { ...sheet, nativeJson: previous.nativeJson, charts: previous.charts }
            : sheet;
        }),
      };
    },
    async manage({ operation, ...input }, signal) {
      const { workbook } = await request(
        method.manageWorkbook,
        { ...input, operation: wireLifecycle(operation) },
        signal,
      );

      return operation.kind === 'purge' ? undefined : readWorkbook(workbook, input.workbookId);
    },
    async export({ format, ...input }, signal) {
      const { fileName, content } = await request(
        method.exportWorkbook,
        {
          ...input,
          format: format === 'html' ? WorkbookExportFormat.HTML : WorkbookExportFormat.XLSX,
        },
        signal,
      ).catch((error: unknown) => {
        const status = error instanceof Error && 'status' in error ? error.status : undefined;
        if (format === 'html' && status === 413) {
          throw new Error('离线 HTML 超过下载大小上限。请改用 Excel 下载或缩小工作簿。', {
            cause: error,
          });
        }

        throw error;
      });

      if (!fileName || !content.length) {
        throw new Error('服务未返回工作簿文件。');
      }

      return {
        filename: fileName,
        mimeType:
          format === 'html'
            ? 'text/html;charset=utf-8'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content,
      };
    },
  };
}
