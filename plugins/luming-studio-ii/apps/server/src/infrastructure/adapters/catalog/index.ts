import {
  listProjects,
  resolveProject,
  syncProject,
  managePurpose,
  preparePlacement,
  migrateLibraryPlacement,
  assignInitialPurposes,
  encodePlacement,
  decodePlacement,
  moveTarget,
  folderAfterPurge,
  folderProject,
  projectFoldersCte,
  readWorkPurposesPage,
  activeWorkTagJoin,
  removeWorkPurposes,
  workPurposes,
} from '../library-placement/index.js';
import { createFolderLifecycleRepository, type ChangeFolderDocument } from './folder-lifecycle.js';
import type { ReadTrashedFolderDocuments } from './folder-purge.js';
import {
  CatalogLibraryError,
  type CatalogDocumentPreviewLine,
} from '../../../modules/catalog/domain/index.js';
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
  CatalogWorkTagsLookup,
  StoredCatalogReceipt,
  WorkPlacement,
} from '../../../modules/catalog/ports/index.js';
import type { SqliteConnection, SqliteDatabase, SqliteRow } from '../../platform/index.js';
import { registerBoard } from '../board-registration/index.js';
import { duplicateBoard } from './duplicate-board.js';
import { rememberRestoredLiftDestination } from './folder-lift-destinations.js';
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
import { migrateFolderLifecycleCounts } from './folder-lifecycle-schema.js';
import { readCatalogThumbnail } from './thumbnail.js';
import { readWorkbenchPreferences, updateWorkbenchPreferences } from './workbench-preferences.js';

export { rememberRestoredLiftDestination };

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
const boardPlacementJoin = `
  LEFT JOIN catalog_board_placements AS placement
    ON placement.actor_id=m.actor_id AND placement.board_id=b.board_id
`;
const activeBoards = 'l.trashed_at_millis IS NULL';
const activePinnedBoards = activeBoards + ' AND c.pinned = 1';
const ownedTrash = `l.owner_actor_id = m.actor_id AND l.trashed_at_millis IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM catalog_folder_batch_works bw
    WHERE bw.actor_id=m.actor_id AND bw.kind='board' AND bw.work_id=b.board_id AND bw.inherited=1)`;
const ownedPinnedTrash = ownedTrash + ' AND c.pinned = 1';

const individualHtmlTrash = `NOT EXISTS (SELECT 1 FROM catalog_folder_batch_works bw
    WHERE bw.actor_id=p.owner_actor_id AND bw.kind='htmlPage' AND bw.work_id=p.page_id AND bw.inherited=1)`;

const individualWorkbookTrash = `NOT EXISTS (SELECT 1 FROM catalog_folder_batch_works bw
    WHERE bw.actor_id=p.owner_actor_id AND bw.kind='workbook' AND bw.work_id=p.workbook_id AND bw.inherited=1)`;

const individualDocumentTrash = `NOT EXISTS (SELECT 1 FROM catalog_folder_batch_works bw
    WHERE bw.actor_id=p.owner_actor_id AND bw.kind='document' AND bw.work_id=p.document_id AND bw.inherited=1)`;

const workKindNumbers = { board: 1, htmlPage: 2, workbook: 3, document: 4 } as const;
const workKindNames = new Map<bigint, keyof typeof workKindNumbers>([
  [1n, 'board'],
  [2n, 'htmlPage'],
  [3n, 'workbook'],
  [4n, 'document'],
] as const);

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
    throw new Error('Invalid catalogue work identity.');
  }
  if (pinned !== 0n && pinned !== 1n) {
    throw new Error('Invalid catalogue work pin state.');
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

  if (row.item_kind === 3n) {
    const { pageId, ...summary } = readHtmlPageSummary(row);
    return { kind: 'workbook', workbook: { ...summary, workbookId: pageId }, trashedAtMillis };
  }

  if (row.item_kind === 4n) {
    const { pageId, ...summary } = readHtmlPageSummary(row);
    const preview =
      typeof row.document_preview === 'string'
        ? (JSON.parse(row.document_preview) as CatalogDocumentPreviewLine[])
        : undefined;

    return {
      kind: 'document',
      document: { ...summary, documentId: pageId, preview },
      trashedAtMillis,
    };
  }

  throw new Error('Invalid catalogue work type.');
}

