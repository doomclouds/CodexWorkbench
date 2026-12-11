import {
  WorkbookError,
  type WorkbookBatchEdit as BatchEdit,
  type WorkbookCell as Cell,
  type WorkbookChart as Chart,
  type WorkbookChartPatch as ChartPatch,
  type WorkbookRangeFormat as RangeFormat,
  type WorkbookScalar as Scalar,
  createSheets,
  findWorkbookCells,
  recalculateWorkbook,
  updateSheets,
  validWorkbookFindRange,
  workbookFindDefaultRange,
  workbookText,
  type WorkbookChange as ContentChange,
  type WorkbookEntryChange as EntryChange,
  type WorkbookFindInput,
  type WorkbookFindRange,
  type WorkbookInputSheet,
  type WorkbookRow,
  type WorkbookSnapshot,
} from '../domain/index.js';
import type { WorkbookRepository } from '../ports/index.js';

export type WorkbookCell = Cell;
export type WorkbookBatchEdit = BatchEdit;
export type WorkbookChart = Chart;
export type WorkbookChartPatch = ChartPatch;
export type WorkbookRangeFormat = RangeFormat;
export type WorkbookScalar = Scalar;
export type WorkbookChange = ContentChange;
export type WorkbookEntryChange = EntryChange;

export type { WorkbookNote } from '../domain/index.js';

export function isWorkbookError(error: unknown): error is WorkbookError {
  return error instanceof WorkbookError;
}

interface WorkbookActor {
  readonly id: string;
  readonly guestScope?: 'local' | 'lan' | undefined;
}

interface CreateInput {
  readonly commandId: string;
  readonly title: string;
  readonly folderId?: string | undefined;
  readonly projectId?: string | undefined;
  readonly tagIds: readonly string[];
  readonly sheets: readonly WorkbookInputSheet[];
}

interface ReadRange {
  readonly workbookId: string;
  readonly sheetId: string;
  readonly revision?: bigint | undefined;
  readonly rowOffset: number;
  readonly rowLimit: number;
  readonly columnOffset: number;
  readonly columnLimit: number;
}

interface UpdateInput {
  readonly workbookId: string;
  readonly commandId: string;
  readonly expectedRevision?: bigint | undefined;
  readonly change: WorkbookChange;
}

interface ManageInput {
  readonly workbookId: string;
  readonly commandId: string;
  readonly expectedEntryVersion?: bigint | undefined;
  readonly change: WorkbookEntryChange;
}

interface WorkbookServices {
  readonly now: () => number;
  readonly newId: () => string;
  readonly fingerprint: (value: string) => string;
  readonly exportXlsx: (workbook: WorkbookSnapshot) => Promise<Uint8Array>;
  readonly exportHtml: (workbook: WorkbookSnapshot) => Uint8Array;
}

interface NoteInput {
  readonly workbookId: string;
  readonly sheetId: string;
  readonly revision?: bigint | undefined;
  readonly range?: WorkbookFindRange | undefined;
  readonly ranges: readonly WorkbookFindRange[];
  readonly text: string;
  readonly commandId: string;
}

interface NoteIdentity {
  readonly workbookId: string;
  readonly noteId: string;
}

interface NoteListInput {
  readonly workbookId: string;
  readonly sheetId?: string | undefined;
  readonly offset: number;
}

const maximumVersion = 9_223_372_036_854_775_807n;
const maximumRangeBytes = 1024 * 1024;
const findCursorPattern = /^(\d{1,19})\.(\d{1,9})\.([A-Fa-f0-9]{64})$/u;

function identifier(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u.test(value)) {
    throw new WorkbookError('invalid', '无效的工作簿标识符。');
  }

  return value;
}

function optionalIdentifier(value?: string): string | undefined {
  return value === undefined ? undefined : identifier(value);
}

function version(value: bigint | undefined): bigint {
  if (value === undefined || value < 0n || value > maximumVersion) {
    throw new WorkbookError('invalid', '请提供有效的保存版本。');
  }

  return value;
}

function optionalVersion(value?: bigint): bigint | undefined {
  return value === undefined ? undefined : version(value);
}

function fingerprintValue(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new WorkbookError('invalid', '单元格数字必须为有限值。');
  }

  return value;
}

function owner(actor: WorkbookActor): string {
  if (actor.guestScope !== undefined) {
    throw new WorkbookError('forbidden', '只有本地所有者可以访问工作簿。');
  }

  return actor.id;
}

function rangeLimit(value: number, fallback: number, maximum: number) {
  if (!Number.isInteger(value) || value < 0 || value > maximum) {
    throw new WorkbookError('invalid', '读取范围超过工作簿支持的行或列数。');
  }

  return value || fallback;
}

function rangeOffset(value: number, maximum: number) {
  if (!Number.isInteger(value) || value < 0 || value > maximum) {
    throw new WorkbookError('invalid', '读取起始位置超出工作表。');
  }

  return value;
}

