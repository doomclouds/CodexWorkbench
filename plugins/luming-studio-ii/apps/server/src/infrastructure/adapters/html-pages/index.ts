import type { HtmlPageRepository } from '../../../modules/html-pages/ports/index.js';
import type { SqliteDatabase } from '../../platform/index.js';

export { renderHtmlThumbnail } from './thumbnail.js';
export { changeHtmlPageInFolder } from './writes.js';
import { noteRepository } from './notes.js';
import { htmlPageSchema } from './schema.js';
import { getPage, listPageRevisions } from './storage.js';
import { writeHtmlPage } from './writes.js';

export function createHtmlPageRepository(
  database: SqliteDatabase,
  onCommitted?: () => void,
): HtmlPageRepository {
  database.write((connection) => connection.exec(htmlPageSchema));

  return {
    ...noteRepository(database),
    get: (actorId, pageId, revision) =>
      database.read((connection) => getPage(connection, actorId, pageId, revision)),
    listRevisions: (actorId, pageId, beforeRevision, pageSize) =>
      database.read((connection) =>
        listPageRevisions(connection, actorId, pageId, beforeRevision, pageSize),
      ),
    write(command) {
      const result = database.write((connection) => writeHtmlPage(connection, command));
      if (result.kind === 'committed') {
        onCommitted?.();
      }

      return result;
    },
  };
}
