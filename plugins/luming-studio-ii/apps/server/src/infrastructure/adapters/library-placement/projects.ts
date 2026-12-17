import { CatalogLibraryError } from '../../../modules/catalog/domain/index.js';
import type {
  CatalogHostRef,
  CatalogProject,
  CatalogPurpose,
  ProjectLookup,
  ProjectPageRequest,
  ProjectPage,
  ProjectPlacement,
  ResolvedProject,
  WorkPlacement,
} from '../../../modules/catalog/domain/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import {
  namedPurpose,
  projectPurposes,
  replayedPurpose,
  requireActiveTag,
  requirePurpose,
  workPurposes,
  writeWorkTagLinks,
} from './tags.js';

export function projectFoldersCte(projectId?: string) {
  return `project_folders(actor_id, folder_id, project_id) AS (
    SELECT actor_id,project_id,project_id FROM catalog_projects WHERE actor_id=$actor
    ${projectId ? 'AND project_id=$project' : ''}
    UNION ALL
    SELECT f.actor_id,f.folder_id,p.project_id FROM catalog_folders f JOIN project_folders p
      ON p.actor_id=f.actor_id AND p.folder_id=f.parent_folder_id
  )`;
}

function project(row: SqliteRow): CatalogProject {
  const projectId = String(row.project_id);
  const name = String(row.name);
  return {
    projectId,
    name,
    archived: Boolean(row.archived),
    hostRef: {
      hostId: String(row.host_id),
      projectId: String(row.host_project_id),
      label: name,
      ...(typeof row.path === 'string' && { path: row.path }),
    },
  };
}

export function getProject(db: SqliteConnection, actor: string, projectId: string) {
  const row = db
    .prepare('SELECT * FROM catalog_projects WHERE actor_id=? AND project_id=?')
    .get(actor, projectId);

  return row && project(row);
}

function checkedHost(ref: CatalogHostRef) {
  const validIdentity = [ref.hostId, ref.projectId, ref.label].every((value) => {
    const hasText = value.trim().length > 0 && value.length <= 256;
    return hasText && !/\p{Cc}/u.test(value);
  });
  const invalidPath =
    ref.path !== undefined && (ref.path.length > 4096 || /\p{Cc}/u.test(ref.path));

  if (!validIdentity || invalidPath) {
    throw new CatalogLibraryError(400, 'Invalid host project identity.');
  }

  return ref;
}

function fromHost(db: SqliteConnection, actor: string, hostRef: CatalogHostRef) {
  const { hostId, projectId } = checkedHost(hostRef);
  const row = db
    .prepare('SELECT * FROM catalog_projects WHERE actor_id=? AND host_id=? AND host_project_id=?')
    .get(actor, hostId, projectId);

  return row && project(row);
}

export function resolveProject(
  db: SqliteConnection,
  actor: string,
  request: ProjectLookup,
): ResolvedProject {
  if (Boolean(request.projectId) === Boolean(request.hostRef)) {
    throw new CatalogLibraryError(400, 'Supply one project identity.');
  }

  const found = request.hostRef
    ? fromHost(db, actor, request.hostRef)
    : getProject(db, actor, request.projectId!);

  return {
    project: found,
    purposes: found ? projectPurposes(db, actor, found.projectId) : [],
    hostMetadataChanged: found && request.hostRef && hostMetadataChanged(found, request.hostRef),
  };
}

export function listProjects(
  db: SqliteConnection,
  actor: string,
  request: ProjectPageRequest,
): ProjectPage {
  const offset = request.offset ?? 0;
  const limit = request.pageSize || 20;
  const validLimit = Number.isSafeInteger(limit) && limit >= 1 && limit <= 100;
  const validOffset = Number.isSafeInteger(offset) && offset >= 0;
  if (!validLimit || !validOffset) {
    throw new CatalogLibraryError(400, 'Invalid project page.');
  }

  const found = db
    .prepare(
      'SELECT * FROM catalog_projects WHERE actor_id=? AND (archived=0 OR ?) ORDER BY name,project_id LIMIT ? OFFSET ?',
    )
    .all(actor, Number(Boolean(request.includeArchived)), limit + 1, offset);

  return {
    projects: found.slice(0, limit).map(project),
    nextOffset: found.length > limit ? offset + limit : undefined,
  };
}