function pageRows(
  rows: readonly WorkbookRow[],
  offset: number,
  size: number,
  columnOffset: number,
  columnCount: number,
) {
  const result: WorkbookRow[] = [];
  const encoder = new TextEncoder();
  let bytes = 0;
  for (const row of rows.slice(offset, offset + size)) {
    const values = Array.from(
      { length: columnCount },
      (_, index) => row.values[columnOffset + index] ?? null,
    );
    bytes += encoder.encode(JSON.stringify(values)).byteLength;
    if (result.length && bytes > maximumRangeBytes) {
      break;
    }

    result.push({ rowId: row.rowId, values });
  }

  return result;
}

function readRange(workbook: WorkbookSnapshot, input: ReadRange) {
  const sheet = workbook.sheets.find(({ sheetId }) => sheetId === input.sheetId);
  if (!sheet) {
    throw new WorkbookError('notFound', '找不到指定的工作表。');
  }

  const rowOffset = rangeOffset(input.rowOffset, sheet.rows.length);
  const columnOffset = rangeOffset(input.columnOffset, sheet.columns.length);
  const rowLimit = rangeLimit(input.rowLimit, 100, 200);
  const columnLimit = rangeLimit(input.columnLimit, 50, 128);
  const columns = sheet.columns.slice(columnOffset, columnOffset + columnLimit);
  const rows = pageRows(sheet.rows, rowOffset, rowLimit, columnOffset, columns.length);
  const next = rowOffset + rows.length;
  return {
    revision: workbook.revision,
    sheetId: sheet.sheetId,
    rowOffset,
    columnOffset,
    totalRows: sheet.rows.length,
    columns,
    rows,
    nextRowOffset: next < sheet.rows.length ? next : undefined,
  };
}

function normalizedChange(change: WorkbookEntryChange): WorkbookEntryChange {
  switch (change.kind) {
    case 'title':
      return { ...change, title: workbookText(change.title, 200) };
    case 'move':
      return {
        kind: 'move',
        folderId: optionalIdentifier(change.folderId),
        projectId: optionalIdentifier(change.projectId),
      };
    case 'pinned':
    case 'trash':
    case 'restore':
    case 'purge':
      return change;
  }
}

function inspectFindCursor(input: WorkbookFindInput, scope: string) {
  if (!input.cursor) {
    return { revision: optionalVersion(input.revision), offset: 0 };
  }

  const cursor = findCursorPattern.exec(input.cursor);
  if (!cursor?.[1] || cursor[3] !== scope) {
    throw new WorkbookError('invalid', '请用同一工作簿、工作表、范围和查找条件继续分页。');
  }

  const revision = version(BigInt(cursor[1]));
  if (input.revision !== undefined && input.revision !== revision) {
    throw new WorkbookError('versionConflict', '查找游标属于不同保存版本，请重新查询。');
  }

  return { revision, offset: Number(cursor[2]) };
}

function findQuery(input: WorkbookFindInput, fingerprint: WorkbookServices['fingerprint']) {
  const query = workbookText(input.query, 256);
  const sheetId = optionalIdentifier(input.sheetId);
  if (input.range && !sheetId) {
    throw new WorkbookError('invalid', '按 A1 范围查找时须指定工作表。');
  }

  const { startRow, endRow, startColumn, endColumn } = input.range ?? workbookFindDefaultRange;
  const range = { startRow, endRow, startColumn, endColumn };
  if (!validWorkbookFindRange(range)) {
    throw new WorkbookError('invalid', '查找范围超出工作表地址的有效边界。');
  }

  const { matchCase, matchIn } = input;
  const normalized = matchCase ? query : query.toLowerCase();
  const pageSize = rangeLimit(input.pageSize, 30, 100);
  const scope = fingerprint(
    JSON.stringify([input.workbookId, sheetId, range, normalized, matchIn, matchCase]),
  );
  const { revision, offset } = inspectFindCursor(input, scope);

  return {
    sheetId,
    query: normalized,
    range,
    matchCase,
    matchIn,
    pageSize,
    scope,
    revision,
    offset,
  };
}

