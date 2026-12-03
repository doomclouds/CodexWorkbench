import { Buffer } from 'node:buffer';
import { openSqliteDatabase } from '../../src/infrastructure/platform/index.js';
import { lockedId, mainBoardId } from './whiteboard-database.js';

export const tableId = 'native-table';
export const stickerId = 'native-sticker';
export const legacyStickerId = 'native-symbol';
export const imageId = 'native-image';
export const lockedImageId = 'native-locked-image';
export const metadataConnectorId = 'metadata-only-connector';
export const metadataConnectorLabel = 'Imported connector label';
export const assetPath = '/studio-archive-assets/' + mainBoardId + '/crop-asset';
export const retiredEmbedId = 'retired-embed';

export function seedRetiredEmbedObject(path: string, kind: 'html' | 'diagram' | 'chart') {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      connection
        .prepare(`
          INSERT INTO board_objects
            (board_id, object_id, kind, label, layer_index, x, y, width, height)
          VALUES (?, ?, ?, 'Retired diagram', 4, 12, 28, 480, 120)
        `)
        .run(mainBoardId, retiredEmbedId, kind);
      connection
        .prepare(`
          INSERT INTO object_payloads (board_id, object_id, payload_version, body_kind, body_json)
          VALUES (?, ?, 0, 'embed', ?)
        `)
        .run(
          mainBoardId,
          retiredEmbedId,
          JSON.stringify({ title: 'Retired diagram', html: '<p>Archived content</p>' }),
        );
    });
  } finally {
    database.close();
  }
  seedMetadataConnector(path, retiredEmbedId);
}

export function readRetiredEmbedRows(path: string) {
  const database = openSqliteDatabase(path);
  try {
    return database.read((connection) =>
      connection
        .prepare(`
          SELECT o.kind, o.label, p.body_kind, p.body_json
          FROM board_objects o JOIN object_payloads p USING (board_id, object_id)
          WHERE o.board_id = ? AND o.object_id = ?
        `)
        .get(mainBoardId, retiredEmbedId),
    );
  } finally {
    database.close();
  }
}

export function seedMetadataConnector(path: string, retiredTarget?: string) {
  const database = openSqliteDatabase(path);
  const detail = {
    kind: 'connector',
    start: {
      point: { x: 12, y: 28 },
      attachment: retiredTarget ? { objectId: retiredTarget, port: 'left' } : undefined,
    },
    end: {
      point: { x: 492, y: 28 },
      attachment: retiredTarget ? { objectId: lockedId, port: 'right' } : undefined,
    },
    bends: [],
  };

  try {
    database.write((connection) => {
      connection
        .prepare(`
          INSERT INTO board_objects (board_id, object_id, kind, label, layer_index, x, y, width, height, detail_json)
          VALUES (?, ?, 'connector', ?, 3, 12, 28, 480, 1, ?)
        `)
        .run(mainBoardId, metadataConnectorId, metadataConnectorLabel, JSON.stringify(detail));
    });
  } finally {
    database.close();
  }
}

export function seedNativeObjects(path: string, tableLocked: boolean) {
  const database = openSqliteDatabase(path);
  try {
    database.write((connection) => {
      const insertObject = connection.prepare(`
        INSERT INTO board_objects (board_id, object_id, kind, label, layer_index, x, y, width, height, locked, parent_id)
        VALUES (?, ?, ?, ?, ?, 12, 28, 480, 120, ?, ?)
      `);
      const objects = [
        [tableId, 'table', 'Tasks', 3, tableLocked ? 1 : 0, null],
        [stickerId, 'sticker', '爱心', 6, 0, null],
        [imageId, 'image', 'Sample', 7, 0, null],
        ['native-lock', 'section', 'Hold', 8, 1, null],
        [lockedImageId, 'image', 'Locked sample', 9, 0, 'native-lock'],
        [legacyStickerId, 'sticker', '★', 10, 1, null],
      ] as const;

      for (const fields of objects) {
        insertObject.run(mainBoardId, ...fields);
      }

      const insertPayload = connection.prepare(`
        INSERT INTO object_payloads (board_id, object_id, payload_version, body_kind, body_json)
        VALUES (?, ?, 0, ?, ?)
      `);
      insertPayload.run(
        mainBoardId,
        tableId,
        'table',
        JSON.stringify({
          text: 'Tasks',
          grid: {
            rows: [{ cells: [{ text: 'Open' }, { nullValue: 'NULL_VALUE' }] }],
            rowIds: ['row-1'],
            columnIds: ['col-1', 'col-2'],
          },
        }),
      );
      insertPayload.run(mainBoardId, stickerId, 'sticker', JSON.stringify({ stickerId: 'heart' }));
      insertPayload.run(mainBoardId, legacyStickerId, 'sticker', JSON.stringify({ fallback: '★' }));

      const image = { src: assetPath, href: 'https://example.test/gallery' };
      insertPayload.run(mainBoardId, imageId, 'image', JSON.stringify(image));
      insertPayload.run(mainBoardId, lockedImageId, 'image', JSON.stringify(image));

      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/j8AAAAASUVORK5CYII=',
        'base64',
      );
      connection
        .prepare(`
        INSERT INTO board_archive_assets (board_id, asset_id, mime_type, bytes)
        VALUES (?, ?, 'image/png', ?)
      `)
        .run(mainBoardId, 'crop-asset', png);
    });
  } finally {
    database.close();
  }
}
