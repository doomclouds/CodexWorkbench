import type {
  HtmlNote,
  HtmlNoteDetails,
  HtmlPageRepository,
} from '../../../modules/html-pages/ports/index.js';
import type { SqliteConnection, SqliteDatabase } from '../../platform/index.js';
import { rejected } from './receipts.js';
import { findPage } from './storage.js';

const columns = 'note_id, page_id, revision, created, details, resolved';

function readNote(row: Record<string, unknown>): HtmlNote {
  return {
    ...(JSON.parse(String(row.details)) as HtmlNoteDetails),
    noteId: String(row.note_id),
    pageId: String(row.page_id),
    revision: BigInt(String(row.revision)),
    createdAtMillis: BigInt(String(row.created)),
    resolved: row.resolved === 1n,
  };
}

function findNote(db: SqliteConnection, pageId: string, id: string) {
  const stmt = db.prepare(
    'SELECT ' + columns + ' FROM html_page_notes WHERE page_id=? AND note_id=?',
  );
  stmt.setReadBigInts(true);
  const row = stmt.get(pageId, id);
  return row ? readNote(row) : undefined;
}

function metadata(db: SqliteConnection, pageId: string, id: string): HtmlNote {
  const note = findNote(db, pageId, id);
  if (!note) {
    throw new Error('Missing HTML note after write.');
  }

  return note;
}

function deletedReceipt(db: SqliteConnection, actor: string, commandId: string) {
  return db
    .prepare(
      'SELECT fingerprint,deleted_note_id FROM html_deleted_note_receipts WHERE actor=? AND command_id=?',
    )
    .get(actor, commandId);
}

export function noteRepository(
  database: SqliteDatabase,
): Pick<HtmlPageRepository, 'getNote' | 'listNotes' | 'writeNote' | 'deleteNote'> {
  return {
    getNote(actorId, pageId, noteId) {
      return database.read((db) => {
        if (findPage(db, actorId, pageId)?.trashedAtMillis !== null) {
          return;
        }

        const note = findNote(db, pageId, noteId);
        return note ? { note } : undefined;
      });
    },
    listNotes(actorId, pageId, offset, cursor) {
      return database.read((db) => {
        if (findPage(db, actorId, pageId)?.trashedAtMillis !== null) {
          return;
        }

        const query = 'SELECT ' + columns + ' FROM html_page_notes WHERE page_id=? ';
        const stmt = db.prepare(
          query +
            (cursor
              ? 'AND (created,note_id) > (?,?) ORDER BY created,note_id LIMIT 21'
              : 'ORDER BY rowid LIMIT 21 OFFSET ?'),
        );
        stmt.setReadBigInts(true);
        const rows = cursor
          ? stmt.all(pageId, cursor.createdAtMillis, cursor.noteId)
          : stmt.all(pageId, offset);
        const notes = rows.slice(0, 20).map(readNote);
        const last = notes.at(-1);
        if (rows.length <= 20 || !last) {
          return { notes };
        }

        return cursor
          ? { notes, nextCursor: { createdAtMillis: last.createdAtMillis, noteId: last.noteId } }
          : { notes, nextOffset: offset + notes.length };
      });
    },
    deleteNote(command) {
      return database.write((db) => {
        const { actorId, pageId, noteId, commandId, fingerprint } = command;
        if (findPage(db, actorId, pageId)?.trashedAtMillis !== null) {
          return rejected('notFound');
        }

        const prior = deletedReceipt(db, actorId, commandId);
        if (prior) {
          return prior.fingerprint === fingerprint && prior.deleted_note_id === noteId
            ? { noteId }
            : rejected('commandConflict');
        }
        if (
          db
            .prepare('SELECT 1 FROM html_note_receipts WHERE actor=? AND command_id=?')
            .get(actorId, commandId)
        ) {
          return rejected('commandConflict');
        }
        if (!findNote(db, pageId, noteId)) {
          return rejected('notFound');
        }

        db.prepare(
          'INSERT INTO html_deleted_note_receipts (actor,command_id,fingerprint,page_id) SELECT actor,command_id,fingerprint,? FROM html_note_receipts WHERE note_id=?',
        ).run(pageId, noteId);
        db.prepare('DELETE FROM html_page_notes WHERE page_id=? AND note_id=?').run(pageId, noteId);
        db.prepare('INSERT INTO html_deleted_note_receipts VALUES (?,?,?,?,?)').run(
          actorId,
          commandId,
          fingerprint,
          pageId,
          noteId,
        );

        return { noteId };
      });
    },
    writeNote(command) {
      return database.write((db) => {
        const { actorId, pageId, noteId, commandId, fingerprint } = command;
        if (findPage(db, actorId, pageId)?.trashedAtMillis !== null) {
          return rejected('notFound');
        }

        const retired = deletedReceipt(db, actorId, commandId);
        if (retired) {
          return rejected(retired.fingerprint === fingerprint ? 'notFound' : 'commandConflict');
        }

        const receipt = db
          .prepare(
            'SELECT fingerprint,note_id FROM html_note_receipts WHERE actor=? AND command_id=?',
          )
          .get(actorId, commandId);

        if (receipt) {
          if (receipt.fingerprint !== fingerprint) {
            return rejected('commandConflict');
          }

          return {
            ...metadata(db, pageId, String(receipt.note_id)),
            resolved: command.kind === 'resolve',
          };
        }
        if (command.kind === 'create') {
          if (
            !db
              .prepare('SELECT 1 FROM html_page_revisions WHERE page_id=? AND revision=?')
              .get(pageId, command.revision)
          ) {
            return rejected('notFound');
          }

          db.prepare(
            'INSERT INTO html_page_notes (note_id,page_id,revision,created,details) VALUES (?,?,?,?,?)',
          ).run(
            noteId,
            pageId,
            command.revision,
            command.atMillis,
            JSON.stringify(command.details),
          );
        } else {
          const result = db
            .prepare('UPDATE html_page_notes SET resolved=1 WHERE page_id=? AND note_id=?')
            .run(pageId, noteId);

          if (!result.changes) {
            return rejected('notFound');
          }
        }
        db.prepare('INSERT INTO html_note_receipts VALUES (?,?,?,?)').run(
          actorId,
          commandId,
          fingerprint,
          noteId,
        );

        return metadata(db, pageId, noteId);
      });
    },
  };
}