function listRows(
  connection: SqliteConnection,
  lookup: CatalogLookup,
  condition: string,
  ordering: CatalogOrdering,
): SqliteRow[] {
  const { actorId, query, limit, after, offset = 0, maxPurposesPerWork } = lookup;
  const titleFilter = query ? 'AND instr(studio_unicode_lower(b.title), ?) > 0' : '';
  const search = query ? [query.toLocaleLowerCase()] : [];
  const columns = ordering.columns + ', board_id';
  const boundary = after ? `WHERE (${columns}) > (${ordering.parameters})` : '';
  const values = after ? ordering.values(after) : [];
  const withPlacement = maxPurposesPerWork !== undefined;
  const statement = connection.prepare(`
    WITH ${withPlacement ? 'RECURSIVE ' + projectFoldersCte() + ',' : ''} visible AS (
      SELECT ${catalogColumns}, b.revision AS preview_revision
        ${withPlacement ? ", 1 AS item_kind, placement.folder_id AS page_folder_id, 'board:' || b.board_id AS work_key" : ''}
      ${catalogTables}
      ${withPlacement ? boardPlacementJoin : ''}
      WHERE m.actor_id = ? ${titleFilter} AND ${condition}
    )
    SELECT visible.* ${withPlacement ? ', places.project_id, project.name AS project_name' : ''}
    FROM visible
    ${withPlacement ? workProjectJoin : ''}
    ${boundary}
    ORDER BY ${columns}
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);

  return statement.all(
    ...(withPlacement ? [actorId] : []),
    actorId,
    ...search,
    ...values,
    limit,
    offset,
  );
}

function listBoards(connection: SqliteConnection, lookup: CatalogLookup): CatalogBoardSummary[] {
  const condition = lookup.pinnedOnly ? activePinnedBoards : activeBoards;

  const rows = listRows(connection, lookup, condition, catalogOrderings[lookup.order]);
  const placements = readPagePlacements(
    connection,
    lookup.actorId,
    rows,
    lookup.maxPurposesPerWork,
  );

  return rows.map((row, index) => ({ ...readListSummary(row), ...placements[index] }));
}

function readPagePlacements(
  connection: SqliteConnection,
  actorId: string,
  rows: readonly SqliteRow[],
  maxPurposesPerWork?: number,
): WorkPlacement[] {
  const positioned = rows
    .filter((row) => typeof row.project_id === 'string')
    .map(
      (row) =>
        [
          String(row.project_id),
          workKindNames.get(row.item_kind as bigint) ?? 'board',
          String(row.item_kind === 1n ? row.board_id : row.page_id),
        ] as const,
    );
  const purposes = readWorkPurposesPage(
    connection,
    actorId,
    positioned,
    maxPurposesPerWork === undefined ? undefined : maxPurposesPerWork + 1,
  );

  return rows.map((row) => {
    const tags = purposes.get(String(row.work_key)) ?? [];
    const nextTagOffset =
      maxPurposesPerWork !== undefined && tags.length > maxPurposesPerWork
        ? maxPurposesPerWork
        : undefined;

    return {
      ...(typeof row.page_folder_id === 'string' && { folderId: row.page_folder_id }),
      ...(typeof row.project_id === 'string' && {
        projectId: row.project_id,
        projectName: String(row.project_name),
        purposes: nextTagOffset === undefined ? tags : tags.slice(0, nextTagOffset),
        ...(nextTagOffset !== undefined && { nextTagOffset }),
      }),
    };
  });
}

function readWorkPage(
  connection: SqliteConnection,
  actorId: string,
  rows: readonly SqliteRow[],
  maxPurposesPerWork?: number,
) {
  const placements = readPagePlacements(connection, actorId, rows, maxPurposesPerWork);
  return rows.map((row, index): CatalogWorkItem => {
    const work = readWorkItem(row);
    const placement = placements[index];
    if (work.kind === 'board') {
      return { ...work, board: { ...work.board, ...placement } };
    }
    if (work.kind === 'workbook') {
      return { ...work, workbook: { ...work.workbook, ...placement } };
    }
    if (work.kind === 'document') {
      return { ...work, document: { ...work.document, ...placement } };
    }

    return { ...work, htmlPage: { ...work.htmlPage, ...placement } };
  });
}

const workProjectJoin = `
  LEFT JOIN project_folders AS places ON places.folder_id=visible.page_folder_id
  LEFT JOIN catalog_projects AS project
    ON project.actor_id=places.actor_id AND project.project_id=places.project_id
`;

function workTagCondition(tags: NonNullable<CatalogLookup['workFilters']>['tagFilter']) {
  if (!tags) {
    return undefined;
  }

  const activeTagLinks = `FROM catalog_work_purposes AS links
    ${activeWorkTagJoin}
    WHERE links.actor_id=places.actor_id AND links.project_id=places.project_id
      AND links.work_id=COALESCE(visible.board_id, visible.page_id)
      AND links.kind=CASE visible.item_kind WHEN 1 THEN 'board' WHEN 2 THEN 'htmlPage' WHEN 3 THEN 'workbook' ELSE 'document' END`;

  if ('untaggedOnly' in tags) {
    return { sql: `NOT EXISTS (SELECT 1 ${activeTagLinks})`, values: [] };
  }

  const selectedLinks = `${activeTagLinks} AND links.purpose_id IN (SELECT value FROM json_each(?))`;
  const ids = JSON.stringify(tags.ids);
  return tags.match === 'all'
    ? { sql: `(SELECT COUNT(*) ${selectedLinks}) = ?`, values: [ids, tags.ids.length] }
    : { sql: `EXISTS (SELECT 1 ${selectedLinks})`, values: [ids] };
}

function documentTrashFilter(trashed: boolean, individualTrash: string) {
  return trashed ? 'NOT NULL AND ' + individualTrash : 'NULL';
}

function listWorks(
  connection: SqliteConnection,
  lookup: CatalogLookup,
): readonly CatalogWorkItem[] {
  const { actorId, query, order, view, pinnedOnly, after, limit, offset = 0 } = lookup;
  const trashed = view === 'works-trash';
  const ordering = (trashed ? trashOrderings : catalogOrderings)[order];
  const columns = ordering.columns + ', work_key';
  const scope = lookup.workFilters;
  const filters: string[] = [];
  const values: OrderingValue[] = [];
  if (query) {
    filters.push('instr(studio_unicode_lower(title), ?) > 0');
    values.push(query.toLocaleLowerCase());
  }
  if (pinnedOnly) {
    filters.push('pinned = 1');
  }
  if (scope?.projectId) {
    filters.push('places.project_id = ?');
    values.push(scope.projectId);
  }
  if (scope?.unassignedOnly) {
    filters.push('places.project_id IS NULL');
  }
  if (!scope?.includeWorkbooks) {
    filters.push('item_kind <> 3');
  }
  if (scope?.kinds?.length) {
    filters.push('item_kind IN (SELECT value FROM json_each(?))');
    values.push(JSON.stringify(scope.kinds.map((kind) => workKindNumbers[kind])));
  }
  const tagCondition = workTagCondition(scope?.tagFilter);
  if (tagCondition) {
    filters.push(tagCondition.sql);
    values.push(...tagCondition.values);
  }
  if (after) {
    filters.push(`(${columns}) > (${ordering.parameters})`);
    values.push(...ordering.values(after));
  }
  const where = filters.length ? 'WHERE ' + filters.join(' AND ') : '';
  const statement = connection.prepare(`
    WITH RECURSIVE ${projectFoldersCte()}, visible AS (
      SELECT 1 AS item_kind, ${catalogColumns}, b.revision AS preview_revision,
        NULL AS page_id, placement.folder_id AS page_folder_id, 'board:' || b.board_id AS work_key,
        NULL AS document_preview
      ${catalogTables}
      ${boardPlacementJoin}
      WHERE m.actor_id = ? AND ${trashed ? ownedTrash : activeBoards}
      UNION ALL
      SELECT 2, ${htmlPageColumns}, p.head_revision, p.page_id, p.folder_id, 'htmlPage:' || p.page_id, NULL
      FROM html_pages AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS ${documentTrashFilter(trashed, individualHtmlTrash)}
      UNION ALL
      SELECT 3, ${htmlPageColumns}, p.head_revision, p.workbook_id, p.folder_id, 'workbook:' || p.workbook_id, NULL
      FROM workbooks AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS ${documentTrashFilter(trashed, individualWorkbookTrash)}
      UNION ALL
      SELECT 4, ${htmlPageColumns}, p.head_revision, p.document_id, p.folder_id, 'document:' || p.document_id, p.preview_json
      FROM documents AS p
      WHERE p.owner_actor_id = ? AND ? AND p.trashed_at_millis IS ${documentTrashFilter(trashed, individualDocumentTrash)}
    )
    SELECT visible.*, places.project_id, project.name AS project_name FROM visible
    ${workProjectJoin}
    ${where}
    ORDER BY ${columns}
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);
  const rows = statement.all(
    actorId,
    actorId,
    actorId,
    actorId,
    actorId,
    Number(Boolean(scope?.includeDocuments)),
    ...values,
    limit,
    offset,
  );

  return readWorkPage(connection, actorId, rows, lookup.maxPurposesPerWork);
}

