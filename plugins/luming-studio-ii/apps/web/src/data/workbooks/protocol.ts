import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import type { DescMessage, DescMethodUnary, MessageInitShape } from '@bufbuild/protobuf';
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
  type WorkbookNote as WireWorkbookNote,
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
  WorkbookNote,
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

function readNote(note: WireWorkbookNote | undefined, workbookId: string): WorkbookNote {
  if (!note?.noteId || note.workbookId !== workbookId || !note.sheetId) {
    throw new Error('工作簿响应缺少对应备注。');
  }

  const { noteId, sheetId, revision, text, createdAtMillis } = note;
  const ranges = note.ranges.length || !note.range ? note.ranges : [note.range];
  if (!ranges.length) {
    throw new Error('工作簿备注缺少选区。');
  }

  return {
    noteId,
    workbookId,
    sheetId,
    revision,
    text,
    createdAtMillis,
    ranges: ranges.map(({ startRow, endRow, startColumn, endColumn }) => ({
      startRow,
      endRow,
      startColumn,
      endColumn,
    })),
  };
}

function wireChart(chart: WorkbookChart): MessageInitShape<typeof WorkbookChartSchema> {
  return { ...chart, type: wireChartTypes[chart.type] };
}

function scalarValue(value: WorkbookScalar): MessageInitShape<typeof WorkbookValueSchema> {
  if (value === null) {
    return {};
  }
  if (typeof value === 'number') {
    return { value: { case: 'number', value } };
  }
  if (typeof value === 'boolean') {
    return { value: { case: 'boolean', value } };
  }

  return { value: { case: 'text', value } };
}

function wireValue(value: WorkbookCell): MessageInitShape<typeof WorkbookValueSchema> {
  return value !== null && typeof value === 'object'
    ? { ...scalarValue(value.value), formula: value.formula }
    : scalarValue(value);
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
  const method = wireService.method;

  async function request<Input extends DescMessage, Output extends DescMessage>(
    rpc: DescMethodUnary<Input, Output>,
    input: MessageInitShape<Input>,
    signal?: AbortSignal,
  ) {
    const response = await post(
      '/' + rpc.parent.typeName + '/' + rpc.name,
      toBinary(rpc.input, create(rpc.input, input)),
      signal,
    );

    return fromBinary(rpc.output, response, { readUnknownFields: false });
  }

  return {
    notes: {
      async create({ ranges, ...input }, signal) {
        const { note } = await request(
          method.createWorkbookNote,
          { ...input, range: ranges[0], ranges: [...ranges] },
          signal,
        );

        return readNote(note, input.workbookId);
      },
      async list(input, signal) {
        const { notes, nextOffset } = await request(method.listWorkbookNotes, input, signal);
        return { notes: notes.map((note) => readNote(note, input.workbookId)), nextOffset };
      },
    },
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
    async update({ operation, ...input }, signal) {
      const { workbook } = await request(
        method.updateWorkbook,
        { ...input, operation: wireOperation(operation), includePresentation: true },
        signal,
      );

      return readWorkbook(workbook, input.workbookId);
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
