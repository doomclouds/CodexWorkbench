import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type {
  CatalogPurpose,
  PurposeRequest,
  PurposeResult,
} from '../../../modules/catalog/domain/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { folderProject, getProject } from './projects.js';
import {
  namedPurpose,
  projectPurposes,
  replayedPurpose,
  requireActiveTag,
  requirePurpose,
  tagColor,
  updateTag,
  workPurposes,
  writeWorkTagLinks,
} from './tags.js';

const versionedActions = new Set<PurposeRequest['action']>(['update', 'retire', 'undo_retire']);

type PurposeChange = { readonly result: PurposeResult; readonly changed: boolean };

export function removeWorkPurposes(
  db: SqliteConnection,
  kind: 'board' | 'htmlPage' | 'workbook' | 'document',
  workId: string,
) {
  db.prepare(`UPDATE catalog_purposes AS purpose SET version=version+1 WHERE EXISTS (
    SELECT 1 FROM catalog_work_purposes AS link WHERE link.kind=? AND link.work_id=?
      AND link.actor_id=purpose.actor_id AND link.project_id=purpose.project_id
      AND link.purpose_id=purpose.purpose_id
  )`).run(kind, workId);
  db.prepare('DELETE FROM catalog_work_purposes WHERE kind=? AND work_id=?').run(kind, workId);
}

function requireWork(db: SqliteConnection, actor: string, request: PurposeRequest) {
  const { workKind, workId, projectId } = request;
  const missingKind = workKind === undefined;
  if (!workId || missingKind) {
    throw new CatalogLibraryError(400, 'Supply a work kind and work ID.');
  }

  const queries = {
    board: `SELECT p.folder_id FROM catalog_board_placements p
      JOIN board_lifecycle l ON l.board_id=p.board_id
      WHERE p.actor_id=? AND p.board_id=? AND l.owner_actor_id=p.actor_id AND l.trashed_at_millis IS NULL`,
    workbook:
      'SELECT folder_id FROM workbooks WHERE owner_actor_id=? AND workbook_id=? AND trashed_at_millis IS NULL',
    htmlPage:
      'SELECT folder_id FROM html_pages WHERE owner_actor_id=? AND page_id=? AND trashed_at_millis IS NULL',
    document:
      'SELECT folder_id FROM documents WHERE owner_actor_id=? AND document_id=? AND trashed_at_millis IS NULL',
  } as const;
  const row = db.prepare(queries[workKind]).get(actor, workId);

  if (
    !row ||
    typeof row.folder_id !== 'string' ||
    folderProject(db, actor, row.folder_id)?.projectId !== projectId
  ) {
    throw new CatalogLibraryError(404, 'Work not found in this project.');
  }

  return { workId, workKind };
}

function changeMembership(
  db: SqliteConnection,
  actor: string,
  request: PurposeRequest,
  purpose: CatalogPurpose,
  { workKind, workId }: ReturnType<typeof requireWork>,
): PurposeChange {
  requireActiveTag(purpose);
  const key = [actor, request.projectId, purpose.purposeId] as const;
  const affectedWorks = writeWorkTagLinks(
    db,
    actor,
    request.projectId,
    workKind,
    workId,
    [purpose.purposeId],
    request.action !== 'detach',
  );

  return {
    result: {
      purpose: requirePurpose(db, ...key),
      purposes: workPurposes(db, actor, request.projectId, workKind, workId),
      affectedWorks,
    },
    changed: affectedWorks > 0,
  };
}

function createTag(db: SqliteConnection, actor: string, request: PurposeRequest): PurposeChange {
  const { projectId, name, color, workId, workKind } = request;
  if (request.purposeId !== undefined || request.expectedVersion !== undefined) {
    throw new CatalogLibraryError(400, 'Create a tag by name.');
  }

  const work =
    workId === undefined && workKind === undefined ? undefined : requireWork(db, actor, request);
  const { purpose, created } = namedPurpose(
    db,
    actor,
    projectId,
    name ?? '',
    color === undefined ? undefined : tagColor(color),
  );

  if (purpose.retired) {
    throw new CatalogLibraryError(409, 'A retired tag already uses this name.');
  }

  if (work) {
    const { result, changed } = changeMembership(db, actor, request, purpose, work);
    return { result: { ...result, created }, changed: created || changed };
  }
  return { result: { purpose, purposes: [], affectedWorks: 0, created }, changed: created };
}

