import type {
  BrowserSession,
  GuestRole,
  Invitation,
  ShareSettings,
  SharingMember,
  SharingReader,
} from '../../../modules/sharing/ports/index.js';
import type { SqliteConnection, SqliteRow } from '../../platform/index.js';
import { readActiveBoardGuest, readBoardAccess } from '../authorization/index.js';

function readText(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid stored sharing text for ' + field + '.');
  }

  return value;
}

function readVersion(value: unknown, field: string): bigint {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new Error('Invalid stored sharing version for ' + field + '.');
  }

  return value;
}

function readFlag(value: unknown, field: string): boolean {
  if (value !== 0n && value !== 1n) {
    throw new Error('Invalid stored sharing flag for ' + field + '.');
  }

  return value === 1n;
}

function readRole(value: unknown): GuestRole {
  if (value === 'editor' || value === 'commenter' || value === 'viewer') {
    return value;
  }

  throw new Error('Invalid stored guest role.');
}

function readScope(value: unknown): ShareSettings['scope'] {
  if (value === 'local' || value === 'lan') {
    return value;
  }

  throw new Error('Invalid stored sharing scope.');
}

function readSettings(row: SqliteRow): ShareSettings {
  return {
    enabled: readFlag(row.enabled, 'enabled'),
    scope: readScope(row.scope),
    version: readVersion(row.version, 'version'),
  };
}

function readInvitation(row: SqliteRow): Invitation {
  return {
    role: readRole(row.role),
    seed: readText(row.seed, 'seed'),
    enabled: readFlag(row.enabled, 'enabled'),
    version: readVersion(row.version, 'version'),
  };
}

function readMember(row: SqliteRow): SharingMember {
  return {
    actorId: readText(row.actor_id, 'actor_id'),
    name: readText(row.name, 'name'),
    nameKey: readText(row.name_key, 'name_key'),
    role: readRole(row.role),
    invitationVersion: readVersion(row.invitation_version, 'invitation_version'),
    removed: readFlag(row.removed, 'removed'),
    lastSeenAtMillis:
      row.last_seen_at_millis === null
        ? undefined
        : Number(readVersion(row.last_seen_at_millis, 'last_seen_at_millis')),
  };
}

function readSession(row: SqliteRow): BrowserSession {
  const expiresAt = Number(readVersion(row.expires_at_millis, 'expires_at_millis'));
  if (!Number.isSafeInteger(expiresAt)) {
    throw new Error('Invalid browser session expiry.');
  }

  return { actorId: readText(row.actor_id, 'actor_id'), expiresAt };
}

const invitations =
  'SELECT role, seed, enabled, version FROM board_sharing_invites WHERE board_id = ?';
const members = `SELECT actor_id, name, name_key, role, invitation_version, removed, last_seen_at_millis
 FROM board_sharing_members WHERE board_id = ?`;

export function createSharingReader(connection: SqliteConnection): SharingReader {
  function query(sql: string) {
    const statement = connection.prepare(sql);
    statement.setReadBigInts(true);
    return statement;
  }

  function findMember(boardId: string, column: 'actor_id' | 'name_key', value: string) {
    const row = query(members + ' AND ' + column + ' = ?').get(boardId, value);
    return row && readMember(row);
  }

  return {
    activeSharingScopes() {
      return query(`
        SELECT DISTINCT s.scope
        FROM board_sharing AS s
        JOIN board_lifecycle AS l ON l.board_id = s.board_id
        JOIN board_members AS m ON m.board_id = s.board_id AND m.actor_id = l.owner_actor_id
        WHERE s.enabled = 1 AND l.trashed_at_millis IS NULL
        ORDER BY s.scope
      `)
        .all()
        .map(({ scope }) => readScope(scope));
    },
    getBoard(boardId) {
      const row = query(`
        SELECT b.title FROM boards AS b
        LEFT JOIN board_lifecycle AS l ON l.board_id = b.board_id
        WHERE b.board_id = ? AND l.trashed_at_millis IS NULL
      `).get(boardId);

      return row && { boardId, title: readText(row.title, 'title') };
    },
    ownsBoard(boardId, actorId) {
      return readBoardAccess(connection, boardId, actorId)?.isOwner === true;
    },
    getSettings(boardId) {
      const row = query('SELECT enabled, scope, version FROM board_sharing WHERE board_id = ?').get(
        boardId,
      );

      return row && readSettings(row);
    },
    listInvitations(boardId) {
      return query(invitations).all(boardId).map(readInvitation);
    },
    listMembers(boardId) {
      return query(members + ' ORDER BY name_key, actor_id')
        .all(boardId)
        .map(readMember);
    },
    getMember: (boardId, actorId) => findMember(boardId, 'actor_id', actorId),
    getInvitation(boardId, role) {
      const row = query(invitations + ' AND role = ?').get(boardId, role);

      return row && readInvitation(row);
    },
    findMemberByName: (boardId, nameKey) => findMember(boardId, 'name_key', nameKey),
    getBrowserSession(tokenHash) {
      const row = query(
        'SELECT actor_id, expires_at_millis FROM sharing_browser_sessions WHERE token_hash = ?',
      ).get(tokenHash);

      return row && readSession(row);
    },
    getActiveGuest: readActiveBoardGuest.bind(null, connection),
    actorSessionIsActive(actorId, now) {
      return (
        query(
          'SELECT 1 FROM sharing_browser_sessions WHERE actor_id = ? AND expires_at_millis > ?',
        ).get(actorId, now) !== undefined
      );
    },
    getReceipt(boardId, actorId, commandId) {
      const row = query(`
        SELECT signature, version FROM board_sharing_receipts
        WHERE board_id = ? AND actor_id = ? AND command_id = ?
      `).get(boardId, actorId, commandId);

      if (row) {
        return {
          signature: readText(row.signature, 'signature'),
          receipt: {
            boardId,
            commandId,
            outcome: { kind: 'applied', version: readVersion(row.version, 'version') },
          },
        };
      }
    },
  };
}
