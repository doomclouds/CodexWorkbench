import type {
  BoardHeader,
  BoardObject,
  BoardVersionCommit,
  BoardVersionSummary,
  PayloadRecord,
} from '../../../modules/whiteboard/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import {
  historyAgentName,
  hasTable,
  readBackupActors,
  retainBackupAgent,
  retainBackupGuest,
} from './board-backup-metadata.js';
import {
  detachRetiredObjects,
  detachRetiredReferences,
  isRetiredObject,
  retiredKinds,
} from './retired-objects.js';
import { decodeSceneObject } from './board-object-storage.js';
import { decodePayloadRow, storedText, storedVersion } from './stored-values.js';

const retainedVersions = 200;
const defaultPageSize = 50;

const lifecycleColumn = `lifecycle_kind TEXT CHECK (
  lifecycle_kind IS NULL OR (kind = 'content' AND lifecycle_kind IN ('trash', 'restoreTrash'))
)`;

const boardHistorySchema = `
  CREATE TABLE IF NOT EXISTS board_versions (
    board_id TEXT NOT NULL REFERENCES boards (board_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    title TEXT NOT NULL,
    actor_id TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('baseline', 'geometry', 'content', 'image', 'restore')),
    saved_at_millis INTEGER CHECK (saved_at_millis >= 0),
    source_revision INTEGER CHECK (source_revision >= 0),
    changed_object_count INTEGER NOT NULL CHECK (changed_object_count >= 0),
    ${lifecycleColumn},
    CHECK (kind = 'baseline' OR (actor_id IS NOT NULL AND saved_at_millis IS NOT NULL)),
    PRIMARY KEY (board_id, revision)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS board_history_objects (
    board_id TEXT NOT NULL REFERENCES boards (board_id) ON DELETE CASCADE,
    change_revision INTEGER NOT NULL CHECK (change_revision > 0),
    object_id TEXT NOT NULL,
    kind TEXT,
    label TEXT,
    layer_index INTEGER,
    x REAL,
    y REAL,
    width REAL,
    height REAL,
    rotation REAL,
    geometry_version INTEGER,
    locked INTEGER,
    parent_id TEXT,
    group_id TEXT,
    appearance_json TEXT CHECK (appearance_json IS NULL OR json_valid(appearance_json)),
    detail_json TEXT CHECK (detail_json IS NULL OR json_valid(detail_json)),
    PRIMARY KEY (board_id, object_id, change_revision)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS board_history_objects_by_revision
    ON board_history_objects (board_id, change_revision, object_id);

  CREATE TABLE IF NOT EXISTS board_history_payloads (
    board_id TEXT NOT NULL REFERENCES boards (board_id) ON DELETE CASCADE,
    change_revision INTEGER NOT NULL CHECK (change_revision > 0),
    object_id TEXT NOT NULL,
    payload_version INTEGER CHECK (payload_version >= 0),
    body_kind TEXT,
    body_json TEXT CHECK (body_json IS NULL OR json_valid(body_json)),
    PRIMARY KEY (board_id, object_id, change_revision),
    CHECK ((payload_version IS NULL AND body_kind IS NULL AND body_json IS NULL)
      OR (payload_version IS NOT NULL AND body_kind IS NOT NULL AND body_json IS NOT NULL))
  ) STRICT;

  CREATE INDEX IF NOT EXISTS board_history_payloads_by_revision
    ON board_history_payloads (board_id, change_revision, object_id);
`;

const objectColumns = [
  'kind',
  'label',
  'layer_index',
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'geometry_version',
  'locked',
  'parent_id',
  'group_id',
  'appearance_json',
  'detail_json',
] as const;
const versionColumns =
  'revision, title, actor_id, kind, saved_at_millis, source_revision, changed_object_count';
const readVersionColumns = `
  revision, title, actor_id, COALESCE(lifecycle_kind, kind) AS kind,
  saved_at_millis, source_revision, changed_object_count
`;
const requestedObjects = 'requested AS (SELECT DISTINCT value AS object_id FROM json_each(?3))';

export function initializeBoardHistory(connection: SqliteConnection): void {
  connection.exec(boardHistorySchema);
  const columns = connection.prepare('PRAGMA table_info(board_versions)').all();
  if (!columns.some(({ name }) => name === 'lifecycle_kind')) {
    connection.exec(`ALTER TABLE board_versions ADD COLUMN ${lifecycleColumn}`);
  }
}

function objectProjection(alias: string): string {
  return objectColumns.map((column) => `${alias}.${column}`).join(', ');
}

