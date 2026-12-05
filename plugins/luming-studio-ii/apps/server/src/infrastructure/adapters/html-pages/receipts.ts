import { encodePlacement, decodePlacement } from '../library-placement/index.js';
import type {
  HtmlPageEntry,
  HtmlPageRejected,
  HtmlPageRejection,
  HtmlPageWrite,
  HtmlPageWriteResult,
} from '../../../modules/html-pages/ports/index.js';
import type { SqliteConnection } from '../../platform/index.js';
import { readEntry, readRevision, requiredText, unsignedInteger } from './storage.js';

export function rejected(reason: HtmlPageRejection): HtmlPageRejected {
  return { kind: 'rejected', reason };
}

function recordSnapshot(entry: HtmlPageEntry): string {
  return JSON.stringify({
    page_id: entry.pageId,
    title: entry.title,
    pinned: entry.pinned ? 1 : 0,
    updated_at_millis: entry.updatedAtMillis.toString(),
    entry_version: entry.entryVersion.toString(),
    folder_id: entry.folderId ?? null,
    ...(entry.projectId && {
      placement: encodePlacement({
        projectId: entry.projectId,
        projectName: entry.projectName,
        purposes: entry.purposes,
        folderId: entry.folderId,
      }),
    }),
  });
}

function readSnapshot(value: unknown): HtmlPageEntry {
  const record: unknown = JSON.parse(requiredText(value));
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new TypeError('Invalid stored HTML page command receipt.');
  }

  const row = record as Record<string, unknown>;
  return {
    ...readEntry(row),
    ...(typeof row.placement === 'string' && decodePlacement(row.placement)),
  };
}

export function replay(
  connection: SqliteConnection,
  command: HtmlPageWrite,
): HtmlPageWriteResult | undefined {
  const lookup = connection.prepare(
    `SELECT request_fingerprint, page_id, entry_snapshot, body_revision
       FROM html_page_command_receipts WHERE owner_actor_id = ? AND command_id = ?`,
  );
  lookup.setReadBigInts(true);
  const prior = lookup.get(command.actorId, command.commandId);
  if (!prior) {
    return;
  }
  if (prior.request_fingerprint !== command.fingerprint) {
    return rejected('commandConflict');
  }
  if (prior.entry_snapshot === null) {
    return rejected('notFound');
  }

  const entry = readSnapshot(prior.entry_snapshot);
  if (prior.body_revision === null) {
    return { kind: 'replayed', entry };
  }

  const revision = unsignedInteger(prior.body_revision);
  const source = readRevision(connection, requiredText(prior.page_id), revision);
  return source === undefined
    ? rejected('notFound')
    : { kind: 'replayed', entry, body: { revision, source } };
}

type CommittedPageWrite = Extract<HtmlPageWriteResult, { readonly entry: HtmlPageEntry }>;

export function recordReceipt(
  connection: SqliteConnection,
  command: HtmlPageWrite,
  result: CommittedPageWrite,
): void {
  connection
    .prepare(
      `INSERT INTO html_page_command_receipts
        (owner_actor_id, command_id, request_fingerprint, page_id, entry_snapshot, body_revision)
        VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      command.actorId,
      command.commandId,
      command.fingerprint,
      result.entry.pageId,
      recordSnapshot(result.entry),
      result.body?.revision ?? null,
    );
}

export function forgetPurgedSnapshots(
  connection: SqliteConnection,
  actorId: string,
  pageId: string,
): void {
  connection
    .prepare(
      `UPDATE html_page_command_receipts SET entry_snapshot = NULL, body_revision = NULL
        WHERE owner_actor_id = ? AND page_id = ?`,
    )
    .run(actorId, pageId);
}
