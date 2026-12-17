import { create } from '@bufbuild/protobuf';
import {
  WorkbookChartType,
  WorkbookExportFormat,
  WorkbookFindMatch,
  WorkbookLifecycleAction,
  WorkbookService,
  WorkbookValueSchema,
  type ManageWorkbookRequest,
  type UpdateWorkbookRequest,
  type WorkbookInputSheet,
  type WorkbookChart as ChartMessage,
  type WorkbookSheetSnapshot,
  type WorkbookValue,
} from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import {
  isWorkbookError,
  type WorkbookApplication,
  type WorkbookCell,
  type WorkbookChart,
  type WorkbookChange,
  type WorkbookEntryChange,
  type WorkbookNote,
  type WorkbookScalar,
} from '../../modules/workbooks/application/index.js';
import { HttpRequestError } from './request.js';
import { readEntryChange, workRoutes } from './work-entry.js';
import { asyncUnaryRoute, type RouteEntry } from './unary-route.js';
import { decodeWorkbookBatchEdit } from './workbook-batch.js';

const methods = WorkbookService.method;
const blankCell = Object.freeze(create(WorkbookValueSchema));

const { route, fail } = workRoutes((error) =>
  isWorkbookError(error) ? [error.reason, error.message] : undefined,
);

function encodeNote({ ranges, ...note }: WorkbookNote) {
  return { ...note, range: ranges[0], ranges: [...ranges] };
}

function decodeCell(input: WorkbookValue | undefined): WorkbookCell {
  const value = input?.value.value ?? null;
  if (input?.formula !== undefined) {
    return { formula: input.formula, value };
  }

  return value;
}

function decodeFindMatch(mode: WorkbookFindMatch) {
  switch (mode) {
    case WorkbookFindMatch.UNSPECIFIED:
    case WorkbookFindMatch.VALUE:
      return 'value';
    case WorkbookFindMatch.FORMULA:
      return 'formula';
    case WorkbookFindMatch.BOTH:
      return 'both';
    default:
      throw new HttpRequestError(400, '请选择查找数值、公式或两者。');
  }
}

function encodeScalar(value: WorkbookScalar): WorkbookValue['value'] {
  if (typeof value === 'string') {
    return { case: 'text', value };
  }
  if (typeof value === 'number') {
    return { case: 'number', value };
  }
  if (typeof value === 'boolean') {
    return { case: 'boolean', value };
  }

  return { case: undefined };
}

function encodeCell(value: WorkbookCell): Pick<WorkbookValue, 'value' | 'formula'> {
  if (value === null) {
    return blankCell;
  }
  if (typeof value === 'object') {
    return { formula: value.formula, value: encodeScalar(value.value) };
  }

  return { value: encodeScalar(value) };
}

function decodeSheet({ name, columnNames, rows }: WorkbookInputSheet) {
  return { name, columnNames, rows: rows.map(({ values }) => values.map(decodeCell)) };
}

type Snapshot = ReturnType<WorkbookApplication['get']>;

const chartCodes = {
  column: WorkbookChartType.COLUMN,
  bar: WorkbookChartType.BAR,
  line: WorkbookChartType.LINE,
  pie: WorkbookChartType.PIE,
} as const;
const chartTypes = new Map<WorkbookChartType, WorkbookChart['type']>([
  [WorkbookChartType.COLUMN, 'column'],
  [WorkbookChartType.BAR, 'bar'],
  [WorkbookChartType.LINE, 'line'],
  [WorkbookChartType.PIE, 'pie'],
]);

function decodeChart({ id, title, type, source, position }: ChartMessage): WorkbookChart {
  const kind = chartTypes.get(type);
  if (!kind || !source || !position) {
    throw new HttpRequestError(400, '图表需要有效的类型、数据范围和位置。');
  }

  const { startRow, endRow, startColumn, endColumn } = source;
  const { row, column, offsetX, offsetY } = position;
  return {
    id,
    title,
    type: kind,
    source: { startRow, endRow, startColumn, endColumn },
    position: { row, column, offsetX, offsetY },
  };
}

function decodeSnapshot({
  sheetId,
  name,
  columns,
  rows,
  nativeJson,
  charts,
}: WorkbookSheetSnapshot) {
  return {
    sheetId,
    name,
    columns: columns.map(({ columnId, name: label }) => ({ columnId, name: label })),
    rows: rows.map(({ rowId, values }) => ({ rowId, values: values.map(decodeCell) })),
    nativeJson,
    charts: charts.map(decodeChart),
  };
}

function toMetadata({ sheets, tagIds, ...entry }: Snapshot, includePresentation = false) {
  return {
    ...entry,
    tagIds: [...tagIds],
    sheets: sheets.map(({ rows, columns, charts, nativeJson, ...sheet }) => ({
      ...sheet,
      columns: [...columns],
      rowCount: rows.length,
      ...(includePresentation && {
        nativeJson,
        charts: charts?.map((chart) => ({ ...chart, type: chartCodes[chart.type] })),
      }),
    })),
  };
}

