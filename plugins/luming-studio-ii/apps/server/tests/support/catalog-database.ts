import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';

export const receiptInsertFailure = 'Injected catalog receipt write failure';
export const folderReceiptInsertFailure = 'Injected catalog folder receipt write failure';
export const boardPlacementFailure = 'Injected catalog board move failure';

export function seedLegacyCatalogFolders(path: string, actorId: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(`
        CREATE TABLE catalog_folders (
          actor_id TEXT NOT NULL,
          folder_id TEXT NOT NULL,
          parent_folder_id TEXT CHECK (parent_folder_id <> folder_id),
          name TEXT NOT NULL,
          PRIMARY KEY (actor_id, folder_id),
          FOREIGN KEY (actor_id, parent_folder_id) REFERENCES catalog_folders (actor_id, folder_id)
        ) STRICT;
      `);
      const insert = connection.prepare('INSERT INTO catalog_folders VALUES (?, ?, ?, ?)');
      insert.run(actorId, 'b', null, 'Reports');
      insert.run(actorId, 'a', null, 'Reports');
      insert.run(actorId, 'parent', null, 'Sources');
      insert.run(actorId, 'child', 'parent', 'Summary');
    });
  } finally {
    database.close();
  }
}

export function catalogFolderTime(path: string, actorId: string, folderId: string) {
  const database = openSqliteDatabase(path);
  try {
    return database.read(
      (connection) =>
        connection
          .prepare('SELECT updated_at_millis FROM catalog_folders WHERE actor_id=? AND folder_id=?')
          .get(actorId, folderId)?.updated_at_millis,
    );
  } finally {
    database.close();
  }
}

export function setCatalogFolderTime(
  path: string,
  actorId: string,
  folderId: string,
  time: number,
) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) =>
      connection
        .prepare('UPDATE catalog_folders SET updated_at_millis=? WHERE actor_id=? AND folder_id=?')
        .run(time, actorId, folderId),
    );
  } finally {
    database.close();
  }
}

export function rejectCatalogReceiptInserts(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(
        `CREATE TRIGGER reject_catalog_receipt_inserts BEFORE INSERT ON catalog_create_receipts
         BEGIN
           SELECT RAISE(ABORT, '${receiptInsertFailure}');
         END`,
      );
    });
  } finally {
    database.close();
  }
}

export function rejectCatalogFolderReceiptInserts(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(
        `CREATE TRIGGER reject_catalog_folder_receipt_inserts BEFORE INSERT ON catalog_create_folders
         BEGIN
           SELECT RAISE(ABORT, '${folderReceiptInsertFailure}');
         END`,
      );
    });
  } finally {
    database.close();
  }
}

export function rejectCatalogBoardMoves(path: string) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection.exec(
        `CREATE TRIGGER reject_catalog_board_moves BEFORE INSERT ON catalog_board_placements
         BEGIN
           SELECT RAISE(ABORT, '${boardPlacementFailure}');
         END`,
      );
    });
  } finally {
    database.close();
  }
}

export function catalogRowCounts(path: string) {
  const database = openSqliteDatabase(path);
  try {
    return database.read((connection) =>
      connection
        .prepare(
          `SELECT (SELECT count(*) FROM boards) AS boards,
                  (SELECT count(*) FROM board_members) AS members,
                  (SELECT count(*) FROM board_lifecycle) AS lifecycle,
                  (SELECT count(*) FROM catalog_entries) AS entries,
                  (SELECT count(*) FROM catalog_create_receipts) AS receipts,
                  (SELECT count(*) FROM catalog_board_placements) AS placements,
                  (SELECT count(*) FROM catalog_create_folders) AS folder_receipts`,
        )
        .get(),
    );
  } finally {
    database.close();
  }
}

export function seedPreviewScene(path: string, boardId: string, amount: number): void {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      const insert = connection.prepare(`
        INSERT INTO board_objects
          (board_id, object_id, kind, label, layer_index, x, y, width, height, detail_json)
        VALUES (?, ?, 'shape', ?, ?, ?, ?, 18, 18, '{"kind":"shape","outline":"ellipse"}')
      `);

      for (let index = 0; index < amount; index++) {
        insert.run(
          boardId,
          'preview-shape-' + index,
          'Shape ' + index,
          index,
          (index % 16) * 24,
          Math.floor(index / 16) * 24,
        );
      }

      connection.prepare('UPDATE boards SET revision = 1 WHERE board_id = ?').run(boardId);
    });
  } finally {
    database.close();
  }
}

export function seedPreviewContents(
  path: string,
  boardId: string,
  contents: ReadonlyArray<{
    readonly kind: string;
    readonly label: string;
    readonly bodyKind?: string;
    readonly body: object;
  }>,
) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      const insertObject = connection.prepare(`
        INSERT INTO board_objects (board_id, object_id, kind, label, layer_index, x, y, width, height)
        VALUES (?, ?, ?, ?, ?, ?, ?, 320, 200)
      `);
      const insertPayload = connection.prepare(`
        INSERT INTO object_payloads (board_id, object_id, payload_version, body_kind, body_json)
        VALUES (?, ?, 1, ?, ?)
      `);

      for (const [index, { kind, label, bodyKind, body }] of contents.entries()) {
        const id = 'preview-content-' + index;
        insertObject.run(
          boardId,
          id,
          kind,
          label,
          index + 200,
          (index % 2) * 340,
          Math.floor(index / 2) * 220,
        );
        insertPayload.run(boardId, id, bodyKind ?? kind, JSON.stringify(body));
      }

      connection.prepare('UPDATE boards SET revision = 1 WHERE board_id = ?').run(boardId);
    });
  } finally {
    database.close();
  }
}