const captureObjects = `
  INSERT OR IGNORE INTO board_history_objects
    (board_id, change_revision, object_id, ${objectColumns.join(', ')})
  SELECT b.board_id, b.revision + 1, target.value, ${objectProjection('o')}
  FROM boards AS b
  CROSS JOIN json_each(?2) AS target
  LEFT JOIN board_objects AS o ON o.board_id = b.board_id AND o.object_id = target.value
  WHERE b.board_id = ?1
`;

const capturePayloads = `
  INSERT OR IGNORE INTO board_history_payloads
    (board_id, change_revision, object_id, payload_version, body_kind, body_json)
  SELECT b.board_id, b.revision + 1, target.value, p.payload_version, p.body_kind, p.body_json
  FROM boards AS b
  CROSS JOIN json_each(?2) AS target
  LEFT JOIN object_payloads AS p ON p.board_id = b.board_id AND p.object_id = target.value
  WHERE b.board_id = ?1
`;

export function recordHistory(
  connection: SqliteConnection,
  boardId: string,
  objectIds: readonly string[],
  payloadIds: readonly string[] = [],
) {
  if (objectIds.length) {
    connection.prepare(captureObjects).run(boardId, JSON.stringify(objectIds));
  }
  if (payloadIds.length) {
    connection.prepare(capturePayloads).run(boardId, JSON.stringify(payloadIds));
  }
}

export function advanceBoardRevision(connection: SqliteConnection, boardId: string): bigint {
  const update = connection.prepare(`
    UPDATE boards SET revision = revision + 1
    WHERE board_id = ?
    RETURNING revision
  `);
  update.setReadBigInts(true);

  return storedVersion(update.get(boardId)?.revision, 'revision');
}

function pruneBoardVersions(connection: SqliteConnection, boardId: string): void {
  const query = connection.prepare(`
    SELECT revision FROM board_versions
    WHERE board_id = ? ORDER BY revision DESC LIMIT 1 OFFSET ?
  `);
  query.setReadBigInts(true);
  const floor = query.get(boardId, retainedVersions - 1)?.revision;
  if (floor === undefined) {
    return;
  }

  const revision = storedVersion(floor, 'revision');
  connection
    .prepare('DELETE FROM board_versions WHERE board_id = ? AND revision < ?')
    .run(boardId, revision);
  connection
    .prepare('DELETE FROM board_history_objects WHERE board_id = ? AND change_revision <= ?')
    .run(boardId, revision);
  connection
    .prepare('DELETE FROM board_history_payloads WHERE board_id = ? AND change_revision <= ?')
    .run(boardId, revision);
}

