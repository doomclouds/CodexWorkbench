import {
  WorkbookChartType,
  WorkbookExportFormat,
  WorkbookFindMatch,
  WorkbookLifecycleAction,
  WorkbookService,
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
import { asyncUnaryRoute, unaryRoute, type RouteEntry } from './unary-route.js';
import { decodeWorkbookBatchEdit } from './workbook-batch.js';

const methods = WorkbookService.method;
export const workbookCreatePath =
  '/' + WorkbookService.typeName + '/' + methods.createWorkbook.name;
export const workbookUpdatePath =
  '/' + WorkbookService.typeName + '/' + methods.updateWorkbook.name;
export const workbookWriteRequestLimit = 8 * 1024 * 1024 + 64 * 1024;

const errorStatus = {
  forbidden: 403,
  invalid: 400,
  notFound: 404,
  folderNotFound: 404,
  versionConflict: 409,
  commandConflict: 409,
  invalidLifecycle: 409,
  tooLarge: 413,
} as const;

function handleError(error: unknown): never {
  if (isWorkbookError(error)) {
    throw new HttpRequestError(errorStatus[error.reason], error.message, { cause: error });
  }

  throw error;
}

function reply<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    return handleError(error);
  }
}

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
  if (value !== null && typeof value === 'object') {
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

function lifecycle(action: WorkbookLifecycleAction): WorkbookEntryChange {
  switch (action) {
    case WorkbookLifecycleAction.TRASH:
      return { kind: 'trash' };
    case WorkbookLifecycleAction.RESTORE:
      return { kind: 'restore' };
    case WorkbookLifecycleAction.PURGE:
      return { kind: 'purge' };
    case WorkbookLifecycleAction.UNSPECIFIED:
      break;
  }

  throw new HttpRequestError(400, '请选择有效的工作簿生命周期操作。');
}

function decodeEntryChange(operation: ManageWorkbookRequest['operation']): WorkbookEntryChange {
  switch (operation.case) {
    case 'title':
      return { kind: 'title', title: operation.value };
    case 'pinned':
      return { kind: 'pinned', pinned: operation.value };
    case 'move':
      return { kind: 'move', ...operation.value };
    case 'lifecycle':
      return lifecycle(operation.value);
    case undefined:
      throw new HttpRequestError(400, '请选择工作簿目录操作。');
  }
}

export function createWorkbookRoutes(application: WorkbookApplication): RouteEntry[] {
  return [
    unaryRoute(methods.createWorkbookNote, (actor, input) => ({
      note: encodeNote(reply(() => application.createNote(actor, input))),
    })),
    unaryRoute(methods.getWorkbookNote, (actor, input) => ({
      note: encodeNote(reply(() => application.getNote(actor, input))),
    })),
    unaryRoute(methods.listWorkbookNotes, (actor, input) => {
      const { notes, nextOffset } = reply(() => application.listNotes(actor, input));
      return { notes: notes.map(encodeNote), nextOffset };
    }),
    unaryRoute(methods.deleteWorkbookNote, (actor, input) =>
      reply(() => application.deleteNote(actor, input)),
    ),
    unaryRoute(methods.createWorkbook, (actor, input) => ({
      workbook: toMetadata(
        reply(() => application.create(actor, { ...input, sheets: input.sheets.map(decodeSheet) })),
      ),
    })),
    unaryRoute(methods.getWorkbook, (actor, input) => ({
      workbook: toMetadata(
        reply(() => application.get(actor, input.workbookId, input.revision)),
        input.includePresentation,
      ),
    })),
    unaryRoute(methods.listWorkbookRevisions, (actor, input) => {
      const page = reply(() => application.listRevisions(actor, input));
      return { ...page, revisions: [...page.revisions] };
    }),
    unaryRoute(methods.readWorkbookRange, (actor, input) => {
      const range = reply(() => application.readRange(actor, input));
      return {
        ...range,
        rows: range.rows.map(({ rowId, values }) => ({ rowId, values: values.map(encodeCell) })),
      };
    }),
    unaryRoute(methods.findWorkbookCells, (actor, input) => {
      const found = reply(() =>
        application.find(actor, {
          ...input,
          matchIn: decodeFindMatch(input.matchIn),
        }),
      );

      return {
        ...found,
        matches: found.matches.map((item) => ({ ...item, cell: encodeCell(item.cell) })),
      };
    }),
    unaryRoute(methods.updateWorkbook, (actor, input) => ({
      workbook: toMetadata(
        reply(() => application.update(actor, { ...input, change: decodeChange(input.operation) })),
        input.includePresentation,
      ),
    })),
    unaryRoute(methods.manageWorkbook, (actor, input) => ({
      workbook: toMetadata(
        reply(() =>
          application.manage(actor, { ...input, change: decodeEntryChange(input.operation) }),
        ),
      ),
    })),
    asyncUnaryRoute(methods.exportWorkbook, (actor, { workbookId, revision, format }) => {
      if (
        ![
          WorkbookExportFormat.UNSPECIFIED,
          WorkbookExportFormat.XLSX,
          WorkbookExportFormat.HTML,
        ].includes(format)
      ) {
        throw new HttpRequestError(400, '工作簿导出格式无效。');
      }

      return application
        .export(actor, workbookId, revision, format === WorkbookExportFormat.HTML ? 'html' : 'xlsx')
        .catch(handleError);
    }),
  ];
}
