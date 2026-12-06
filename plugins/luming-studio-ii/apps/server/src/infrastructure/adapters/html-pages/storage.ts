import { readPlacement } from '../library-placement/index.js';
import type {
  HtmlPageEntry,
  HtmlPageRevision,
  HtmlPageRevisionPage,
  HtmlPageSnapshot,
} from '../../../modules/html-pages/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';

export interface StoredPage {
  readonly entry: HtmlPageEntry;
  readonly headRevision: bigint;
  readonly trashedAtMillis: bigint | null;
}

export function requiredText(value: unknown): string {
  if (typeof value !== 'string') {
    throw new TypeError('Invalid stored HTML page text value.');
  }

  return value;
}

export function unsignedInteger(value: unknown): bigint {
  if (typeof value === 'bigint' && value >= 0n) {
    return value;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return BigInt(value);
  }
  if (typeof value === 'string' && /^[0-9]+$/u.test(value)) {
    return BigInt(value);
  }

  throw new TypeError('Invalid stored HTML page integer value.');
}

export function readEntry(row: Record<string, unknown>): HtmlPageEntry {
  const folder = row.folder_id;
  return {
    pageId: requiredText(row.page_id),
    title: requiredText(row.title),
    pinned: unsignedInteger(row.pinned) === 1n,
    updatedAtMillis: unsignedInteger(row.updated_at_millis),
    entryVersion: unsignedInteger(row.entry_version),
    folderId: folder === null ? undefined : requiredText(folder),
  };
}

export function findStoredPage(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
): StoredPage | undefined {
  const lookup = connection.prepare(
    `SELECT page_id, title, pinned, updated_at_millis, entry_version, folder_id,
            head_revision, trashed_at_millis
       FROM html_pages WHERE owner_actor_id = ? AND page_id = ?`,
  );
  lookup.setReadBigInts(true);
  const row = lookup.get(actorId, pageId);

  return row
    ? {
        entry: readEntry(row),
        headRevision: unsignedInteger(row.head_revision),
        trashedAtMillis:
          row.trashed_at_millis === null ? null : unsignedInteger(row.trashed_at_millis),
      }
    : undefined;
}

export function readTrashedFolderHtmlPages(
  connection: SqliteConnection,
  actorId: string,
  pageIds: readonly string[],
  trashedAtMillis: number,
) {
  const query = connection.prepare(`SELECT page_id, folder_id, entry_version FROM html_pages
    WHERE owner_actor_id=? AND trashed_at_millis=? AND folder_id IS NOT NULL
      AND page_id IN (SELECT value FROM json_each(?)) ORDER BY page_id`);
  query.setReadBigInts(true);

  return query.all(actorId, trashedAtMillis, JSON.stringify(pageIds)).map((row) => ({
    id: requiredText(row.page_id),
    folderId: requiredText(row.folder_id),
    entryVersion: unsignedInteger(row.entry_version),
  }));
}

export function findPage(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
): StoredPage | undefined {
  const page = findStoredPage(connection, actorId, pageId);
  if (!page) {
    return;
  }

  return {
    ...page,
    entry: {
      ...page.entry,
      ...readPlacement(connection, actorId, 'htmlPage', pageId, page.entry.folderId),
    },
  };
}

export function folderExists(
  connection: SqliteConnection,
  actorId: string,
  folderId: string | undefined,
): boolean {
  return (
    folderId === undefined ||
    connection
      .prepare('SELECT 1 FROM catalog_active_folders WHERE actor_id = ? AND folder_id = ?')
      .get(actorId, folderId) !== undefined
  );
}

export function readRevision(
  connection: SqliteConnection,
  pageId: string,
  revision: bigint,
): string | undefined {
  const row = connection
    .prepare('SELECT source FROM html_page_revisions WHERE page_id = ? AND revision = ?')
    .get(pageId, revision);

  return row ? requiredText(row.source) : undefined;
}

export function writeRevision(
  connection: SqliteConnection,
  pageId: string,
  revision: bigint,
  atMillis: bigint,
  source: string,
): void {
  connection
    .prepare(
      'INSERT INTO html_page_revisions (page_id, revision, updated_at_millis, source) VALUES (?, ?, ?, ?)',
    )
    .run(pageId, revision, atMillis, source);
}

export function getPage(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
  revision?: bigint,
): HtmlPageSnapshot | undefined {
  const page = findPage(connection, actorId, pageId);
  if (!page || page.trashedAtMillis !== null) {
    return;
  }

  const requested = revision ?? page.headRevision;
  const source = readRevision(connection, pageId, requested);
  return source === undefined
    ? undefined
    : {
        entry: page.entry,
        revision: requested,
        source,
        starter:
          requested === 0n &&
          Boolean(
            connection.prepare('SELECT 1 FROM html_page_starters WHERE page_id=?').get(pageId),
          ),
      };
}

function readRevisionSummary(row: Record<string, unknown>): HtmlPageRevision {
  return {
    revision: unsignedInteger(row.revision),
    updatedAtMillis: unsignedInteger(row.updated_at_millis),
  };
}

export function listPageRevisions(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
  beforeRevision: bigint | undefined,
  pageSize: number,
): HtmlPageRevisionPage | undefined {
  const page = findPage(connection, actorId, pageId);
  if (!page || page.trashedAtMillis !== null) {
    return;
  }

  const query = connection.prepare(
    `SELECT revision, updated_at_millis FROM html_page_revisions
       WHERE page_id = ? AND (? IS NULL OR revision < ?)
       ORDER BY revision DESC LIMIT ?`,
  );
  query.setReadBigInts(true);
  const entries = query.all(pageId, beforeRevision ?? null, beforeRevision ?? null, pageSize + 1);
  const revisions = entries.slice(0, pageSize).map(readRevisionSummary);
  return {
    revisions,
    nextBeforeRevision: entries.length > pageSize ? revisions.at(-1)?.revision : undefined,
  };
}
