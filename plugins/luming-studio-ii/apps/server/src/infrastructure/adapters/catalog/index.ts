import type {
  CatalogBoardSummary,
  CatalogCreatedReceipt,
  CatalogDuplicateFailure,
  CatalogFolderContents,
  CatalogFolderItem,
  CatalogFolderLookup,
  CatalogHtmlPageSummary,
  CatalogLifecycleChange,
  CatalogLookup,
  CatalogManagedBoard,
  CatalogOrder,
  CatalogPosition,
  CatalogRepository,
  CatalogTrashedBoard,
  CatalogWorkItem,
  StoredCatalogReceipt,
} from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteDatabase, SqliteRow } from '../../platform/index.js';
import { registerBoard } from '../board-registration/index.js';
import { duplicateBoard } from './duplicate-board.js';
import {
  placeBoard,
  readFolder,
  readFolderPath,
  readFolderSummary,
  renameFolder,
  saveFolder,
} from './folder-storage.js';
import { getManagementReceipt, saveManagementReceipt } from './management-receipts.js';
import { catalogSchema } from './schema.js';
import { readCatalogThumbnail } from './thumbnail.js';
import { readWorkbenchPreferences, updateWorkbenchPreferences } from './workbench-preferences.js';

type OrderingValue = bigint | number | string | null;

interface CatalogOrdering {
  readonly columns: string;
  readonly parameters: string;
  values(position: CatalogPosition): readonly OrderingValue[];
}

const catalogOrderings: Readonly<Record<CatalogOrder, CatalogOrdering>> = {
  recent: {
    columns: '-pinned, -COALESCE(updated_at_millis, -1)',
    parameters: '-?, -COALESCE(?, -1), ?',
    values: ({ pinned, updatedAtMillis, boardId }) => [
      Number(pinned),
      updatedAtMillis ?? null,
      boardId,
    ],
  },
  title: {
    columns: '-pinned, lower(title)',
    parameters: '-?, lower(?), ?',
    values: ({ pinned, title, boardId }) => [Number(pinned), title, boardId],
  },
};

const trashOrderings: Readonly<Record<CatalogOrder, CatalogOrdering>> = {
  recent: catalogOrderings.recent,
  title: {
    columns: 'lower(title)',
    parameters: 'lower(?), ?',
    values: ({ title, boardId }) => [title, boardId],
  },
};

const catalogColumns = `
  b.board_id, b.title, c.updated_at_millis,
  COALESCE(c.pinned, 0) AS pinned,
  COALESCE(c.entry_version, 0) AS entry_version,
  COALESCE(l.owner_actor_id = m.actor_id, 0) AS can_manage,
  l.trashed_at_millis
`;
const catalogTables = `
  FROM board_members AS m
  JOIN boards AS b ON b.board_id = m.board_id
  LEFT JOIN catalog_entries AS c ON c.board_id = b.board_id
  LEFT JOIN board_lifecycle AS l ON l.board_id = b.board_id
`;
const activeBoards = 'l.trashed_at_millis IS NULL';
const activePinnedBoards = activeBoards + ' AND c.pinned = 1';
const ownedTrash = 'l.owner_actor_id = m.actor_id AND l.trashed_at_millis IS NOT NULL';
const ownedPinnedTrash = ownedTrash + ' AND c.pinned = 1';

const htmlPageColumns = `
  NULL AS board_id, p.title, p.updated_at_millis, p.pinned, p.entry_version,
  1 AS can_manage, p.trashed_at_millis
`;

function readUnsigned(value: unknown, fieldName: string): bigint {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new Error(`Invalid catalog integer for ${fieldName}.`);
  }

  return value;
}

function readSummary(row: SqliteRow): CatalogBoardSummary {
  const {
    board_id: boardId,
    title,
    updated_at_millis: updatedAtMillis,
    pinned,
    entry_version: entryVersion,
    can_manage: canManage,
  } = row;

  if (typeof boardId !== 'string' || typeof title !== 'string') {
    throw new Error('Invalid catalog board identity.');
  }
  if (pinned !== 0n && pinned !== 1n) {
    throw new Error('Invalid catalog pin state.');
  }
  if (canManage !== 0n && canManage !== 1n) {
    throw new Error('Invalid catalog management permission.');
  }

  return {
    boardId,
    title,
    updatedAtMillis:
      updatedAtMillis === null ? undefined : readUnsigned(updatedAtMillis, 'updated_at_millis'),
    pinned: pinned === 1n,
    entryVersion: readUnsigned(entryVersion, 'entry_version'),
    canManage: canManage === 1n,
  };
}

