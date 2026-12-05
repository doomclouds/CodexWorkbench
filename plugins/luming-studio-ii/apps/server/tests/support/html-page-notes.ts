import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export function seedSameTimeHtmlNotes(path: string, pageId: string, ids: readonly string[]) {
  const database = openSqliteDatabase(path);
  try {
    database.write((db) => {
      const insert = db.prepare(
        'INSERT INTO html_page_notes(note_id,page_id,revision,created,details) VALUES (?,?,0,1000,?)',
      );

      for (const id of ids) {
        const details = {
          text: id,
          steps: '',
          viewportWidth: 800,
          viewportHeight: 600,
          x: 0,
          y: 0,
          width: 0,
          height: 0,
          targets: [],
        };
        insert.run(id, pageId, JSON.stringify(details));
      }
    });
  } finally {
    database.close();
  }
}