function applyPurpose(db: SqliteConnection, actor: string, request: PurposeRequest): PurposeChange {
  const { action, projectId } = request;
  if (action === 'list') {
    return {
      result: { purposes: projectPurposes(db, actor, projectId), affectedWorks: 0 },
      changed: false,
    };
  }
  if (action === 'create') {
    return createTag(db, actor, request);
  }
  if (request.color !== undefined && action !== 'update') {
    throw new CatalogLibraryError(400, 'Set a color when creating or updating a tag.');
  }

  const { purpose, created } =
    action === 'enable' && !request.purposeId
      ? namedPurpose(db, actor, projectId, request.name ?? '')
      : { purpose: requirePurpose(db, actor, projectId, request.purposeId), created: false };
  const key = [actor, projectId, purpose.purposeId] as const;

  if (action === 'preview_retire') {
    return {
      result: { purpose, purposes: [], affectedWorks: purpose.affectedWorks },
      changed: false,
    };
  }

  if (versionedActions.has(action) || request.expectedVersion !== undefined) {
    if (request.expectedVersion !== purpose.version) {
      throw new CatalogLibraryError(
        409,
        'The tag or its assignments changed. Read it again before trying again.',
      );
    }
  }
  let affectedWorks = 0;
  switch (action) {
    case 'update': {
      if (request.name === undefined && request.color === undefined) {
        throw new CatalogLibraryError(400, 'Supply a tag name or color to update.');
      }

      const updated = updateTag(db, actor, projectId, purpose, request);
      const changed = updated.version !== purpose.version;
      return {
        result: {
          purpose: updated,
          purposes: [],
          affectedWorks: changed ? updated.affectedWorks : 0,
        },
        changed,
      };
    }
    case 'enable':
      if (purpose.retired) {
        db.prepare(
          'DELETE FROM catalog_work_purposes WHERE actor_id=? AND project_id=? AND purpose_id=?',
        ).run(...key);
        db.prepare(
          'UPDATE catalog_purposes SET retired=0,version=version+1 WHERE actor_id=? AND project_id=? AND purpose_id=?',
        ).run(...key);
      }
      break;
    case 'undo_retire':
    case 'retire': {
      const retire = action === 'retire';
      if (purpose.retired === retire) {
        throw new CatalogLibraryError(409, 'The tag lifecycle has changed.');
      }

      affectedWorks = purpose.affectedWorks;
      db.prepare(
        'UPDATE catalog_purposes SET retired=?,version=version+1 WHERE actor_id=? AND project_id=? AND purpose_id=?',
      ).run(Number(retire), ...key);
      break;
    }
    case 'attach':
    case 'detach':
      return changeMembership(db, actor, request, purpose, requireWork(db, actor, request));
    default:
      throw new CatalogLibraryError(400, 'Invalid purpose action.');
  }

  const updated = requirePurpose(db, ...key);
  return {
    result: { purpose: updated, purposes: [], affectedWorks },
    changed: created || updated.version !== purpose.version,
  };
}

export function managePurpose(
  db: SqliteConnection,
  actor: string,
  request: PurposeRequest,
): PurposeChange {
  if (!getProject(db, actor, request.projectId)) {
    throw new CatalogLibraryError(404, 'Project not found.');
  }
  if (request.action === 'list' || request.action === 'preview_retire') {
    return applyPurpose(db, actor, request);
  }

  const {
    commandId,
    projectId,
    action,
    purposeId,
    name,
    workKind,
    workId,
    expectedVersion,
    color,
  } = request;

  if (!commandId?.trim() || commandId.length > 128) {
    throw new CatalogLibraryError(400, 'A command ID is required.');
  }

  const signature = JSON.stringify([
    projectId,
    action,
    purposeId,
    name,
    workKind,
    workId,
    expectedVersion?.toString(),
    ...(color === undefined ? [] : [color]),
  ]);
  const prior = db
    .prepare(
      'SELECT signature,result FROM catalog_purpose_receipts WHERE actor_id=? AND command_id=?',
    )
    .get(actor, commandId);

  if (prior) {
    if (prior.signature !== signature) {
      throw new CatalogLibraryError(409, 'Command ID already used.');
    }

    const replay = JSON.parse(String(prior.result), (k, v: unknown) =>
      k === 'version' && typeof v === 'string' ? BigInt(v) : v,
    ) as PurposeResult;

    const sameTag = (tag: CatalogPurpose) =>
      tag.purposeId === replay.purpose?.purposeId && tag.version === replay.purpose.version;
    const historicalCount =
      replay.purpose?.affectedWorks ??
      replay.purposes.find(sameTag)?.affectedWorks ??
      (action === 'retire' || action === 'undo_retire' ? replay.affectedWorks : undefined);

    return {
      result: {
        ...replay,
        purpose: replay.purpose && replayedPurpose(replay.purpose, historicalCount),
        purposes: replay.purposes.map((tag) =>
          replayedPurpose(tag, sameTag(tag) ? historicalCount : undefined),
        ),
      },
      changed: false,
    };
  }
  const change = applyPurpose(db, actor, request);
  const saved = JSON.stringify(change.result, (_k, v: unknown) =>
    typeof v === 'bigint' ? v.toString() : v,
  );
  db.prepare('INSERT INTO catalog_purpose_receipts VALUES(?,?,?,?)').run(
    actor,
    commandId,
    signature,
    saved,
  );

  return change;
}
