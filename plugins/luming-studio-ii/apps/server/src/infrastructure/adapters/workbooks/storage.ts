import * as z from 'zod';
import {
  type WorkbookCell,
  WorkbookError,
  type WorkbookEntry,
  type WorkbookScalar,
  type WorkbookSheet,
  type WorkbookSnapshot,
} from '../../../modules/workbooks/domain/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readPlacement } from '../library-placement/index.js';

export interface StoredWorkbook extends WorkbookEntry {
  readonly revision: bigint;
}

function isScalar(value: unknown): value is WorkbookScalar {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isFinite(value)
  );
}

function isStoredCell(cell: unknown): cell is WorkbookCell {
  return (
    isScalar(cell) ||
    (typeof cell === 'object' &&
      cell !== null &&
      'formula' in cell &&
      typeof cell.formula === 'string' &&
      'value' in cell &&
      isScalar(cell.value) &&
      Object.keys(cell).length === 2)
  );
}

const scalar = z.custom<WorkbookScalar>(isScalar);
const canonicalRow = z.custom<WorkbookCell[]>(
  (values) => Array.isArray(values) && values.every(isStoredCell),
);
const normalizedRow = z.array(z.union([scalar, z.object({ formula: z.string(), value: scalar })]));
const chart = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(['column', 'bar', 'line', 'pie']),
  source: z.object({
    startRow: z.number(),
    endRow: z.number(),
    startColumn: z.number(),
    endColumn: z.number(),
  }),
  position: z.object({
    row: z.number(),
    column: z.number(),
    offsetX: z.number().optional(),
    offsetY: z.number().optional(),
  }),
});

const storedSheets = z.array(
  z.object({
    sheetId: z.string(),
    name: z.string(),
    nativeJson: z.string().optional(),
    charts: z.array(chart).optional(),
    columns: z.array(z.object({ columnId: z.string(), name: z.string() })),
    rows: z.array(
      z.object({
        rowId: z.string(),
        values: z.union([canonicalRow, normalizedRow]),
      }),
    ),
  }),
);

const versionText = z
  .string()
  .regex(/^[0-9]+$/u)
  .transform((value) => BigInt(value));
const storedEntry = z.object({
  workbookId: z.string(),
  title: z.string(),
  pinned: z.boolean(),
  entryVersion: versionText,
  updatedAtMillis: versionText,
  revision: versionText,
  folderId: z.string().optional(),
  projectId: z.string().optional(),
  tagIds: z.array(z.string()),
  trashedAtMillis: versionText.optional(),
});

export function storedText(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Invalid stored workbook text.');
  }

  return value;
}

export function storedVersion(value: unknown): bigint {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new TypeError('Invalid stored workbook version.');
  }

  return value;
}

function readEntry(db: SqliteConnection, actorId: string, row: SqliteRow): StoredWorkbook {
  const workbookId = storedText(row.workbook_id);
  const folderId = row.folder_id === null ? undefined : storedText(row.folder_id);
  const { projectId, purposes } = readPlacement(db, actorId, 'workbook', workbookId, folderId);
  return {
    workbookId,
    title: storedText(row.title),
    pinned: row.pinned === 1n,
    updatedAtMillis: storedVersion(row.updated_at_millis),
    entryVersion: storedVersion(row.entry_version),
    folderId,
    projectId,
    tagIds: purposes?.map(({ purposeId }) => purposeId) ?? [],
    trashedAtMillis:
      row.trashed_at_millis === null ? undefined : storedVersion(row.trashed_at_millis),
    revision: storedVersion(row.head_revision),
  };
}

export function findWorkbook(db: SqliteConnection, actorId: string, workbookId: string) {
  const query = db.prepare(`SELECT workbook_id, title, pinned, updated_at_millis, entry_version,
    folder_id, head_revision, trashed_at_millis FROM workbooks WHERE owner_actor_id=? AND workbook_id=?`);
  query.setReadBigInts(true);
  const row = query.get(actorId, workbookId);
  return row && readEntry(db, actorId, row);
}

export function requireWorkbook(db: SqliteConnection, actorId: string, workbookId: string) {
  const current = findWorkbook(db, actorId, workbookId);
  if (!current) {
    throw new WorkbookError('notFound', '找不到指定的工作簿。');
  }

  return current;
}

export function readSheets(
  db: SqliteConnection,
  workbookId: string,
  revision: bigint,
): readonly WorkbookSheet[] {
  const row = db
    .prepare('SELECT content FROM workbook_revisions WHERE workbook_id=? AND revision=?')
    .get(workbookId, revision);

  if (!row) {
    throw new WorkbookError('notFound', '找不到指定的工作簿版本。');
  }

  return storedSheets.parse(JSON.parse(storedText(row.content)));
}

export function activeWorkbook(
  db: SqliteConnection,
  actorId: string,
  workbookId: string,
  revision?: bigint,
  loadSheets = readSheets,
): WorkbookSnapshot {
  const current = requireActiveWorkbook(db, actorId, workbookId);
  const selectedRevision = revision ?? current.revision;
  return {
    ...current,
    revision: selectedRevision,
    sheets: loadSheets(db, workbookId, selectedRevision),
  };
}

