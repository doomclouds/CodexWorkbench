import type { SqliteConnection } from '../../platform/index.js';

interface BoardRegistration {
  readonly boardId: string;
  readonly ownerId: string;
  readonly title: string;
  readonly revision: bigint;
  readonly updatedAtMillis: number | bigint;
  readonly pinned: boolean;
  readonly entryVersion: bigint;
}

export function registerBoard(
  connection: SqliteConnection,
  { boardId, ownerId, title, revision, updatedAtMillis, pinned, entryVersion }: BoardRegistration,
): void {
  connection
    .prepare('INSERT INTO boards (board_id, title, revision) VALUES (?, ?, ?)')
    .run(boardId, title, revision);
  connection
    .prepare('INSERT INTO board_members (board_id, actor_id, can_edit) VALUES (?, ?, 1)')
    .run(boardId, ownerId);
  connection
    .prepare('INSERT INTO board_lifecycle (board_id, owner_actor_id) VALUES (?, ?)')
    .run(boardId, ownerId);
  connection
    .prepare(`
      INSERT INTO catalog_entries (board_id, updated_at_millis, pinned, entry_version)
      VALUES (?, ?, ?, ?)
    `)
    .run(boardId, updatedAtMillis, Number(pinned), entryVersion);
}