function listWorkTags(connection: SqliteConnection, lookup: CatalogWorkTagsLookup) {
  const { actorId, workId, workKind, projectId, limit, offset } = lookup;
  const statements = {
    board: `SELECT placement.folder_id ${catalogTables} ${boardPlacementJoin}
      WHERE m.actor_id=? AND b.board_id=? AND (${activeBoards} OR (${ownedTrash}))`,
    htmlPage: `SELECT p.folder_id FROM html_pages AS p WHERE p.owner_actor_id=? AND p.page_id=?
      AND (p.trashed_at_millis IS NULL OR ${individualHtmlTrash})`,
    workbook: `SELECT p.folder_id FROM workbooks AS p WHERE p.owner_actor_id=? AND p.workbook_id=?
      AND (p.trashed_at_millis IS NULL OR ${individualWorkbookTrash})`,
    document: `SELECT p.folder_id FROM documents AS p WHERE p.owner_actor_id=? AND p.document_id=?
      AND (p.trashed_at_millis IS NULL OR ${individualDocumentTrash})`,
  };
  const placement = connection.prepare(statements[workKind]).get(actorId, workId);
  const folderId = placement?.folder_id;
  if (
    typeof folderId !== 'string' ||
    folderProject(connection, actorId, folderId)?.projectId !== projectId
  ) {
    return undefined;
  }

  return workPurposes(connection, actorId, projectId, workKind, workId, { limit, offset });
}