function exportFileName(title: string, format: 'xlsx' | 'html') {
  const safeName = title.replace(/[<>:"/\\|?*\t\n\r]/gu, '_').replace(/[. ]+$/u, '');
  return (safeName.slice(0, 60).replace(/\p{Cs}/gu, '') || '工作簿') + '.' + format;
}

function normalizeNoteRange(range: WorkbookFindRange | undefined): WorkbookFindRange {
  if (!range || !validWorkbookFindRange(range)) {
    throw new WorkbookError('invalid', '请选择工作表内的有效单元格区域。');
  }

  const { startRow, endRow, startColumn, endColumn } = range;
  return { startRow, endRow, startColumn, endColumn };
}

function normalizeNote(input: NoteInput) {
  const addresses = input.ranges.length ? input.ranges : [input.range];
  if (addresses.length > 64) {
    throw new WorkbookError('tooLarge', '一条备注最多可关联 64 个选区。');
  }

  return {
    workbookId: identifier(input.workbookId),
    sheetId: identifier(input.sheetId),
    revision: version(input.revision),
    ranges: addresses.map(normalizeNoteRange),
    text: workbookText(input.text, 4000),
  };
}

export function createWorkbookApplication(
  repository: WorkbookRepository,
  services: WorkbookServices,
) {
  function context(actor: WorkbookActor, commandId: string, fingerprint: readonly unknown[]) {
    return {
      actorId: owner(actor),
      commandId: identifier(commandId),
      atMillis: BigInt(services.now()),
      fingerprint: services.fingerprint(JSON.stringify(fingerprint, fingerprintValue)),
    };
  }

  return {
    create(actor: WorkbookActor, input: CreateInput) {
      const title = workbookText(input.title, 200);
      const folderId = optionalIdentifier(input.folderId);
      const projectId = optionalIdentifier(input.projectId);
      const tagIds = [...new Set(input.tagIds.map(identifier))].sort();
      return repository.create({
        ...context(actor, input.commandId, [
          'create',
          title,
          folderId,
          projectId,
          tagIds,
          input.sheets,
        ]),
        title,
        folderId,
        projectId,
        tagIds,
        initialize: () => ({
          workbookId: services.newId(),
          sheets: recalculateWorkbook(createSheets(input.sheets, services.newId)),
        }),
      });
    },
    get(actor: WorkbookActor, workbookId: string, revision?: bigint) {
      return repository.get(owner(actor), identifier(workbookId), optionalVersion(revision));
    },
    listRevisions(
      actor: WorkbookActor,
      input: { workbookId: string; beforeRevision?: bigint | undefined; pageSize: number },
    ): ReturnType<WorkbookRepository['listRevisions']> {
      const { workbookId, beforeRevision, pageSize } = input;
      if (!Number.isInteger(pageSize) || pageSize < 0 || pageSize > 100) {
        throw new WorkbookError('invalid', '每页最多可读取 100 个工作簿版本。');
      }

      return repository.listRevisions(
        owner(actor),
        identifier(workbookId),
        optionalVersion(beforeRevision),
        pageSize || 30,
      );
    },
    createNote(actor: WorkbookActor, input: NoteInput) {
      const note = normalizeNote(input);
      return repository.createNote({
        ...context(actor, input.commandId, ['note', { ...note, revision: String(note.revision) }]),
        note: { ...note, noteId: services.newId() },
      });
    },
    getNote(actor: WorkbookActor, { workbookId, noteId }: NoteIdentity) {
      return repository.getNote(owner(actor), identifier(workbookId), identifier(noteId));
    },
    listNotes(actor: WorkbookActor, { workbookId, sheetId, offset }: NoteListInput) {
      return repository.listNotes(
        owner(actor),
        identifier(workbookId),
        optionalIdentifier(sheetId),
        rangeLimit(offset, 0, 4_294_967_195),
      );
    },
    deleteNote(actor: WorkbookActor, { workbookId, noteId }: NoteIdentity) {
      repository.deleteNote(owner(actor), identifier(workbookId), identifier(noteId));
      return { noteId };
    },
    readRange(actor: WorkbookActor, input: ReadRange) {
      const workbook = repository.get(
        owner(actor),
        identifier(input.workbookId),
        optionalVersion(input.revision),
      );

      return readRange(workbook, { ...input, sheetId: identifier(input.sheetId) });
    },
    find(actor: WorkbookActor, input: WorkbookFindInput) {
      const actorId = owner(actor);
      const search = findQuery(input, services.fingerprint);
      const workbook = repository.get(actorId, identifier(input.workbookId), search.revision);
      const { matches, nextOffset } = findWorkbookCells(workbook.sheets, search);
      const nextCursor =
        nextOffset === undefined
          ? undefined
          : String(workbook.revision) + '.' + String(nextOffset) + '.' + search.scope;

      return { revision: workbook.revision, matches, nextCursor };
    },
    update(actor: WorkbookActor, input: UpdateInput) {
      const workbookId = identifier(input.workbookId);
      const expectedRevision = version(input.expectedRevision);
      return repository.update({
        ...context(actor, input.commandId, [
          'update',
          workbookId,
          expectedRevision.toString(),
          input.change,
        ]),
        workbookId,
        expectedRevision,
        update: (sheets) => recalculateWorkbook(updateSheets(sheets, input.change, services.newId)),
      });
    },
    manage(actor: WorkbookActor, input: ManageInput) {
      const workbookId = identifier(input.workbookId);
      const expectedEntryVersion = version(input.expectedEntryVersion);
      const change = normalizedChange(input.change);
      return repository.manage({
        ...context(actor, input.commandId, [
          'manage',
          workbookId,
          expectedEntryVersion.toString(),
          change,
        ]),
        workbookId,
        expectedEntryVersion,
        change,
      });
    },
    async export(
      actor: WorkbookActor,
      workbookId: string,
      revision: bigint | undefined,
      format: 'xlsx' | 'html',
    ) {
      const workbook = repository.get(owner(actor), identifier(workbookId), version(revision));
      return {
        fileName: exportFileName(workbook.title, format),
        content:
          format === 'html' ? services.exportHtml(workbook) : await services.exportXlsx(workbook),
      };
    },
  };
}

export type WorkbookApplication = ReturnType<typeof createWorkbookApplication>;
