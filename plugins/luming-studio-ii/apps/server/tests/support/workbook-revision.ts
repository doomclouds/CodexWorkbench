import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export function replaceWorkbookRevision(path: string, workbookId: string, value: unknown) {
  const database = openSqliteDatabase(path);
  try {
    database.write((db) =>
      db
        .prepare(
          `UPDATE workbook_revisions SET content=json_set(content, '$[0].rows[0].values[0]', json(?))
         WHERE workbook_id=? AND revision=0`,
        )
        .run(JSON.stringify(value), workbookId),
    );
  } finally {
    database.close();
  }
}