function listFolder(
  connection: SqliteConnection,
  {
    actorId,
    folderId: selectedFolderId,
    projectId,
    includeHtmlPages,
    includeWorkbooks,
    includeDocuments,
    limit,
    offset,
  }: CatalogFolderLookup,
): CatalogFolderContents | undefined {
  const folderId = selectedFolderId ?? projectId;
  const path = folderId === undefined ? [] : readFolderPath(connection, actorId, folderId);
  if (folderId !== undefined && path.length === 0) {
    const removed = connection
      .prepare(
        `SELECT b.project_id FROM catalog_folder_batch_folders f
        JOIN catalog_folder_batches b ON b.actor_id=f.actor_id AND b.batch_id=f.batch_id
        WHERE f.actor_id=? AND f.folder_id=? AND f.hidden=1`,
      )
      .get(actorId, folderId);

    if (removed && (projectId === undefined || removed.project_id === projectId)) {
      throw new CatalogLibraryError(404, '文件夹已回收。');
    }

    return undefined;
  }

  const project = path[0]?.projectId ? path[0] : undefined;
  if (projectId !== undefined && projectId !== project?.projectId) {
    return undefined;
  }

  const pages = includeHtmlPages
    ? `
      UNION ALL
      SELECT 2, NULL, NULL, ${htmlPageColumns}, p.head_revision,
        p.page_id, p.folder_id, 'htmlPage:' || p.page_id, NULL, NULL
      FROM html_pages AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS NULL AND p.folder_id IS ?
    `
    : '';
  const workbooks = includeWorkbooks
    ? `
      UNION ALL
      SELECT 3, NULL, NULL, ${htmlPageColumns}, p.head_revision,
        p.workbook_id, p.folder_id, 'workbook:' || p.workbook_id, NULL, NULL
      FROM workbooks AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS NULL AND p.folder_id IS ?
    `
    : '';
  const documents = includeDocuments
    ? `
      UNION ALL
      SELECT 4, NULL, NULL, ${htmlPageColumns}, p.head_revision,
        p.document_id, p.folder_id, 'document:' || p.document_id, NULL, p.preview_json
      FROM documents AS p
      WHERE p.owner_actor_id = ? AND p.trashed_at_millis IS NULL AND p.folder_id IS ?
    `
    : '';
  const statement = connection.prepare(`
    WITH members AS (
      SELECT 0 AS item_kind, folder.folder_id, folder.name, NULL AS board_id, NULL AS title,
        NULL AS updated_at_millis, NULL AS pinned, NULL AS entry_version,
        NULL AS can_manage, NULL AS trashed_at_millis, NULL AS preview_revision,
        NULL AS page_id, NULL AS page_folder_id, NULL AS work_key,
        EXISTS (
          SELECT 1 FROM catalog_active_folders AS child
          WHERE child.actor_id = folder.actor_id AND child.parent_folder_id = folder.folder_id
        ) AS has_child_folders, NULL AS document_preview
      FROM catalog_active_folders AS folder
      WHERE folder.actor_id = ? AND folder.parent_folder_id IS ?
        AND NOT EXISTS (SELECT 1 FROM catalog_projects p WHERE p.actor_id=folder.actor_id
          AND p.project_id=folder.folder_id AND p.archived=1)
      UNION ALL
      SELECT 1, NULL, NULL, ${catalogColumns}, b.revision AS preview_revision,
        NULL, placement.folder_id, 'board:' || b.board_id, NULL, NULL
      ${catalogTables}
      LEFT JOIN catalog_board_placements AS placement
        ON placement.actor_id = m.actor_id AND placement.board_id = b.board_id
      WHERE m.actor_id = ? AND ${activeBoards} AND placement.folder_id IS ?
      ${pages}
      ${workbooks}
      ${documents}
    )
    SELECT members.*, roots.project_id AS root_id FROM members
    LEFT JOIN catalog_projects AS roots ON roots.actor_id=? AND roots.project_id=members.folder_id
    ORDER BY item_kind > 0, lower(members.name), ${catalogOrderings.recent.columns}, work_key, folder_id
    LIMIT ? OFFSET ?
  `);
  statement.setReadBigInts(true);
  const parent = folderId ?? null;
  const pageArguments = includeHtmlPages ? [actorId, parent] : [];
  const rows = statement.all(
    actorId,
    parent,
    actorId,
    parent,
    ...pageArguments,
    ...(includeWorkbooks ? [actorId, parent] : []),
    ...(includeDocuments ? [actorId, parent] : []),
    actorId,
    limit,
    offset,
  );
  const folders: CatalogFolderItem[] = rows
    .filter((row) => row.item_kind === 0n)
    .map((row) => ({
      kind: 'folder',
      folder: readFolderSummary({ ...row, project_id: row.root_id ?? project?.projectId ?? null }),
      hasChildFolders: row.has_child_folders === 1n,
    }));
  const workRows = rows
    .filter((row) => row.item_kind !== 0n)
    .map((row) => ({
      ...row,
      project_id: project?.projectId ?? null,
      project_name: project?.name ?? null,
    }));
  const items = [...folders, ...readWorkPage(connection, actorId, workRows)];
  return { path, items };
}

