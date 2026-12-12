import type { RememberRestoredFolder } from '../library-placement/index.js';
import type {
  CreateWorkbook,
  ManageWorkbook,
  WorkbookRepository,
  WriteWorkbook,
} from '../../../modules/workbooks/ports/index.js';
import type { WorkbookSnapshot } from '../../../modules/workbooks/domain/index.js';
import type { SqliteConnection, SqliteDatabase } from '../../platform/index.js';
import { workbookNoteStore } from './notes.js';
import { ensureWorkbookRevisionTimestamp, workbookSchema } from './schema.js';
import {
  activeWorkbook,
  listWorkbookRevisions,
  recordWorkbookCommand,
  replayWorkbook,
} from './storage.js';
import { createWorkbook, manageWorkbook, updateWorkbook } from './writes.js';

export { readTrashedFolderWorkbooks } from './storage.js';
export { createWorkbookCardPreviewReader } from './card-preview.js';
export { changeFolderWorkbook, purgeWorkbook } from './writes.js';
export { exportWorkbookXlsx } from './xlsx.js';
export { exportWorkbookHtml } from './html.js';

export function createWorkbookRepository(
  database: SqliteDatabase,
  rememberRestoredFolder: RememberRestoredFolder,
  onCommitted?: () => void,
): WorkbookRepository {
  database.write((connection) => {
    connection.exec(workbookSchema);
    ensureWorkbookRevisionTimestamp(connection);
  });

  function write(
    command: CreateWorkbook | WriteWorkbook | ManageWorkbook,
    apply: (connection: SqliteConnection) => WorkbookSnapshot,
  ) {
    const { actorId, commandId, fingerprint } = command;
    const result = database.write((connection) => {
      const earlier = replayWorkbook(connection, actorId, commandId, fingerprint);
      if (earlier) {
        return { workbook: earlier, changed: false };
      }

      const workbook = apply(connection);
      recordWorkbookCommand(connection, actorId, commandId, fingerprint, workbook);
      return { workbook, changed: true };
    });

    if (result.changed) {
      onCommitted?.();
    }

    return result.workbook;
  }

  return {
    ...workbookNoteStore(database),
    create: (command) => write(command, (connection) => createWorkbook(connection, command)),
    get: (actorId, workbookId, revision) =>
      database.read((connection) => activeWorkbook(connection, actorId, workbookId, revision)),
    listRevisions: (actorId, workbookId, before, pageSize) =>
      database.read((connection) =>
        listWorkbookRevisions(connection, actorId, workbookId, before, pageSize),
      ),
    update: (command) => write(command, (connection) => updateWorkbook(connection, command)),
    manage: (command) =>
      write(command, (connection) => manageWorkbook(connection, command, rememberRestoredFolder)),
  };
}