export function folderProject(db: SqliteConnection, actor: string, folderId?: string) {
  if (!folderId) {
    return;
  }

  const row = db
    .prepare(`WITH RECURSIVE chain(folder_id,parent_folder_id) AS (
    SELECT folder_id,parent_folder_id FROM catalog_folders WHERE actor_id=? AND folder_id=?
    UNION ALL SELECT f.folder_id,f.parent_folder_id FROM catalog_folders f JOIN chain c
      ON f.folder_id=c.parent_folder_id WHERE f.actor_id=?
  ) SELECT p.* FROM chain JOIN catalog_projects p ON p.actor_id=? AND p.project_id=chain.folder_id`)
    .get(actor, folderId, actor, actor);

  return row && project(row);
}

function hostMetadataChanged(project: CatalogProject, ref: CatalogHostRef) {
  return (
    project.name !== ref.label || (ref.path !== undefined && project.hostRef.path !== ref.path)
  );
}

function updateProjectBinding(
  db: SqliteConnection,
  actor: string,
  prior: CatalogProject,
  ref: CatalogHostRef,
  archived = prior.archived,
) {
  const changed = hostMetadataChanged(prior, ref) || archived !== prior.archived;
  if (!changed) {
    return { result: prior, changed };
  }

  db.prepare(
    'UPDATE catalog_projects SET name=?,path=COALESCE(?,path),archived=? WHERE actor_id=? AND project_id=?',
  ).run(ref.label, ref.path ?? null, Number(archived), actor, prior.projectId);

  if (prior.name !== ref.label) {
    db.prepare('UPDATE catalog_folders SET name=? WHERE actor_id=? AND folder_id=?').run(
      ref.label,
      actor,
      prior.projectId,
    );
  }

  return { result: getProject(db, actor, prior.projectId)!, changed };
}

export function syncProject(db: SqliteConnection, actor: string, ref: CatalogHostRef) {
  const prior = fromHost(db, actor, ref);
  if (!prior) {
    throw new CatalogLibraryError(404, 'The host project is not bound to Studio.');
  }

  return updateProjectBinding(db, actor, prior, ref);
}

function createProjectBinding(db: SqliteConnection, actor: string, ref: CatalogHostRef) {
  const id = String(db.prepare('SELECT lower(hex(randomblob(16))) AS id').get()!.id);
  db.prepare('INSERT INTO catalog_folders (actor_id,folder_id,name) VALUES(?,?,?)').run(
    actor,
    id,
    ref.label,
  );
  db.prepare(
    'INSERT INTO catalog_projects (actor_id,project_id,host_id,host_project_id,name,path) VALUES(?,?,?,?,?,?)',
  ).run(actor, id, ref.hostId, ref.projectId, ref.label, ref.path ?? null);

  return { projectId: id, name: ref.label, hostRef: ref, archived: false };
}

function ensureProject(db: SqliteConnection, actor: string, ref: CatalogHostRef) {
  const prior = fromHost(db, actor, ref);

  return prior
    ? updateProjectBinding(db, actor, prior, ref, false).result
    : createProjectBinding(db, actor, ref);
}

function placementPurposes(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  request: ProjectPlacement,
): CatalogPurpose[] {
  const ids = [...new Set(request.tagIds ?? [])].sort();
  const purposes = new Map<string, CatalogPurpose>();
  for (const id of ids) {
    const purpose = requireActiveTag(requirePurpose(db, actor, projectId, id));
    purposes.set(id, purpose);
  }
  const names = [...new Set((request.purposeNames ?? []).map((name) => name.trim()))].sort();
  for (const name of names) {
    const { purpose } = namedPurpose(db, actor, projectId, name);
    if (!purpose.retired) {
      purposes.set(purpose.purposeId, purpose);
    }
  }

  return [...purposes.values()];
}

