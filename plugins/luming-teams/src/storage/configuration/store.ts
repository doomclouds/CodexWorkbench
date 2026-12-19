import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import {
  parseMember,
  parseProvider,
  type Member,
  type MemberInput,
  type ProviderConfiguration,
  type ProviderInput,
} from '../../contracts/configuration.ts';
import type {
  MemberId,
  ProjectId,
  ProviderId,
  ProviderSessionId,
  SessionBinding,
} from '../../contracts/identity.ts';
import type { ConfigurationStore } from '../../core/ports/configuration.ts';
import { transaction, withTeamsDatabase } from '../database.ts';
import { builtInProviderId } from '../migrations.ts';

type Row = Record<string, SQLOutputValue>;

function integer(value: SQLOutputValue | undefined): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Invalid integer in stored configuration.');
  }

  return value;
}

function text(value: SQLOutputValue | undefined): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid text in stored configuration.');
  }

  return value;
}

function enabled(value: SQLOutputValue | undefined): boolean {
  if (value !== 0 && value !== 1) {
    throw new Error('Invalid enabled flag in stored configuration.');
  }

  return value === 1;
}

function metadata(row: Row) {
  return {
    revision: integer(row.revision),
    createdAt: integer(row.created_at),
    updatedAt: integer(row.updated_at),
  };
}

function memberRecord(row: Row): Member {
  const input = parseMember({
    name: row.name,
    description: row.description,
    avatar: row.avatar,
    enabled: enabled(row.enabled),
    sortOrder: row.sort_order,
    providerId: row.provider_id,
    modelId: row.model_id,
    reasoningEffort: row.reasoning_effort,
    instructions: row.instructions,
  });

  return { ...input, id: text(row.id) as MemberId, ...metadata(row) };
}

function getMember(database: DatabaseSync, id: MemberId): Member {
  const row = database.prepare('SELECT * FROM members WHERE id = ?').get(id);
  if (!row) {
    throw new Error('Unknown member: ' + id);
  }

  return memberRecord(row);
}

function listMembers(database: DatabaseSync): Member[] {
  return database
    .prepare('SELECT * FROM members ORDER BY sort_order, name, id')
    .all()
    .map(memberRecord);
}

function getProvider(database: DatabaseSync): ProviderConfiguration {
  const row = database.prepare('SELECT * FROM providers WHERE id = ?').get(builtInProviderId);
  if (row?.kind !== builtInProviderId) {
    throw new Error('Missing or invalid DeepSeek Harness provider.');
  }

  const settings: unknown = JSON.parse(text(row.settings_json));
  const input = parseProvider({ name: row.name, enabled: enabled(row.enabled), settings });

  return {
    ...input,
    id: builtInProviderId as ProviderId,
    kind: builtInProviderId,
    ...metadata(row),
  };
}

function bindingRecord(row: Row): SessionBinding {
  return {
    key: {
      projectId: text(row.project_id) as ProjectId,
      memberId: text(row.member_id) as MemberId,
    },
    providerId: text(row.provider_id) as ProviderId,
    sessionId: text(row.session_id) as ProviderSessionId,
  };
}

function bindings(database: DatabaseSync, id?: MemberId): SessionBinding[] {
  const rows =
    id === undefined
      ? database.prepare('SELECT * FROM session_bindings ORDER BY member_id, project_id').all()
      : database
          .prepare('SELECT * FROM session_bindings WHERE member_id = ? ORDER BY project_id')
          .all(id);

  return rows.map(bindingRecord);
}

function requireRevision(current: number, expected: number): void {
  if (current !== expected) {
    throw new Error('Configuration revision conflict. Reload before saving.');
  }
}

function requireUnbound(database: DatabaseSync, id: MemberId): void {
  if (database.prepare('SELECT 1 FROM session_bindings WHERE member_id = ? LIMIT 1').get(id)) {
    throw new Error('The member has existing session bindings.');
  }
}

function memberParameters(input: MemberInput) {
  const value = parseMember(input);

  return { ...value, enabled: value.enabled ? 1 : 0 };
}

