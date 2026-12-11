import { CatalogLibraryError, type CatalogPurpose } from '../../../modules/catalog/domain/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { defaultTagColor } from './schema.js';

const tagCount = `SELECT COUNT(*) FROM catalog_work_purposes AS x
  WHERE x.actor_id=p.actor_id AND x.project_id=p.project_id AND x.purpose_id=p.purpose_id`;
const purposeColumns = `p.*, (${tagCount}) AS affected_works`;

export const activeWorkTagJoin = `CROSS JOIN catalog_purposes AS p
  ON p.actor_id=links.actor_id AND p.project_id=links.project_id
    AND p.purpose_id=links.purpose_id AND p.retired=0`;

type CountedPurpose = CatalogPurpose & { readonly affectedWorks: number };

function readPurpose(row: SqliteRow): CountedPurpose {
  return {
    purposeId: String(row.purpose_id),
    name: String(row.name),
    retired: Boolean(row.retired),
    version: BigInt(String(row.version)),
    color: String(row.color),
    affectedWorks: Number(row.affected_works),
  };
}

export function replayedPurpose(purpose: CatalogPurpose, historicalCount?: number): CatalogPurpose {
  const affectedWorks = purpose.affectedWorks ?? historicalCount;
  return {
    ...purpose,
    color: purpose.color ?? defaultTagColor,
    ...(affectedWorks !== undefined && { affectedWorks }),
  };
}

function findPurpose(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  column: 'purpose_id' | 'name',
  value: string,
): CountedPurpose | undefined {
  const stmt = db.prepare(`SELECT ${purposeColumns} FROM catalog_purposes AS p
    WHERE actor_id=? AND project_id=? AND ${column}=?`);
  stmt.setReadBigInts(true);
  const row = stmt.get(actor, projectId, value);
  return row && readPurpose(row);
}

export function requirePurpose(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  id: string | undefined,
): CountedPurpose {
  const found = findPurpose(db, actor, projectId, 'purpose_id', id ?? '');
  if (!found) {
    throw new CatalogLibraryError(404, 'Project tag not found.');
  }

  return found;
}

export function requireActiveTag(purpose: CatalogPurpose): CatalogPurpose {
  if (purpose.retired) {
    throw new CatalogLibraryError(409, 'The project tag has been retired.');
  }

  return purpose;
}

export function projectPurposes(db: SqliteConnection, actor: string, projectId: string) {
  const stmt = db.prepare(`SELECT ${purposeColumns} FROM catalog_purposes AS p
    WHERE actor_id=? AND project_id=? ORDER BY name,purpose_id`);
  stmt.setReadBigInts(true);
  return stmt.all(actor, projectId).map(readPurpose);
}

export function workPurposes(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  kind: 'board' | 'htmlPage' | 'workbook' | 'document',
  workId: string,
  page?: { readonly limit: number; readonly offset: number },
) {
  const pagination = page ? 'LIMIT ? OFFSET ?' : '';
  const stmt = db.prepare(`SELECT ${purposeColumns} FROM (
    SELECT p.* FROM catalog_work_purposes AS links
    ${activeWorkTagJoin}
    WHERE links.actor_id=? AND links.project_id=? AND links.kind=? AND links.work_id=?
    ORDER BY p.name,p.purpose_id ${pagination}
  ) AS p ORDER BY p.name,p.purpose_id`);
  stmt.setReadBigInts(true);
  return stmt
    .all(actor, projectId, kind, workId, ...(page ? [page.limit, page.offset] : []))
    .map(readPurpose);
}