export function preparePlacement(
  db: SqliteConnection,
  actor: string,
  request: ProjectPlacement,
  folderId?: string,
): WorkPlacement {
  if (request.projectId && request.hostRef) {
    throw new CatalogLibraryError(400, 'Supply one project identity.');
  }

  let explicit: CatalogProject | undefined;
  if (request.hostRef) {
    explicit = ensureProject(db, actor, request.hostRef);
  } else if (request.projectId) {
    explicit = getProject(db, actor, request.projectId);
  }

  if (request.projectId && !explicit) {
    throw new CatalogLibraryError(404, 'Project not found.');
  }

  const parent = folderProject(db, actor, folderId);
  if (folderId && explicit && explicit.projectId !== parent?.projectId) {
    throw new CatalogLibraryError(409, 'Folder belongs to another project.');
  }

  const selected = explicit ?? parent;
  if (!selected) {
    if (request.purposeNames?.length || request.tagIds?.length) {
      throw new CatalogLibraryError(400, 'A project is required to assign tags.');
    }

    return { folderId };
  }
  return {
    projectId: selected.projectId,
    projectName: selected.name,
    folderId: folderId ?? selected.projectId,
    purposes: placementPurposes(db, actor, selected.projectId, request),
  };
}

export function assignInitialPurposes(
  db: SqliteConnection,
  actor: string,
  kind: 'board' | 'htmlPage' | 'workbook' | 'document',
  id: string,
  placement: WorkPlacement,
): WorkPlacement {
  const { projectId, purposes } = placement;
  if (!projectId || !purposes?.length) {
    return placement;
  }

  writeWorkTagLinks(
    db,
    actor,
    projectId,
    kind,
    id,
    purposes.map(({ purposeId }) => purposeId),
    true,
  );

  return {
    ...placement,
    purposes: workPurposes(db, actor, projectId, kind, id),
  };
}

export function moveTarget(
  db: SqliteConnection,
  actor: string,
  currentFolder: string | undefined,
  targetFolder: string | undefined,
  explicitProjectId?: string,
  hostRef?: CatalogHostRef,
): WorkPlacement {
  if (explicitProjectId && hostRef) {
    throw new CatalogLibraryError(400, 'Supply one project identity.');
  }

  const requested = hostRef
    ? (fromHost(db, actor, hostRef) ?? createProjectBinding(db, actor, hostRef))
    : undefined;
  const projectId = requested?.projectId ?? explicitProjectId;
  const target = targetFolder ?? projectId;
  const project = folderProject(db, actor, target);
  if (projectId && project?.projectId !== projectId) {
    throw new CatalogLibraryError(409, 'Target folder is outside the requested project.');
  }

  const current = folderProject(db, actor, currentFolder);
  if (current && current.projectId !== project?.projectId) {
    throw new CatalogLibraryError(409, 'Move would change the owning project.');
  }

  return { folderId: target, projectId: project?.projectId };
}

export function readPlacement(
  db: SqliteConnection,
  actor: string,
  kind: 'board' | 'htmlPage' | 'workbook' | 'document',
  id: string,
  folderId: string | undefined,
): WorkPlacement {
  const bound = folderProject(db, actor, folderId);
  if (!bound) {
    return { folderId };
  }

  return {
    folderId,
    projectId: bound.projectId,
    projectName: bound.name,
    purposes: workPurposes(db, actor, bound.projectId, kind, id),
  };
}

export function encodePlacement(value: WorkPlacement) {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
}

export function decodePlacement(text: string): WorkPlacement {
  const placement = JSON.parse(text, (key, v: unknown) =>
    key === 'version' && typeof v === 'string' ? BigInt(v) : v,
  ) as WorkPlacement;

  return { ...placement, purposes: placement.purposes?.map((purpose) => replayedPurpose(purpose)) };
}