export function publishBoardVersion(
  connection: SqliteConnection,
  before: BoardHeader,
  after: bigint,
  commit: BoardVersionCommit,
): void {
  if (after !== before.revision + 1n) {
    throw new Error('A board version must advance by one.');
  }

  const { boardId, title } = before;
  const { actorId, kind, savedAtMillis, sourceRevision, changedObjectCount } = commit;
  const lifecycleKind = kind === 'trash' || kind === 'restoreTrash' ? kind : null;
  if (commit.actorKind === 'agent') {
    retainBackupAgent(connection, boardId, actorId);
  } else {
    retainBackupGuest(connection, boardId, actorId);
  }
  connection
    .prepare(`
    INSERT INTO board_versions (board_id, ${versionColumns})
      SELECT ?1, ?2, ?3, NULL, 'baseline', NULL, NULL, 0
    WHERE NOT EXISTS (SELECT 1 FROM board_versions WHERE board_id = ?1)
  `)
    .run(boardId, before.revision, title);
  connection
    .prepare(`
    INSERT INTO board_versions (board_id, ${versionColumns}, lifecycle_kind)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
    .run(
      boardId,
      after,
      title,
      actorId,
      lifecycleKind ? 'content' : kind,
      savedAtMillis,
      sourceRevision ?? null,
      changedObjectCount,
      lifecycleKind,
    );
  pruneBoardVersions(connection, boardId);
}

interface BoardCreationVersion {
  readonly boardId: string;
  readonly title: string;
  readonly actorId: string;
  readonly savedAtMillis: number;
}

interface BoardLifecycleVersion extends BoardCreationVersion {
  readonly action: 'trash' | 'restore';
}

export function recordAgentBoardCreationVersion(
  connection: SqliteConnection,
  { boardId, title, actorId, savedAtMillis }: BoardCreationVersion,
): void {
  retainBackupAgent(connection, boardId, actorId);
  connection
    .prepare(`
      INSERT INTO board_versions (board_id, ${versionColumns})
      VALUES (?, 0, ?, ?, 'baseline', ?, NULL, 0)
    `)
    .run(boardId, title, actorId, savedAtMillis);
}

export function recordBoardLifecycleVersion(
  connection: SqliteConnection,
  { boardId, title, actorId, action, savedAtMillis }: BoardLifecycleVersion,
): void {
  const revision = advanceBoardRevision(connection, boardId);
  publishBoardVersion(connection, { boardId, title, revision: revision - 1n }, revision, {
    kind: action === 'trash' ? 'trash' : 'restoreTrash',
    actorId,
    savedAtMillis,
    changedObjectCount: 0,
  });
}

function versionKind(value: unknown): BoardVersionSummary['kind'] {
  switch (value) {
    case 'baseline':
    case 'geometry':
    case 'content':
    case 'image':
    case 'restore':
    case 'trash':
    case 'restoreTrash':
      return value;
    default:
      throw new Error('Invalid stored board version kind.');
  }
}

function safeVersionNumber(value: unknown, field: string): number {
  const number = Number(storedVersion(value, field));
  if (!Number.isSafeInteger(number)) {
    throw new Error(`Invalid stored number for ${field}.`);
  }

  return number;
}

function decodeVersion(row: SqliteRow): BoardVersionSummary {
  return {
    revision: storedVersion(row.revision, 'revision'),
    title: storedText(row.title, 'title'),
    actorId: row.actor_id === null ? undefined : storedText(row.actor_id, 'actor_id'),
    kind: versionKind(row.kind),
    savedAtMillis:
      row.saved_at_millis === null
        ? undefined
        : safeVersionNumber(row.saved_at_millis, 'saved_at_millis'),
    sourceRevision:
      row.source_revision === null
        ? undefined
        : storedVersion(row.source_revision, 'source_revision'),
    changedObjectCount: safeVersionNumber(row.changed_object_count, 'changed_object_count'),
  };
}

function readCreationVersion(
  connection: SqliteConnection,
  boardId: string,
): BoardVersionSummary | undefined {
  if (!hasTable(connection, 'catalog_create_receipts')) {
    return undefined;
  }

  const query = connection.prepare(`
    SELECT title, actor_id, updated_at_millis FROM catalog_create_receipts
    WHERE board_id = ?
    ORDER BY updated_at_millis, actor_id, command_id LIMIT 1
  `);
  query.setReadBigInts(true);
  const created = query.get(boardId);
  if (created) {
    return {
      revision: 0n,
      title: storedText(created.title, 'title'),
      actorId: storedText(created.actor_id, 'actor_id'),
      kind: 'baseline',
      savedAtMillis: safeVersionNumber(created.updated_at_millis, 'updated_at_millis'),
      changedObjectCount: 0,
    };
  }
}

function withCreationVersion(connection: SqliteConnection, boardId: string, row: SqliteRow) {
  const version = decodeVersion(row);
  if (
    version.kind === 'baseline' &&
    version.revision === 0n &&
    version.savedAtMillis === undefined
  ) {
    return readCreationVersion(connection, boardId) ?? version;
  }

  return version;
}

const generatedAgentId =
  /^agent-(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/u;

function withHistoryAuthor(
  version: BoardVersionSummary,
  actors: ReturnType<typeof readBackupActors>,
): BoardVersionSummary {
  const { actorId } = version;
  if (!actorId) {
    return version;
  }

  const profile = actors.get(actorId);
  const agent = profile ? profile.kind === 'agent' : generatedAgentId.test(actorId);
  const name = profile?.name.trim();
  if (agent) {
    return { ...version, actorKind: 'agent', actorName: name || historyAgentName(actorId) };
  }

  const ownerPlaceholder = actorId === 'local' && name === '我';
  return name && name !== actorId && !ownerPlaceholder ? { ...version, actorName: name } : version;
}

export function readBoardVersions(
  connection: SqliteConnection,
  boardId: string,
  before?: bigint,
  limit = defaultPageSize,
  ownerDisplayName?: string,
): readonly BoardVersionSummary[] {
  const cutoff = before === undefined ? '' : 'AND revision < ?3';
  const query = connection.prepare(`
    SELECT ${readVersionColumns} FROM board_versions
    WHERE board_id = ?1 ${cutoff} ORDER BY revision DESC LIMIT ?2
  `);
  query.setReadBigInts(true);
  const rows = before === undefined ? query.all(boardId, limit) : query.all(boardId, limit, before);
  if (!rows.length) {
    return [];
  }

  const authors = readBackupActors(connection, boardId, ownerDisplayName);

  return rows.map((row) =>
    withHistoryAuthor(withCreationVersion(connection, boardId, row), authors),
  );
}

export function readBoardVersion(
  connection: SqliteConnection,
  boardId: string,
  revision: bigint,
  ownerDisplayName?: string,
): BoardVersionSummary | undefined {
  const query = connection.prepare(`
    SELECT ${readVersionColumns} FROM board_versions WHERE board_id = ? AND revision = ?
  `);
  query.setReadBigInts(true);
  const row = query.get(boardId, revision);
  let version = row ? withCreationVersion(connection, boardId, row) : undefined;
  if (!version && revision === 0n) {
    const initial = connection
      .prepare('SELECT 1 FROM boards WHERE board_id = ? AND revision = 0')
      .get(boardId);

    version = initial && readCreationVersion(connection, boardId);
  }

  return (
    version && withHistoryAuthor(version, readBackupActors(connection, boardId, ownerDisplayName))
  );
}

function payloadHistoryJoin(source: string): string {
  return `
    LEFT JOIN board_history_payloads AS prior
      ON prior.board_id = ?1 AND prior.object_id = ${source}.object_id
      AND prior.change_revision = (
        SELECT MIN(change_revision) FROM board_history_payloads
        WHERE board_id = ?1 AND object_id = ${source}.object_id AND change_revision > ?2
      )
  `;
}

function payloadValue(column: string): string {
  return `CASE WHEN prior.change_revision IS NULL THEN p.${column} ELSE prior.${column} END`;
}

const historyPayloadSelection = `
  WITH ${requestedObjects}, history_payloads AS (
    SELECT target.object_id, ${payloadValue('payload_version')} AS payload_version,
      ${payloadValue('body_kind')} AS body_kind, ${payloadValue('body_json')} AS body_json
    FROM requested AS target
    LEFT JOIN object_payloads AS p ON p.board_id = ?1 AND p.object_id = target.object_id
    ${payloadHistoryJoin('target')}
  )
`;

function historyScene(scope: 'all' | 'selected') {
  const firstChange =
    scope === 'all'
      ? `
    first_change AS (
      SELECT object_id, MIN(change_revision) AS change_revision
      FROM board_history_objects WHERE board_id = ?1 AND change_revision > ?2
      GROUP BY object_id
    )`
      : `
    ${requestedObjects}, first_change AS MATERIALIZED (
      SELECT target.object_id, (
        SELECT MIN(change_revision) FROM board_history_objects
        WHERE board_id = ?1 AND object_id = target.object_id AND change_revision > ?2
      ) AS change_revision
      FROM requested AS target
    )`;
  const unchanged =
    scope === 'all'
      ? `
    FROM board_objects AS o
    WHERE board_id = ?1 AND o.object_id NOT IN (SELECT object_id FROM first_change)`
      : `
    FROM first_change AS change
    CROSS JOIN board_objects AS o ON o.board_id = ?1 AND o.object_id = change.object_id
    WHERE change.change_revision IS NULL`;

  return `
    WITH ${firstChange}, history_scene AS (
      SELECT o.object_id, ${objectProjection('o')}
      ${unchanged}
      UNION ALL
      SELECT h.object_id, ${objectProjection('h')}
      FROM first_change AS change
      CROSS JOIN board_history_objects AS h ON h.board_id = ?1 AND h.object_id = change.object_id
        AND h.change_revision = change.change_revision
      WHERE h.kind IS NOT NULL
    )
  `;
}

function selectionParameters(objectIds?: readonly string[]) {
  return objectIds === undefined ? [] : [JSON.stringify(objectIds)];
}

export function readRetiredVersionIds(
  connection: SqliteConnection,
  boardId: string,
  revision: bigint,
  objectIds: readonly string[],
) {
  const query = connection.prepare(
    `${historyScene('selected')} SELECT object_id FROM history_scene WHERE kind IN ${retiredKinds}`,
  );
  const rows = query.all(boardId, revision, JSON.stringify(objectIds));

  return new Set(rows.map(({ object_id }) => String(object_id)));
}

function versionSceneQuery(connection: SqliteConnection, scope: 'all' | 'selected') {
  const query = connection.prepare(`
    ${historyScene(scope)}
    SELECT geometry.*, ${payloadValue('payload_version')} AS payload_version
    FROM history_scene AS geometry
    LEFT JOIN object_payloads AS p INDEXED BY object_payloads_versions
      ON p.board_id = ?1 AND p.object_id = geometry.object_id
    ${payloadHistoryJoin('geometry')}
    ORDER BY geometry.layer_index, geometry.object_id
  `);
  query.setReadBigInts(true);

  return query;
}

export function readVersionObjects(
  connection: SqliteConnection,
  boardId: string,
  revision: bigint,
  objectIds?: readonly string[],
): readonly BoardObject[] {
  const query = versionSceneQuery(connection, objectIds === undefined ? 'all' : 'selected');
  const rows = query.all(boardId, revision, ...selectionParameters(objectIds));
  const objects: BoardObject[] = [];
  const retired = new Set<string>();
  for (const row of rows) {
    if (isRetiredObject({ kind: storedText(row.kind, 'kind') })) {
      retired.add(storedText(row.object_id, 'object_id'));
    } else {
      objects.push(decodeSceneObject(row));
    }
  }

  return objectIds === undefined
    ? detachRetiredObjects(objects, retired)
    : detachRetiredReferences(objects, (ids) =>
        readRetiredVersionIds(connection, boardId, revision, ids),
      );
}

interface RankedObject {
  readonly rank: bigint | null;
  readonly object: BoardObject;
}

function layerOrder(left: RankedObject, right: RankedObject) {
  if (left.rank !== right.rank) {
    return left.rank === null || (right.rank !== null && left.rank < right.rank) ? -1 : 1;
  }
  if (left.object.objectId === right.object.objectId) {
    return 0;
  }

  return left.object.objectId < right.object.objectId ? -1 : 1;
}

export function createBackupSceneReader(connection: SqliteConnection, boardId: string) {
  const changes = connection.prepare(`
    SELECT object_id FROM board_history_objects
    WHERE board_id = ?1 AND change_revision > ?2 AND change_revision <= ?3
    UNION
    SELECT object_id FROM board_history_payloads
    WHERE board_id = ?1 AND change_revision > ?2 AND change_revision <= ?3
  `);
  const selected = versionSceneQuery(connection, 'selected');
  const objects = new Map<string, RankedObject>();
  const retired = new Set<string>();
  let previous: bigint | undefined;

  return (revision: bigint) => {
    const ids =
      previous === undefined || revision < previous
        ? undefined
        : changes
            .all(boardId, previous, revision)
            .map((row) => storedText(row.object_id, 'object_id'));

    if (ids === undefined) {
      objects.clear();
      retired.clear();
    } else {
      for (const id of ids) {
        objects.delete(id);
        retired.delete(id);
      }
    }
    const rows =
      ids === undefined
        ? versionSceneQuery(connection, 'all').all(boardId, revision)
        : selected.all(boardId, revision, JSON.stringify(ids));

    for (const row of rows) {
      const id = storedText(row.object_id, 'object_id');
      if (isRetiredObject({ kind: storedText(row.kind, 'kind') })) {
        retired.add(id);
        continue;
      }
      const rank = row.layer_index;
      if (rank !== null && typeof rank !== 'bigint') {
        throw new Error('Invalid stored object layer rank.');
      }

      objects.set(id, { rank, object: decodeSceneObject(row) });
    }
    previous = revision;
    const ordered = [...objects.values()].sort(layerOrder).map(({ object }) => object);
    return detachRetiredObjects(ordered, retired);
  };
}

function payloadSelection(boardId: string, objectIds: readonly string[], revision?: bigint) {
  const ids = JSON.stringify(objectIds);
  if (revision === undefined) {
    return {
      prefix: '',
      source: `FROM object_payloads WHERE board_id = ? AND body_kind <> 'embed'
        AND object_id IN (SELECT value FROM json_each(?))`,
      parameters: [boardId, ids],
    };
  }

  return {
    prefix: historyPayloadSelection,
    source: "FROM history_payloads WHERE payload_version IS NOT NULL AND body_kind <> 'embed'",
    parameters: [boardId, revision, ids],
  };
}

export function readPayloads(
  connection: SqliteConnection,
  boardId: string,
  objectIds: readonly string[],
  revision?: bigint,
): readonly PayloadRecord[] {
  if (!objectIds.length) {
    return [];
  }

  const { prefix, source, parameters } = payloadSelection(boardId, objectIds, revision);
  const query = connection.prepare(`${prefix}
    SELECT object_id, payload_version, body_kind, body_json ${source}`);
  query.setReadBigInts(true);

  return query.all(...parameters).map(decodePayloadRow);
}

export function readPayloadByteSize(
  connection: SqliteConnection,
  boardId: string,
  objectIds: readonly string[],
  revision?: bigint,
) {
  if (!objectIds.length) {
    return 0n;
  }

  const { prefix, source, parameters } = payloadSelection(boardId, objectIds, revision);
  const query = connection.prepare(`${prefix}
    SELECT COALESCE(SUM(octet_length(body_json)), 0) AS bytes ${source}`);
  query.setReadBigInts(true);

  return storedVersion(
    query.get(...parameters)?.bytes,
    revision === undefined ? 'total_bytes' : 'byte_size',
  );
}