export function readWorkPurposesPage(
  db: SqliteConnection,
  actor: string,
  works: readonly (readonly [string, 'board' | 'htmlPage' | 'workbook' | 'document', string])[],
  maxPurposes?: number,
) {
  const purposes = new Map<string, CatalogPurpose[]>();
  if (works.length === 0) {
    return purposes;
  }

  const rank =
    maxPurposes === undefined
      ? ''
      : ', ROW_NUMBER() OVER (PARTITION BY selected.key ORDER BY p.name,p.purpose_id) AS tag_rank';
  const filterRank = maxPurposes === undefined ? '' : 'WHERE tag_rank<=?';
  const stmt = db.prepare(`WITH matches AS (
      SELECT p.*, links.kind || ':' || links.work_id AS work_key ${rank}
      FROM json_each(?) AS selected
      CROSS JOIN catalog_work_purposes AS links
        ON links.actor_id=? AND links.project_id=json_extract(selected.value,'$[0]')
        AND links.kind=json_extract(selected.value,'$[1]') AND links.work_id=json_extract(selected.value,'$[2]')
      ${activeWorkTagJoin}
    ), page_tags AS MATERIALIZED (
      SELECT * FROM matches ${filterRank}
    ), tag_counts AS MATERIALIZED (
      SELECT p.*, (${tagCount}) AS affected_works
      FROM (SELECT DISTINCT actor_id,project_id,purpose_id FROM page_tags) AS p
    )
    SELECT page_tags.*, tag_counts.affected_works FROM page_tags
    JOIN tag_counts USING (actor_id,project_id,purpose_id)
    ORDER BY page_tags.name,page_tags.purpose_id`);
  stmt.setReadBigInts(true);
  for (const row of stmt.all(
    JSON.stringify(works),
    actor,
    ...(maxPurposes === undefined ? [] : [maxPurposes]),
  )) {
    const key = String(row.work_key);
    const entries = purposes.get(key) ?? [];
    entries.push(readPurpose(row));
    purposes.set(key, entries);
  }

  return purposes;
}

export function writeWorkTagLinks(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  kind: 'board' | 'htmlPage' | 'workbook' | 'document',
  workId: string,
  purposeIds: readonly string[],
  attach: boolean,
) {
  const sql = attach
    ? `INSERT INTO catalog_work_purposes (actor_id,project_id,purpose_id,kind,work_id)
       VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING`
    : `DELETE FROM catalog_work_purposes
       WHERE actor_id=? AND project_id=? AND purpose_id=? AND kind=? AND work_id=?`;
  const changeLink = db.prepare(sql);
  const incrementVersion = db.prepare(`UPDATE catalog_purposes SET version=version+1
      WHERE actor_id=? AND project_id=? AND purpose_id=?`);
  let changedLinks = 0;
  for (const purposeId of purposeIds) {
    const { changes } = changeLink.run(actor, projectId, purposeId, kind, workId);
    if (changes) {
      incrementVersion.run(actor, projectId, purposeId);
      changedLinks += Number(changes);
    }
  }

  return changedLinks;
}

export function tagName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 200 || /\p{Cc}/u.test(value)) {
    throw new CatalogLibraryError(400, 'Invalid tag name.');
  }

  return name;
}

export function tagColor(value: string): string {
  if (!/^#[\dA-F]{6}$/iu.test(value)) {
    throw new CatalogLibraryError(400, 'Tag color must use #RRGGBB.');
  }

  return value.toUpperCase();
}

export function namedPurpose(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  value: string,
  color = defaultTagColor,
) {
  const name = tagName(value);
  const insert =
    db.prepare(`INSERT INTO catalog_purposes (actor_id,project_id,purpose_id,name,color)
    VALUES(?,?,lower(hex(randomblob(16))),?,?)
    ON CONFLICT(actor_id,project_id,name) DO NOTHING`);
  const created = Number(insert.run(actor, projectId, name, color).changes) === 1;
  return { purpose: findPurpose(db, actor, projectId, 'name', name)!, created };
}

export function updateTag(
  db: SqliteConnection,
  actor: string,
  projectId: string,
  purpose: CountedPurpose,
  values: { readonly name?: string; readonly color?: string },
) {
  const name = values.name === undefined ? purpose.name : tagName(values.name);
  const color = values.color === undefined ? purpose.color : tagColor(values.color);
  if (name !== purpose.name && findPurpose(db, actor, projectId, 'name', name)) {
    throw new CatalogLibraryError(409, 'A tag with this name already exists.');
  }
  if (name === purpose.name && color === purpose.color) {
    return purpose;
  }

  db.prepare(`UPDATE catalog_purposes SET name=?,color=?,version=version+1
    WHERE actor_id=? AND project_id=? AND purpose_id=?`).run(
    name,
    color,
    actor,
    projectId,
    purpose.purposeId,
  );

  return requirePurpose(db, actor, projectId, purpose.purposeId);
}
