import type { RememberRestoredFolder } from '../library-placement/index.js';
import type { HtmlPageRepository } from '../../../modules/html-pages/ports/index.js';
import { readOperation, commitChange, type SqliteDatabase } from '../../platform/index.js';

export { renderHtmlThumbnail } from './thumbnail.js';
export { changeHtmlPageInFolder, purgeHtmlPage } from './writes.js';
export { readTrashedFolderHtmlPages } from './storage.js';
import { noteRepository } from './notes.js';
import { htmlPageSchema } from './schema.js';
import { getPage, listPageRevisions } from './storage.js';
import { writeHtmlPage } from './writes.js';

export function createHtmlPageRepository(
  database: SqliteDatabase,
  rememberRestoredFolder: RememberRestoredFolder,
  onCommitted?: () => void,
): HtmlPageRepository {
  database.write((connection) => connection.exec(htmlPageSchema));

  return {
    ...noteRepository(database),
    get: readOperation(database, getPage),
    listRevisions: readOperation(database, listPageRevisions),
    write: (command) =>
      commitChange(database, onCommitted, (connection) => {
        const result = writeHtmlPage(connection, command, rememberRestoredFolder);
        return { result, changed: result.kind === 'committed' };
      }),
  };
}
