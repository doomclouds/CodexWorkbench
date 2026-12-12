import type { ArchiveSceneObject } from './scene.js';
import type { SqliteConnection } from '../../platform/index.js';

interface ArchiveHistoryPayload {
  readonly version: bigint;
  readonly kind: string;
  readonly json: string;
}

export interface ArchiveHistoryObject extends Omit<
  ArchiveSceneObject,
  'appearance' | 'detail' | 'payload'
> {
  readonly layerIndex: number;
  readonly geometryVersion: bigint;
  readonly appearanceJson?: string;
  readonly detailJson?: string;
  readonly payload?: ArchiveHistoryPayload;
}

export interface ArchiveHistorySnapshot {
  readonly revision: bigint;
  readonly title: string;
  readonly kind:
    | 'baseline'
    | 'geometry'
    | 'content'
    | 'image'
    | 'restore'
    | 'trash'
    | 'restoreTrash';
  readonly actorId?: string;
  readonly agentName?: string;
  readonly savedAtMillis?: number;
  readonly sourceRevision?: bigint;
  readonly changedObjectCount: number;
  readonly objects: readonly ArchiveHistoryObject[];
}

const columns = {
  kind: 'kind',
  label: 'label',
  layerIndex: 'layer_index',
  x: 'x',
  y: 'y',
  width: 'width',
  height: 'height',
  rotation: 'rotation',
  geometryVersion: 'geometry_version',
  locked: 'locked',
  parentId: 'parent_id',
  groupId: 'group_id',
  appearanceJson: 'appearance_json',
  detailJson: 'detail_json',
} satisfies Record<Exclude<keyof ArchiveHistoryObject, 'objectId' | 'payload'>, string>;
const fields = Object.keys(columns) as (keyof typeof columns)[];
export const objectColumns = Object.values(columns).join(', ');
export const objectSlots = fields.map(() => '?').join(', ');
const absentObject = fields.map(() => null);

export function objectValues(object: ArchiveHistoryObject) {
  return fields.map((field) =>
    field === 'locked' ? Number(object.locked) : (object[field] ?? null),
  );
}

function sameObject(before: ArchiveHistoryObject, after?: ArchiveHistoryObject) {
  return (
    before === after || (after !== undefined && fields.every((key) => before[key] === after[key]))
  );
}

function samePayload(
  before: ArchiveHistoryPayload | undefined,
  after: ArchiveHistoryPayload | undefined,
): boolean {
  return (
    before?.version === after?.version &&
    before?.kind === after?.kind &&
    before?.json === after?.json
  );
}

export function writeArchiveHistory(
  connection: SqliteConnection,
  boardId: string,
  snapshots: readonly ArchiveHistorySnapshot[],
): void {
  const insertVersion = connection.prepare(`
    INSERT INTO board_versions (
      board_id, revision, title, actor_id, kind, saved_at_millis, source_revision,
      changed_object_count, lifecycle_kind
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertObject = connection.prepare(`
    INSERT INTO board_history_objects (
      board_id, change_revision, object_id, ${objectColumns}
    ) VALUES (?, ?, ?, ${objectSlots})
  `);
  const insertPayload = connection.prepare(`
    INSERT INTO board_history_payloads (
      board_id, change_revision, object_id, payload_version, body_kind, body_json
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);
  const reserveObject = connection.prepare(`
    INSERT OR IGNORE INTO board_used_object_ids (board_id, object_id) VALUES (?, ?)
  `);

  function recordObject(revision: bigint, objectId: string, before?: ArchiveHistoryObject) {
    insertObject.run(
      boardId,
      revision,
      objectId,
      ...(before ? objectValues(before) : absentObject),
    );
  }

  function recordPayload(revision: bigint, objectId: string, before?: ArchiveHistoryPayload) {
    insertPayload.run(
      boardId,
      revision,
      objectId,
      before?.version ?? null,
      before?.kind ?? null,
      before?.json ?? null,
    );
  }

  function writeChanges(
    revision: bigint,
    before: ReadonlyMap<string, ArchiveHistoryObject>,
    after: ReadonlyMap<string, ArchiveHistoryObject>,
  ): void {
    for (const [id, previous] of before) {
      const next = after.get(id);
      if (!sameObject(previous, next)) {
        recordObject(revision, id, previous);
      }
      if (!samePayload(previous.payload, next?.payload)) {
        recordPayload(revision, id, previous.payload);
      }
      if (!next) {
        reserveObject.run(boardId, id);
      }
    }

    for (const [id, next] of after) {
      if (before.has(id)) {
        continue;
      }

      recordObject(revision, id);
      if (next.payload) {
        recordPayload(revision, id);
      }
    }
  }

  let previous: ReadonlyMap<string, ArchiveHistoryObject> | undefined;
  for (const snapshot of snapshots) {
    const current = new Map(snapshot.objects.map((object) => [object.objectId, object]));
    const { kind } = snapshot;
    const lifecycleKind = kind === 'trash' || kind === 'restoreTrash' ? kind : null;
    insertVersion.run(
      boardId,
      snapshot.revision,
      snapshot.title,
      snapshot.actorId ?? null,
      lifecycleKind ? 'content' : kind,
      snapshot.savedAtMillis ?? null,
      snapshot.sourceRevision ?? null,
      snapshot.changedObjectCount,
      lifecycleKind,
    );

    if (previous) {
      writeChanges(snapshot.revision, previous, current);
    }

    previous = current;
  }
}