interface LastSheetRead {
  readonly workbookId: string;
  readonly revision: bigint;
  readonly stamp: string;
  readonly sheets: WeakRef<readonly WorkbookSheet[]>;
}

export function createWorkbookReader() {
  let last: LastSheetRead | undefined;

  const loadSheets: typeof readSheets = (db, workbookId, revision) => {
    const row = db
      .prepare("SELECT total_changes() || ':' || data_version AS stamp FROM pragma_data_version")
      .get();
    const stamp = storedText(row?.stamp);
    if (last?.workbookId === workbookId && last.revision === revision && last.stamp === stamp) {
      const cached = last.sheets.deref();
      if (cached) {
        return cached;
      }
    }

    const sheets = readSheets(db, workbookId, revision);
    last = { workbookId, revision, stamp, sheets: new WeakRef(sheets) };
    return sheets;
  };

  return (db: SqliteConnection, actorId: string, workbookId: string, revision?: bigint) =>
    activeWorkbook(db, actorId, workbookId, revision, loadSheets);
}

export function requireActiveWorkbook(db: SqliteConnection, actorId: string, workbookId: string) {
  const current = requireWorkbook(db, actorId, workbookId);
  if (current.trashedAtMillis !== undefined) {
    throw new WorkbookError('notFound', '找不到指定的工作簿。');
  }

  return current;
}

export function listWorkbookRevisions(
  db: SqliteConnection,
  actorId: string,
  workbookId: string,
  before: bigint | undefined,
  pageSize: number,
) {
  const { revision: latestRevision } = requireActiveWorkbook(db, actorId, workbookId);
  const query = db.prepare(`SELECT revision, updated_at_millis FROM workbook_revisions
    WHERE workbook_id=? AND revision <= ? ORDER BY revision DESC LIMIT ?`);
  query.setReadBigInts(true);
  const entries = query.all(
    workbookId,
    before === undefined ? latestRevision : before - 1n,
    pageSize + 1,
  );
  const revisions = entries.slice(0, pageSize).map((row) => ({
    revision: storedVersion(row.revision),
    updatedAtMillis:
      row.updated_at_millis === null ? undefined : storedVersion(row.updated_at_millis),
  }));

  return {
    latestRevision,
    revisions,
    nextBeforeRevision: entries.length > pageSize ? revisions.at(-1)?.revision : undefined,
  };
}

export function readTrashedFolderWorkbooks(
  db: SqliteConnection,
  actorId: string,
  workbookIds: readonly string[],
  atMillis: number,
) {
  const query = db.prepare(`SELECT workbook_id, folder_id, entry_version FROM workbooks
    WHERE owner_actor_id=? AND trashed_at_millis=? AND folder_id IS NOT NULL
      AND workbook_id IN (SELECT value FROM json_each(?)) ORDER BY workbook_id`);
  query.setReadBigInts(true);
  return query.all(actorId, atMillis, JSON.stringify(workbookIds)).map((row) => ({
    id: storedText(row.workbook_id),
    folderId: storedText(row.folder_id),
    entryVersion: storedVersion(row.entry_version),
  }));
}

export function replayWorkbook(
  db: SqliteConnection,
  actorId: string,
  commandId: string,
  fingerprint: string,
): WorkbookSnapshot | undefined {
  const query = db.prepare(
    'SELECT fingerprint, workbook_id, revision, entry_json FROM workbook_commands WHERE owner_actor_id=? AND command_id=?',
  );
  query.setReadBigInts(true);
  const result = query.get(actorId, commandId);
  if (!result) {
    return;
  }
  if (result.fingerprint !== fingerprint) {
    throw new WorkbookError('commandConflict', '此命令 ID 已用于不同的工作簿操作。');
  }
  if (result.entry_json === null) {
    throw new WorkbookError('notFound', '这项命令的工作簿已永久删除。');
  }

  const entry = storedEntry.parse(JSON.parse(storedText(result.entry_json)));
  const sheets =
    result.revision === null
      ? []
      : readSheets(db, storedText(result.workbook_id), storedVersion(result.revision));

  return { ...entry, sheets };
}

export function recordWorkbookCommand(
  db: SqliteConnection,
  actorId: string,
  commandId: string,
  fingerprint: string,
  workbook: WorkbookSnapshot,
) {
  const { sheets, ...entry } = workbook;
  const serialized = JSON.stringify({
    ...entry,
    revision: entry.revision.toString(),
    entryVersion: entry.entryVersion.toString(),
    updatedAtMillis: entry.updatedAtMillis.toString(),
    trashedAtMillis: entry.trashedAtMillis?.toString(),
  });
  db.prepare(`INSERT INTO workbook_commands
    (owner_actor_id, command_id, fingerprint, workbook_id, revision, entry_json)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    actorId,
    commandId,
    fingerprint,
    entry.workbookId,
    sheets.length ? entry.revision : null,
    serialized,
  );
}