function decodeChange(operation: UpdateWorkbookRequest['operation']): WorkbookChange {
  switch (operation.case) {
    case 'addSheet':
      return { kind: 'addSheet', sheet: decodeSheet(operation.value) };
    case 'appendColumns':
      return { kind: 'appendColumns', ...operation.value };
    case 'appendRows': {
      const { sheetId, rows } = operation.value;
      return {
        kind: 'appendRows',
        sheetId,
        rows: rows.map(({ values }) => values.map(decodeCell)),
      };
    }
    case 'renameColumn':
      return { kind: 'renameColumn', ...operation.value };
    case 'renameSheet':
      return { kind: 'renameSheet', ...operation.value };
    case 'replaceSheets':
      return { kind: 'replaceSheets', sheets: operation.value.sheets.map(decodeSnapshot) };
    case 'applyBatch':
      return {
        kind: 'applyBatch',
        edits: operation.value.edits.map((edit) =>
          decodeWorkbookBatchEdit(edit, { cell: decodeCell, chart: decodeChart }),
        ),
      };
    case 'setCells':
      return {
        kind: 'setCells',
        sheetId: operation.value.sheetId,
        cells: operation.value.cells.map(({ rowId, columnId, value }) => ({
          rowId,
          columnId,
          value: decodeCell(value),
        })),
      };
    case undefined:
      throw new HttpRequestError(400, '请选择工作簿修改操作。');
  }
}

function decodeEntryChange(operation: ManageWorkbookRequest['operation']): WorkbookEntryChange {
  if (operation.case === 'move') {
    return { kind: 'move', ...operation.value };
  }

  return readEntryChange(
    operation,
    WorkbookLifecycleAction,
    '请选择工作簿目录操作。',
    '请选择有效的工作簿生命周期操作。',
  );
}

export function createWorkbookRoutes(application: WorkbookApplication): RouteEntry[] {
  let exporting: Promise<unknown> | undefined;

  return [
    route(methods.createWorkbookNote, (actor, input) => ({
      note: encodeNote(application.createNote(actor, input)),
    })),
    route(methods.getWorkbookNote, (actor, input) => ({
      note: encodeNote(application.getNote(actor, input)),
    })),
    route(methods.listWorkbookNotes, (actor, input) => {
      const { notes, nextOffset } = application.listNotes(actor, input);
      return { notes: notes.map(encodeNote), nextOffset };
    }),
    route(methods.deleteWorkbookNote, (actor, input) => application.deleteNote(actor, input)),
    route(methods.createWorkbook, (actor, input) => ({
      workbook: toMetadata(
        application.create(actor, { ...input, sheets: input.sheets.map(decodeSheet) }),
      ),
    })),
    route(methods.getWorkbook, (actor, input) => ({
      workbook: toMetadata(
        application.get(actor, input.workbookId, input.revision),
        input.includePresentation,
      ),
    })),
    route(methods.listWorkbookRevisions, (actor, input) => {
      const page = application.listRevisions(actor, input);
      return { ...page, revisions: [...page.revisions] };
    }),
    route(methods.readWorkbookRange, (actor, input) => {
      const range = application.readRange(actor, input);
      return {
        ...range,
        rows: range.rows.map(({ rowId, values }) => ({ rowId, values: values.map(encodeCell) })),
      };
    }),
    route(methods.findWorkbookCells, (actor, input) => {
      const found = application.find(actor, {
        ...input,
        matchIn: decodeFindMatch(input.matchIn),
      });

      return {
        ...found,
        matches: found.matches.map((item) => ({ ...item, cell: encodeCell(item.cell) })),
      };
    }),
    route(methods.updateWorkbook, (actor, input) => ({
      workbook: toMetadata(
        application.update(actor, { ...input, change: decodeChange(input.operation) }),
        input.includePresentation,
      ),
    })),
    route(methods.manageWorkbook, (actor, input) => ({
      workbook: toMetadata(
        application.manage(actor, { ...input, change: decodeEntryChange(input.operation) }),
      ),
    })),
    asyncUnaryRoute(
      methods.exportWorkbook,
      async (actor, { workbookId, revision, format }, disconnected) => {
        if (
          ![
            WorkbookExportFormat.UNSPECIFIED,
            WorkbookExportFormat.XLSX,
            WorkbookExportFormat.HTML,
          ].includes(format)
        ) {
          throw new HttpRequestError(400, '工作簿导出格式无效。');
        }
        if (format === WorkbookExportFormat.HTML) {
          return application.export(actor, workbookId, revision, 'html').catch(fail);
        }

        const start = () =>
          disconnected()
            ? undefined
            : application.export(actor, workbookId, revision, 'xlsx').catch(fail);
        const task = exporting ? exporting.then(start, start) : Promise.resolve(start());
        exporting = task;
        try {
          return await task;
        } finally {
          if (exporting === task) {
            exporting = undefined;
          }
        }
      },
    ),
  ];
}
