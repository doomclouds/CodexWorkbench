import { WorkbookError, type WorkbookNote } from '../../../modules/workbooks/domain/index.js';
import type {
  CreateWorkbookNote,
  WorkbookRepository,
} from '../../../modules/workbooks/ports/index.js';
import type { SqliteConnection, SqliteDatabase, SqliteRow } from '../../platform/index.js';
import { readSheets, requireActiveWorkbook, storedText, storedVersion } from './storage.js';

type NoteDetails = Pick<WorkbookNote, 'ranges' | 'text'>;

const pageSize = 100;

function readNote(row: SqliteRow | undefined): WorkbookNote {
  if (!row || row.details === null) {
    throw new WorkbookError('notFound', '找不到指定的工作簿备注。');
  }

  const details = JSON.parse(storedText(row.details)) as NoteDetails;
  return {
    ...details,
    noteId: storedText(row.note_id),
    workbookId: storedText(row.workbook_id),
    sheetId: storedText(row.sheet_id),
    revision: storedVersion(row.revision),
    createdAtMillis: storedVersion(row.created_at_millis),
  };
}

function insertNote(db: SqliteConnection, command: CreateWorkbookNote): WorkbookNote {
  const { actorId, note, commandId, fingerprint, atMillis } = command;
  const { workbookId, sheetId, revision } = note;
  const current = requireActiveWorkbook(db, actorId, workbookId);
  const earlierQuery = db.prepare(
    'SELECT * FROM workbook_notes WHERE workbook_id=? AND command_id=?',
  );
  earlierQuery.setReadBigInts(true);
  const earlier = earlierQuery.get(workbookId, commandId);
  if (earlier) {
    if (earlier.fingerprint !== fingerprint) {
      throw new WorkbookError('commandConflict', '此命令 ID 已用于不同的工作簿备注。');
    }

    return readNote(earlier);
  }
  if (current.revision !== revision) {
    throw new WorkbookError('versionConflict', '工作簿已经更新，请在最新版本重新选择备注区域。');
  }
  if (!readSheets(db, workbookId, revision).some((sheet) => sheet.sheetId === sheetId)) {
    throw new WorkbookError('notFound', '找不到备注对应的工作表。');
  }

  const details = JSON.stringify({ ranges: note.ranges, text: note.text });
  db.prepare(`INSERT INTO workbook_notes
    (note_id, workbook_id, sheet_id, revision, details, created_at_millis, command_id, fingerprint)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    note.noteId,
    workbookId,
    sheetId,
    revision,
    details,
    atMillis,
    commandId,
    fingerprint,
  );

  return { ...note, createdAtMillis: atMillis };
}

export function workbookNoteStore(
  database: SqliteDatabase,
): Pick<WorkbookRepository, 'createNote' | 'getNote' | 'listNotes' | 'deleteNote'> {
  return {
    createNote: (command) => database.write((db) => insertNote(db, command)),
    getNote(actorId, workbookId, noteId) {
      return database.read((db) => {
        requireActiveWorkbook(db, actorId, workbookId);
        const query = db.prepare('SELECT * FROM workbook_notes WHERE workbook_id=? AND note_id=?');
        query.setReadBigInts(true);
        return readNote(query.get(workbookId, noteId));
      });
    },
    listNotes(actorId, workbookId, sheetId, offset) {
      return database.read((db) => {
        requireActiveWorkbook(db, actorId, workbookId);
        const query = db.prepare(`SELECT * FROM workbook_notes
          WHERE workbook_id=? AND details IS NOT NULL AND (? IS NULL OR sheet_id=?)
          ORDER BY created_at_millis DESC, note_id DESC LIMIT ? OFFSET ?`);
        query.setReadBigInts(true);
        const rows = query.all(workbookId, sheetId ?? null, sheetId ?? null, pageSize + 1, offset);
        const notes = rows.slice(0, pageSize).map(readNote);
        return rows.length > pageSize ? { notes, nextOffset: offset + pageSize } : { notes };
      });
    },
    deleteNote(actorId, workbookId, noteId) {
      database.write((db) => {
        requireActiveWorkbook(db, actorId, workbookId);
        const result = db
          .prepare('UPDATE workbook_notes SET details=NULL WHERE workbook_id=? AND note_id=?')
          .run(workbookId, noteId);

        if (result.changes === 0) {
          throw new WorkbookError('notFound', '找不到指定的工作簿备注。');
        }
      });
    },
  };
}