function readListSummary(row: SqliteRow): CatalogBoardSummary {
  return {
    ...readSummary(row),
    previewRevision: readUnsigned(row.preview_revision, 'preview_revision'),
  };
}

function readHtmlPageSummary(row: SqliteRow): CatalogHtmlPageSummary {
  const { page_id: pageId, title, page_folder_id: folderId, pinned } = row;
  if (typeof pageId !== 'string' || typeof title !== 'string') {
    throw new Error('Invalid catalogue HTML page identity.');
  }
  if (pinned !== 0n && pinned !== 1n) {
    throw new Error('Invalid catalogue HTML page pin state.');
  }

  return {
    pageId,
    headRevision: readUnsigned(row.preview_revision, 'head_revision'),
    title,
    updatedAtMillis: readUnsigned(row.updated_at_millis, 'updated_at_millis'),
    pinned: pinned === 1n,
    entryVersion: readUnsigned(row.entry_version, 'entry_version'),
    canManage: true,
    folderId: typeof folderId === 'string' ? folderId : undefined,
  };
}

function readWorkItem(row: SqliteRow): CatalogWorkItem {
  const trashedAtMillis =
    row.trashed_at_millis === null
      ? undefined
      : readUnsigned(row.trashed_at_millis, 'trashed_at_millis');

  if (row.item_kind === 1n) {
    return { kind: 'board', board: readListSummary(row), trashedAtMillis };
  }
  if (row.item_kind === 2n) {
    return { kind: 'htmlPage', htmlPage: readHtmlPageSummary(row), trashedAtMillis };
  }

  throw new Error('Invalid catalogue work type.');
}

function listRows(
  connection: SqliteConnection,
  lookup: CatalogLookup,
  condition: string,
  ordering: CatalogOrdering,
): SqliteRow[] {
  const { actorId, query, limit, after, offset = 0 } = lookup;
  const titleFilter = query ? 'AND instr(studio_unicode_lower(b.title), ?) > 0' : '';
  const search = query ? [query.toLocaleLowerCase()] : [];
  const columns = ordering.columns + ', board_id';
  const boundary = after ? `WHERE (${columns}) > (${ordering.parameters})` : '';
  const values = after ? ordering.values(after) : [];
  const statement = connection.prepare(`
    WITH visible AS (
      SELECT ${catalogColumns}, b.revision AS preview_revision
      ${catalogTables}
      WHERE m.actor_id = ? ${titleFilter} AND ${condition}
    )
    SELECT board_id, title, updated_at_millis, pinned, entry_version, can_manage,
      trashed_at_millis, preview_revision
    FROM visible
    ${boundary}
    ORDER BY ${columns}
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);

  return statement.all(actorId, ...search, ...values, limit, offset);
}

function listBoards(connection: SqliteConnection, lookup: CatalogLookup): CatalogBoardSummary[] {
  const condition = lookup.pinnedOnly ? activePinnedBoards : activeBoards;

  return listRows(connection, lookup, condition, catalogOrderings[lookup.order]).map(
    readListSummary,
  );
}

function readFolderItem(row: SqliteRow): CatalogFolderItem {
  return row.item_kind === 0n
    ? {
        kind: 'folder',
        folder: readFolderSummary(row),
        hasChildFolders: row.has_child_folders === 1n,
      }
    : readWorkItem(row);
}

function listWorks(
  connection: SqliteConnection,
  lookup: CatalogLookup,
): readonly CatalogWorkItem[] {
  const { actorId, query, order, view, pinnedOnly, after, limit, offset = 0 } = lookup;
  const trashed = view === 'works-trash';
  const ordering = (trashed ? trashOrderings : catalogOrderings)[order];
  const columns = ordering.columns + ', work_key';
  const filters = [
    ...(query ? ['instr(studio_unicode_lower(title), ?) > 0'] : []),
    ...(pinnedOnly ? ['pinned = 1'] : []),
    ...(after ? [`(${columns}) > (${ordering.parameters})`] : []),
  ];
  const where = filters.length ? 'WHERE ' + filters.join(' AND ') : '';
  const statement = connection.prepare(`
    WITH visible AS (
      SELECT 1 AS item_kind, ${catalogColumns}, b.revision AS preview_revision,
        NULL AS page_id, NULL AS page_folder_id, 'board:' || b.board_id AS work_key
      ${catalogTables}
      WHERE m.actor_id = ? AND ${trashed ? ownedTrash : activeBoards}
      UNION ALL
      SELECT 2, ${htmlPageColumns}, p.head_revision, p.page_id, p.folder_id, 'htmlPage:' || p.page_id
      FROM html_pages AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS ${trashed ? 'NOT NULL' : 'NULL'}
    )
    SELECT * FROM visible
    ${where}
    ORDER BY ${columns}
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);
  const search = query ? [query.toLocaleLowerCase()] : [];
  const boundary = after ? ordering.values(after) : [];

  return statement.all(actorId, actorId, ...search, ...boundary, limit, offset).map(readWorkItem);
}

