import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWhiteboardRepository } from '../../src/infrastructure/adapters/whiteboard/index.js';
import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export const mainBoardId = 'architecture-board';
export const secondBoardId = 'planning-board';
export const editorId = 'editor';
export const teammateId = 'teammate';
export const viewerId = 'viewer';
export const outsiderId = 'outsider';
export const shapeId = 'shape-1';
export const documentId = 'document-1';
export const lockedId = 'locked-1';
export const documentTitle = 'The architecture outline';
export const documentContent = 'The payload is only fetched when a reader requests it.';
export const documentPayloadVersion = 9_007_199_254_740_997n;

const insertPayload = `INSERT INTO object_payloads
  (board_id, object_id, payload_version, body_kind, body_json)
  VALUES (?, ?, ?, ?, ?)`;

export function createTemporaryDatabase() {
  const folder = mkdtempSync(join(tmpdir(), 'luming-whiteboard-'));
  const path = join(folder, 'whiteboards.sqlite');

  return {
    path,
    dispose() {
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        rmSync(path + suffix, { force: true });
      }

      rmdirSync(folder);
    },
  };
}

export function setFolderBatchTimes(
  path: string,
  actorId: string,
  times: Readonly<Record<string, number>>,
) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      const setTime = connection.prepare(
        'UPDATE catalog_folder_batches SET at_millis=? WHERE actor_id=? AND batch_id=?',
      );

      for (const [batchId, atMillis] of Object.entries(times)) {
        setTime.run(atMillis, actorId, batchId);
      }
    });
  } finally {
    database.close();
  }
}

export function emulateFolderBatchesBeforeOrigins(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec('DROP TABLE catalog_folder_batch_origins');
    });
  } finally {
    database.close();
  }
}

export function emulateFolderPurgeBeforeWorkOrigins(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => connection.exec('DROP TABLE catalog_folder_batch_work_origins'));
  } finally {
    database.close();
  }
}

export function emulateFolderPurgeReceiptsWithoutDeleteSignature(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(
        'ALTER TABLE catalog_folder_purge_receipts DROP COLUMN delete_signature_hash',
      );
    });
  } finally {
    database.close();
  }
}

export function emulateWorkbookRevisionsWithoutTimestamps(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) =>
      connection.exec('ALTER TABLE workbook_revisions DROP COLUMN updated_at_millis'),
    );
  } finally {
    database.close();
  }
}

export function setFolderPurgeReceiptFailure(path: string, enabled: boolean) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      if (enabled) {
        connection.exec(`CREATE TRIGGER reject_folder_purge_receipt BEFORE INSERT ON catalog_folder_purge_receipts
          BEGIN SELECT RAISE(ABORT, 'Injected folder purge receipt failure'); END`);
      } else {
        connection.exec('DROP TRIGGER reject_folder_purge_receipt');
      }
    });
  } finally {
    database.close();
  }
}

export function changeFolderPurgeMembers(
  path: string,
  moved: { readonly boardId: string; readonly pageId: string; readonly folderId: string },
  restored: { readonly pageId: string; readonly folderId: string },
) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection
        .prepare('UPDATE catalog_board_placements SET folder_id=? WHERE board_id=?')
        .run(moved.folderId, moved.boardId);
      connection
        .prepare('UPDATE html_pages SET folder_id=? WHERE page_id=?')
        .run(moved.folderId, moved.pageId);
      connection
        .prepare(`UPDATE html_pages SET trashed_at_millis=NULL, folder_id=?, entry_version=entry_version+1
        WHERE page_id=?`)
        .run(restored.folderId, restored.pageId);
    });
  } finally {
    database.close();
  }
}

export function seedWhiteboardDatabase(path: string) {
  const database = openSqliteDatabase(path);
  try {
    createWhiteboardRepository(database);
    database.write((connection) => {
      const addBoard = connection.prepare('INSERT INTO boards (board_id, title) VALUES (?, ?)');
      addBoard.run(mainBoardId, 'Architecture');
      addBoard.run(secondBoardId, 'Planning');

      const grantMemberAccess = connection.prepare(
        'INSERT INTO board_members (board_id, actor_id, can_edit) VALUES (?, ?, ?)',
      );
      grantMemberAccess.run(mainBoardId, editorId, 1);
      grantMemberAccess.run(mainBoardId, teammateId, 1);
      grantMemberAccess.run(mainBoardId, viewerId, 0);
      grantMemberAccess.run(secondBoardId, editorId, 1);

      const addObject = connection.prepare(
        `INSERT INTO board_objects
           (board_id, object_id, kind, label, layer_index, x, y, width, height, locked)
         VALUES (?, ?, ?, ?, ?, ?, ?, 100, 80, ?)`,
      );
      addObject.run(mainBoardId, documentId, 'document', 'Design document', 1, 100, 24, 0);
      addObject.run(mainBoardId, lockedId, 'shape', 'Locked shape', 2, 300, 44, 1);
      addObject.run(mainBoardId, shapeId, 'shape', 'Movable shape', 0, 16, -8, 0);
      addObject.run(secondBoardId, shapeId, 'shape', 'Planning shape', 0, 50, 20, 0);

      connection.prepare(insertPayload).run(
        mainBoardId,
        documentId,
        documentPayloadVersion,
        'document',
        JSON.stringify({
          title: documentTitle,
          schemaVersion: 1,
          blocks: [{ blockId: 'paragraph-1', type: 'paragraph', content: documentContent }],
        }),
      );
    });
  } finally {
    database.close();
  }
}

export function rejectReceiptInserts(path: string, kind: 'move' | 'edit' = 'move') {
  const database = openSqliteDatabase(path);
  const table = kind === 'move' ? 'command_receipts' : 'board_edit_receipts';
  try {
    database.write((connection) => {
      connection.exec(
        `CREATE TRIGGER reject_receipt_inserts BEFORE INSERT ON ${table}
         BEGIN
           SELECT RAISE(ABORT, 'Injected receipt write failure');
         END`,
      );
    });
  } finally {
    database.close();
  }
}

export function insertUnreadableShapePayload(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.prepare(insertPayload).run(mainBoardId, shapeId, 0n, 'text', 'null');
    });
  } finally {
    database.close();
  }
}

export function emulatePurposeTableBeforeTags(
  path: string,
  commands: {
    readonly board: string;
    readonly html: string;
    readonly purposes: readonly string[];
  },
) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec('ALTER TABLE catalog_purposes DROP COLUMN color');
      connection
        .prepare(`UPDATE catalog_create_placements
          SET placement=json_remove(placement,'$.purposes[0].color','$.purposes[0].affectedWorks')
          WHERE command_id=?`)
        .run(commands.board);
      connection
        .prepare(`UPDATE html_page_command_receipts
        SET entry_snapshot=json_set(entry_snapshot,'$.placement','' || json_remove(
          json_extract(entry_snapshot,'$.placement'),
          '$.purposes[0].color','$.purposes[0].affectedWorks',
          '$.purposes[1].color','$.purposes[1].affectedWorks'))
        WHERE command_id=?`)
        .run(commands.html);
      const purpose = connection.prepare(`UPDATE catalog_purpose_receipts
        SET result=json_remove(result,'$.purpose.color','$.purpose.affectedWorks',
          '$.purposes[0].color','$.purposes[0].affectedWorks',
          '$.purposes[1].color','$.purposes[1].affectedWorks')
        WHERE command_id=?`);

      for (const commandId of commands.purposes) {
        purpose.run(commandId);
      }
    });
  } finally {
    database.close();
  }
}
