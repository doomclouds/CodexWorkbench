import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export function replaceWorkbookRevision(path: string, workbookId: string, value: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((db) =>
      db
        .prepare(
          `UPDATE workbook_revisions SET content=json_set(content, '$[0].rows[0].values[0]', ?)
         WHERE workbook_id=? AND revision=0`,
        )
        .run(value, workbookId),
    );
  } finally {
    database.close();
  }
}