function listFolder(
  connection: SqliteConnection,
  { actorId, folderId, includeHtmlPages, limit, offset }: CatalogFolderLookup,
): CatalogFolderContents | undefined {
  const path = folderId === undefined ? [] : readFolderPath(connection, actorId, folderId);
  if (folderId !== undefined && path.length === 0) {
    return undefined;
  }

  const pages = includeHtmlPages
    ? `
      UNION ALL
      SELECT 2, NULL, NULL, ${htmlPageColumns}, p.head_revision,
        p.page_id, p.folder_id, 'htmlPage:' || p.page_id, NULL
      FROM html_pages AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS NULL AND p.folder_id IS ?
    `
    : '';
  const statement = connection.prepare(`
    WITH members AS (
      SELECT 0 AS item_kind, folder_id, name, NULL AS board_id, NULL AS title,
        NULL AS updated_at_millis, NULL AS pinned, NULL AS entry_version,
        NULL AS can_manage, NULL AS trashed_at_millis, NULL AS preview_revision,
        NULL AS page_id, NULL AS page_folder_id, NULL AS work_key,
        EXISTS (
          SELECT 1 FROM catalog_folders AS child
          WHERE child.actor_id = folder.actor_id AND child.parent_folder_id = folder.folder_id
        ) AS has_child_folders
      FROM catalog_folders AS folder
      WHERE folder.actor_id = ? AND folder.parent_folder_id IS ?
      UNION ALL
      SELECT 1, NULL, NULL, ${catalogColumns}, b.revision AS preview_revision,
        NULL, NULL, 'board:' || b.board_id, NULL
      ${catalogTables}
      LEFT JOIN catalog_board_placements AS placement
        ON placement.actor_id = m.actor_id AND placement.board_id = b.board_id
      WHERE m.actor_id = ? AND ${activeBoards} AND placement.folder_id IS ?
      ${pages}
    )
    SELECT * FROM members
    ORDER BY item_kind > 0, lower(name), ${catalogOrderings.recent.columns}, work_key, folder_id
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);
  const parent = folderId ?? null;
  const pageArguments = includeHtmlPages ? [actorId, parent] : [];
  const items = statement.all(actorId, parent, actorId, parent, ...pageArguments, limit, offset);

  return { path, items: items.map(readFolderItem) };
}

function listTrashedBoards(
  connection: SqliteConnection,
  lookup: CatalogLookup,
): CatalogTrashedBoard[] {
  const condition = lookup.pinnedOnly ? ownedPinnedTrash : ownedTrash;
  return listRows(connection, lookup, condition, trashOrderings[lookup.order]).map((row) => ({
    board: readListSummary(row),
    trashedAtMillis: readUnsigned(row.trashed_at_millis, 'trashed_at_millis'),
  }));
}

function getCreatedReceipt(
  connection: SqliteConnection,
  actorId: string,
  commandId: string,
): StoredCatalogReceipt | undefined {
  const statement = connection.prepare(`
    SELECT c.board_id, c.title, c.updated_at_millis, c.pinned, c.entry_version,
      1 AS can_manage, d.source_board_id, f.folder_id
    FROM catalog_create_receipts AS c
    LEFT JOIN catalog_duplicate_sources AS d
      ON d.actor_id = c.actor_id AND d.command_id = c.command_id
    LEFT JOIN catalog_create_folders AS f
      ON f.actor_id = c.actor_id AND f.command_id = c.command_id
    WHERE c.actor_id = ? AND c.command_id = ?
  `);
  statement.setReadBigInts(true);
  const row = statement.get(actorId, commandId);

  if (!row) {
    return undefined;
  }

  const { source_board_id: sourceBoardId, folder_id: folderId } = row;
  if (sourceBoardId !== null && typeof sourceBoardId !== 'string') {
    throw new Error('Invalid stored catalogue duplicate source.');
  }
  if (folderId !== null && typeof folderId !== 'string') {
    throw new Error('Invalid stored catalogue creation folder.');
  }

  return {
    receipt: {
      kind: 'created',
      commandId,
      board: readSummary(row),
      ...(folderId !== null && { folderId }),
    },
    duplicateSourceId: sourceBoardId ?? undefined,
  };
}

function getReceipt(
  connection: SqliteConnection,
  actorId: string,
  commandId: string,
): StoredCatalogReceipt | undefined {
  return (
    getCreatedReceipt(connection, actorId, commandId) ??
    getManagementReceipt(connection, actorId, commandId)
  );
}

function readBoardRow(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
  condition: 'l.owner_actor_id = m.actor_id' | typeof activeBoards,
): SqliteRow | undefined {
  const statement = connection.prepare(`
    SELECT ${catalogColumns}
    ${catalogTables}
    WHERE m.actor_id = ? AND b.board_id = ? AND ${condition}
  `);
  statement.setReadBigInts(true);

  return statement.get(actorId, boardId);
}

function getActiveBoard(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
): CatalogBoardSummary | undefined {
  const row = readBoardRow(connection, actorId, boardId, activeBoards);

  return row && readSummary(row);
}

function getManagedBoard(
  connection: SqliteConnection,
  actorId: string,
  boardId: string,
): CatalogManagedBoard | undefined {
  const row = readBoardRow(connection, actorId, boardId, 'l.owner_actor_id = m.actor_id');
  if (!row) {
    return undefined;
  }

  return {
    board: readSummary(row),
    trashedAtMillis:
      row.trashed_at_millis === null
        ? undefined
        : readUnsigned(row.trashed_at_millis, 'trashed_at_millis'),
  };
}

type RecordLifecycleVersion = (
  connection: SqliteConnection,
  change: CatalogLifecycleChange & {
    readonly boardId: string;
    readonly title: string;
    readonly savedAtMillis: number;
  },
) => void;

type RecordCreationVersion = (
  connection: SqliteConnection,
  creation: {
    readonly boardId: string;
    readonly title: string;
    readonly actorId: string;
    readonly savedAtMillis: number;
  },
) => void;

function changeBoard(
  connection: SqliteConnection,
  change: CatalogManagedBoard,
  recordLifecycleVersion: RecordLifecycleVersion,
  lifecycle?: CatalogLifecycleChange,
): void {
  const { board, trashedAtMillis } = change;
  const { boardId, title, updatedAtMillis, entryVersion, pinned } = board;
  if (updatedAtMillis === undefined) {
    throw new Error('Catalog changes require an update timestamp.');
  }

  connection.prepare('UPDATE boards SET title = ? WHERE board_id = ?').run(title, boardId);
  if (lifecycle) {
    recordLifecycleVersion(connection, {
      ...lifecycle,
      boardId,
      title,
      savedAtMillis: Number(updatedAtMillis),
    });
  }

  connection
    .prepare(`
      INSERT INTO catalog_entries (board_id, updated_at_millis, pinned, entry_version)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (board_id) DO UPDATE SET
        updated_at_millis = excluded.updated_at_millis,
        pinned = excluded.pinned,
        entry_version = excluded.entry_version
    `)
    .run(boardId, updatedAtMillis, Number(pinned), entryVersion);
  connection
    .prepare('UPDATE board_lifecycle SET trashed_at_millis = ? WHERE board_id = ?')
    .run(trashedAtMillis ?? null, boardId);
}

function deleteBoard(connection: SqliteConnection, boardId: string): void {
  connection.prepare('DELETE FROM boards WHERE board_id = ?').run(boardId);
}

function saveBoard(
  connection: SqliteConnection,
  actorId: string,
  receipt: CatalogCreatedReceipt,
): number {
  const { commandId, board, folderId } = receipt;
  const { boardId, title, updatedAtMillis, pinned, entryVersion } = board;
  if (updatedAtMillis === undefined) {
    throw new Error('New catalog entries require an update timestamp.');
  }

  registerBoard(connection, {
    boardId,
    ownerId: actorId,
    title,
    revision: 0n,
    updatedAtMillis,
    pinned,
    entryVersion,
  });
  connection
    .prepare(`
    INSERT INTO catalog_create_receipts (
      actor_id, command_id, board_id, title, updated_at_millis, pinned, entry_version
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
    .run(actorId, commandId, boardId, title, updatedAtMillis, Number(pinned), entryVersion);

  if (folderId !== undefined) {
    placeBoard(connection, actorId, boardId, folderId);
    connection
      .prepare(
        'INSERT INTO catalog_create_folders (actor_id, command_id, folder_id) VALUES (?, ?, ?)',
      )
      .run(actorId, commandId, folderId);
  }

  return Number(updatedAtMillis);
}

function saveDuplicatedBoard(
  connection: SqliteConnection,
  actorId: string,
  sourceBoardId: string,
  receipt: CatalogCreatedReceipt,
): CatalogDuplicateFailure | undefined {
  const rejected = duplicateBoard(connection, sourceBoardId, receipt.board.boardId, () =>
    saveBoard(connection, actorId, receipt),
  );

  if (rejected) {
    return rejected;
  }

  connection
    .prepare(
      'INSERT INTO catalog_duplicate_sources (actor_id, command_id, source_board_id) VALUES (?, ?, ?)',
    )
    .run(actorId, receipt.commandId, sourceBoardId);

  return undefined;
}

export function createCatalogRepository(
  database: SqliteDatabase,
  recordLifecycleVersion: RecordLifecycleVersion,
  recordCreationVersion: RecordCreationVersion,
  onChanged?: () => void,
  onBoardDuplicated?: (boardId: string) => void,
): CatalogRepository {
  database.write((connection) => connection.exec(catalogSchema));

  return {
    listBoards: (lookup) => database.read((connection) => listBoards(connection, lookup)),
    listFolder: (lookup) => database.read((connection) => listFolder(connection, lookup)),
    listTrashedBoards: (lookup) =>
      database.read((connection) => listTrashedBoards(connection, lookup)),
    listWorks: (lookup) => database.read((connection) => listWorks(connection, lookup)),
    readThumbnail: (lookup, cached) =>
      database.read((connection) => readCatalogThumbnail(connection, lookup, cached)),
    getReceipt: (actorId, commandId) =>
      database.read((connection) => getReceipt(connection, actorId, commandId)?.receipt),
    readPreferences: (actorId) =>
      database.read((connection) => readWorkbenchPreferences(connection, actorId)),
    updatePreferences: (actorId, changes) =>
      database.write((connection) => updateWorkbenchPreferences(connection, actorId, changes)),
    write: (work) => {
      let changed = false;
      const duplicated = new Set<string>();
      const result = database.write((connection) =>
        work({
          getReceipt: (actorId, commandId) => getReceipt(connection, actorId, commandId),
          saveBoard: (actorId, receipt, creationAuthorId) => {
            const savedAtMillis = saveBoard(connection, actorId, receipt);
            if (creationAuthorId) {
              const { boardId, title } = receipt.board;
              recordCreationVersion(connection, {
                boardId,
                title,
                actorId: creationAuthorId,
                savedAtMillis,
              });
            }
            changed = true;
          },
          duplicateBoard: (actorId, sourceBoardId, receipt) => {
            const rejected = saveDuplicatedBoard(connection, actorId, sourceBoardId, receipt);
            changed ||= rejected === undefined;
            if (rejected === undefined) {
              duplicated.add(receipt.board.boardId);
            }

            return rejected;
          },
          getManagedBoard: (actorId, boardId) => getManagedBoard(connection, actorId, boardId),
          getActiveBoard: (actorId, boardId) => getActiveBoard(connection, actorId, boardId),
          readFolder: (actorId, folderId) => readFolder(connection, actorId, folderId),
          saveFolder: (actorId, folder) => {
            saveFolder(connection, actorId, folder);
            changed = true;
          },
          renameFolder: (actorId, folder) => {
            renameFolder(connection, actorId, folder);
            changed = true;
          },
          placeBoard: (actorId, boardId, folderId) => {
            if (placeBoard(connection, actorId, boardId, folderId)) {
              changed = true;
            }
          },
          changeBoard: (board, lifecycle) => {
            changeBoard(connection, board, recordLifecycleVersion, lifecycle);
            changed = true;
          },
          deleteBoard: (boardId) => {
            deleteBoard(connection, boardId);
            changed = true;
          },
          saveManagementReceipt: (actorId, signature, receipt) =>
            saveManagementReceipt(connection, actorId, signature, receipt),
        }),
      );

      if (changed) {
        onChanged?.();
      }
      for (const boardId of duplicated) {
        onBoardDuplicated?.(boardId);
      }

      return result;
    },
  };
}