function insertMember(database: DatabaseSync, id: MemberId, input: MemberInput): Member {
  const timestamp = Date.now();
  database
    .prepare(`
    INSERT INTO members (
      id, name, description, avatar, enabled, sort_order, provider_id, model_id,
      reasoning_effort, instructions, revision, created_at, updated_at
    ) VALUES (
      :id, :name, :description, :avatar, :enabled, :sortOrder, :providerId, :modelId,
      :reasoningEffort, :instructions, 1, :timestamp, :timestamp
    )
  `)
    .run({ ...memberParameters(input), id, timestamp });

  return getMember(database, id);
}

function adoptMember(database: DatabaseSync, id: MemberId, input: MemberInput): Member {
  const existing = bindings(database, id);
  if (!existing.length) {
    throw new Error('There are no existing session bindings for this member ID.');
  }
  if (existing.some((binding) => binding.providerId !== input.providerId)) {
    throw new Error('The provided provider differs from an existing session binding.');
  }

  return insertMember(database, id, input);
}

function updateMember(
  database: DatabaseSync,
  id: MemberId,
  revision: number,
  edit: (current: Member) => MemberInput,
): Member {
  const current = getMember(database, id);
  requireRevision(current.revision, revision);
  const providerId = current.providerId;
  const input = edit(current);
  if (providerId !== input.providerId) {
    requireUnbound(database, id);
  }

  const updated = database
    .prepare(`
    UPDATE members SET
      name = :name, description = :description, avatar = :avatar, enabled = :enabled,
      sort_order = :sortOrder, provider_id = :providerId, model_id = :modelId,
      reasoning_effort = :reasoningEffort, instructions = :instructions,
      revision = revision + 1, updated_at = :timestamp
    WHERE id = :id AND revision = :revision
    RETURNING *
  `)
    .get({ ...memberParameters(input), id, revision, timestamp: Date.now() });

  if (!updated) {
    throw new Error('The member update returned no record.');
  }

  return memberRecord(updated);
}

function deleteMember(database: DatabaseSync, id: MemberId, revision: number): void {
  requireRevision(getMember(database, id).revision, revision);
  requireUnbound(database, id);
  database.prepare('DELETE FROM members WHERE id = ? AND revision = ?').run(id, revision);
}

function updateProvider(
  database: DatabaseSync,
  input: ProviderInput,
  revision: number,
): ProviderConfiguration {
  requireRevision(getProvider(database).revision, revision);
  const value = parseProvider(input);
  database
    .prepare(`
    UPDATE providers SET
      name = ?, enabled = ?, settings_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND revision = ?
  `)
    .run(
      value.name,
      value.enabled ? 1 : 0,
      JSON.stringify(value.settings),
      Date.now(),
      builtInProviderId,
      revision,
    );

  return getProvider(database);
}

export function createConfigurationStore(directory: string): ConfigurationStore {
  const root = resolve(directory);

  function read<T>(operation: (database: DatabaseSync) => T): T {
    return withTeamsDatabase(root, operation);
  }

  function readSnapshot<T>(operation: (database: DatabaseSync) => T): T {
    return read((database) => transaction(database, () => operation(database), 'read'));
  }

  function write<T>(operation: (database: DatabaseSync) => T): T {
    return read((database) => transaction(database, () => operation(database)));
  }

  return {
    readCatalog(select) {
      return readSnapshot((database) =>
        select({
          getProvider: () => getProvider(database),
          listMembers: () => listMembers(database),
          bindings: (id) => bindings(database, id),
        }),
      );
    },
    getProvider() {
      return read(getProvider);
    },
    updateProvider(input, revision) {
      return write((database) => updateProvider(database, input, revision));
    },
    listMembers() {
      return read(listMembers);
    },
    getMember(id) {
      return read((database) => getMember(database, id));
    },
    createMember(input) {
      return write((database) => insertMember(database, randomUUID() as MemberId, input));
    },
    adoptMember(id, input) {
      return write((database) => adoptMember(database, id, input));
    },
    updateMember(id, revision, edit) {
      return write((database) => updateMember(database, id, revision, edit));
    },
    deleteMember(id, revision) {
      write((database) => deleteMember(database, id, revision));
    },
    bindings(id) {
      return read((database) => bindings(database, id));
    },
    snapshot(id) {
      return readSnapshot((database) => {
        const member = getMember(database, id);
        const provider = getProvider(database);
        if (member.providerId !== provider.id) {
          throw new Error('Unknown member provider: ' + member.providerId);
        }

        return { member, provider };
      });
    },
  };
}