function listTrashedBoards(
  connection: SqliteConnection,
  lookup: CatalogLookup,
): CatalogTrashedBoard[] {
  const condition = lookup.pinnedOnly ? ownedPinnedTrash : ownedTrash;
  const rows = listRows(connection, lookup, condition, trashOrderings[lookup.order]);
  const placements = readPagePlacements(
    connection,
    lookup.actorId,
    rows,
    lookup.maxPurposesPerWork,
  );

  return rows.map((row, index) => ({
    board: { ...readListSummary(row), ...placements[index] },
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
      1 AS can_manage, d.source_board_id, f.folder_id, cp.signature, cp.placement
    FROM catalog_create_receipts AS c
    LEFT JOIN catalog_create_placements AS cp ON cp.actor_id=c.actor_id AND cp.command_id=c.command_id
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
      board: {
        ...readSummary(row),
        ...(typeof row.placement === 'string' && decodePlacement(row.placement)),
      },
      ...(folderId !== null && { folderId }),
    },
    signature: typeof row.signature === 'string' && row.signature ? row.signature : undefined,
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

function deleteBoard(
  connection: SqliteConnection,
  boardId: string,
  target?: { readonly actorId: string; readonly entryVersion: bigint },
): boolean {
  const condition = target
    ? ` AND EXISTS (
      SELECT 1 FROM board_lifecycle l
      JOIN board_members m ON m.board_id=l.board_id AND m.actor_id=l.owner_actor_id
      JOIN catalog_entries e ON e.board_id=l.board_id
      WHERE l.board_id=boards.board_id AND l.owner_actor_id=?
        AND l.trashed_at_millis IS NOT NULL AND e.entry_version=?
    )`
    : '';
  const parameters = target ? [target.actorId, target.entryVersion] : [];
  const removed = connection
    .prepare(`DELETE FROM boards WHERE board_id=?${condition}`)
    .run(boardId, ...parameters);

  if (Number(removed.changes) !== 1) {
    return false;
  }

  removeWorkPurposes(connection, 'board', boardId);
  return true;
}

function boardFolder(connection: SqliteConnection, actorId: string, boardId: string) {
  const row = connection
    .prepare('SELECT folder_id FROM catalog_board_placements WHERE actor_id=? AND board_id=?')
    .get(actorId, boardId);

  return typeof row?.folder_id === 'string' ? row.folder_id : undefined;
}

type PurgeDocument = (
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
  expectedEntryVersion: bigint,
) => boolean;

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
  fingerprint: (input: string) => string,
  recordLifecycleVersion: RecordLifecycleVersion,
  recordCreationVersion: RecordCreationVersion,
  changeHtmlPageInFolder: ChangeFolderDocument,
  purgeHtmlPage: PurgeDocument,
  readHtmlPages: ReadTrashedFolderDocuments,
  changeFolderWorkbook: ChangeFolderDocument,
  purgeWorkbook: PurgeDocument,
  readTrashedFolderWorkbooks: ReadTrashedFolderDocuments,
  documents: {
    change: ChangeFolderDocument;
    purge: PurgeDocument;
    readTrashed: ReadTrashedFolderDocuments;
  },
  onChanged?: () => void,
  onBoardDuplicated?: (boardId: string) => void,
): CatalogRepository {
  database.write((connection) => {
    connection.exec(catalogSchema);
    migrateFolderLifecycleCounts(connection);
    migrateLibraryPlacement(connection);
  });

  return {
    folderLifecycle: createFolderLifecycleRepository(
      database,
      fingerprint,
      (connection, actorId, boardId, action, now) => {
        const managed = getManagedBoard(connection, actorId, boardId);
        if (!managed) {
          throw new Error('Folder lifecycle board owner is unavailable.');
        }

        const at = BigInt(now);
        changeBoard(
          connection,
          {
            board: {
              ...managed.board,
              entryVersion: managed.board.entryVersion + 1n,
              updatedAtMillis: at,
            },
            trashedAtMillis: action === 'trash' ? at : undefined,
          },
          recordLifecycleVersion,
          { actorId, action },
        );
      },
      {
        htmlPage: changeHtmlPageInFolder,
        workbook: changeFolderWorkbook,
        document: documents.change,
      },
      (connection, actorId, { kind, id, entryVersion }) => {
        if (kind === 'document') {
          return documents.purge(connection, actorId, id, entryVersion);
        }
        if (kind === 'workbook') {
          return purgeWorkbook(connection, actorId, id, entryVersion);
        }
        if (kind === 'htmlPage') {
          return purgeHtmlPage(connection, actorId, id, entryVersion);
        }

        return deleteBoard(connection, id, { actorId, entryVersion });
      },
      {
        htmlPage: readHtmlPages,
        workbook: readTrashedFolderWorkbooks,
        document: documents.readTrashed,
      },
      onChanged,
    ),
    listProjects: (actor, request) => database.read((db) => listProjects(db, actor, request)),
    resolveProject: (actor, request) => database.read((db) => resolveProject(db, actor, request)),
    syncProject: (actor, ref) => {
      const { project, changed } = database.write((db) => syncProject(db, actor, ref));
      if (changed) {
        onChanged?.();
      }
      return project;
    },
    managePurpose: (actor, request) => {
      if (request.action === 'list' || request.action === 'preview_retire') {
        return database.read((db) => managePurpose(db, actor, request).result);
      }

      const { result, changed } = database.write((db) => managePurpose(db, actor, request));
      if (changed) {
        onChanged?.();
      }
      return result;
    },
    listBoards: (lookup) => database.read((connection) => listBoards(connection, lookup)),
    listFolder: (lookup) => database.read((connection) => listFolder(connection, lookup)),
    listTrashedBoards: (lookup) =>
      database.read((connection) => listTrashedBoards(connection, lookup)),
    listWorks: (lookup) => database.read((connection) => listWorks(connection, lookup)),
    listWorkTags: (lookup) => database.read((connection) => listWorkTags(connection, lookup)),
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
          preparePlacement: (actor, request, folderId) =>
            preparePlacement(connection, actor, request, folderId),
          assertMove: (actor, boardId, targetFolder, projectId, hostRef) =>
            moveTarget(
              connection,
              actor,
              boardFolder(connection, actor, boardId),
              targetFolder,
              projectId,
              hostRef,
            ),
          saveCreationPlacement: (actor, receipt, signature) => {
            const placement = assignInitialPurposes(
              connection,
              actor,
              'board',
              receipt.board.boardId,
              {
                projectId: receipt.board.projectId,
                projectName: receipt.board.projectName,
                folderId: receipt.folderId,
                purposes: receipt.board.purposes,
              },
            );
            connection
              .prepare('INSERT INTO catalog_create_placements VALUES(?,?,?,?)')
              .run(actor, receipt.commandId, signature, encodePlacement(placement));

            return placement;
          },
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
          getManagedBoard: (actorId, boardId) => {
            const locked = connection
              .prepare(
                "SELECT 1 FROM catalog_folder_batch_works WHERE actor_id=? AND kind='board' AND work_id=? AND inherited=1",
              )
              .get(actorId, boardId);

            if (locked) {
              return undefined;
            }

            const managed = getManagedBoard(connection, actorId, boardId);
            if (!managed || managed.trashedAtMillis === undefined) {
              return managed;
            }

            const folderId = folderAfterPurge(
              connection,
              actorId,
              boardFolder(connection, actorId, boardId),
            );

            return folderId && !readFolder(connection, actorId, folderId)
              ? { ...managed, parentRemoved: true }
              : managed;
          },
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
            if (lifecycle?.action === 'restore') {
              const { actorId } = lifecycle;
              const { boardId } = board.board;
              const original = boardFolder(connection, actorId, boardId);
              const folderId = folderAfterPurge(connection, actorId, original);
              if (original && original !== folderId) {
                placeBoard(connection, actorId, boardId, folderId);
                rememberRestoredLiftDestination(
                  connection,
                  actorId,
                  'board',
                  boardId,
                  original,
                  folderId,
                );
              }
            }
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
