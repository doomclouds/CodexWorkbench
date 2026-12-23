import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import {
  memberRecordSchema,
  parseMember,
  parseProvider,
  parseProviderDraft,
  permissionModeSchema,
  providerRecordSchema,
  type Member,
  type MemberInput,
  type MemberReferences,
  type ProviderConfiguration,
  type ProviderDraft,
  type ProviderInput,
  type ProviderReferences,
} from '../../contracts/configuration.ts';
import type {
  MemberId,
  ProjectId,
  ProviderId,
  ProviderSessionId,
  SessionBinding,
} from '../../contracts/identity.ts';
import type { ProviderState } from '../../contracts/provider-state.ts';
import { isAccountModel, requireDshModel } from '../../contracts/dsh.ts';
import type { ConfigurationStore } from '../../core/ports/configuration.ts';
import { transaction, withTeamsDatabase } from '../database.ts';
import { modelNameKey, readProviderCache, writeProviderProbe } from './model-names.ts';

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
  const permissionMode = permissionModeSchema.parse(row.permission_mode);

  return memberRecordSchema.parse({
    name: row.name,
    description: row.description,
    avatar: row.avatar,
    enabled: enabled(row.enabled),
    sortOrder: row.sort_order,
    providerId: row.provider_id,
    modelId: row.model_id,
    reasoningEffort: row.reasoning_effort,
    ...(permissionMode === 'read-only' ? {} : { permissionMode }),
    instructions: row.instructions,
    id: row.id,
    ...metadata(row),
  });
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

function providerRecord(row: Row): ProviderConfiguration {
  const settings: unknown = JSON.parse(text(row.settings_json));

  return providerRecordSchema.parse({
    name: row.name,
    enabled: enabled(row.enabled),
    settings,
    id: row.id,
    kind: row.kind,
    ...metadata(row),
  });
}

function getProvider(database: DatabaseSync, id: ProviderId): ProviderConfiguration {
  const row = database.prepare('SELECT * FROM providers WHERE id = ?').get(id);
  if (!row) {
    throw new Error('Unknown provider: ' + id);
  }

  return providerRecord(row);
}

function listProviders(database: DatabaseSync): ProviderConfiguration[] {
  return database
    .prepare('SELECT * FROM providers ORDER BY created_at, id')
    .all()
    .map(providerRecord);
}

function bindingRecord(row: Row): SessionBinding {
  return {
    key: {
      projectId: text(row.project_id) as ProjectId,
      memberId: text(row.member_id) as MemberId,
    },
    providerId: text(row.provider_id) as ProviderId,
    sessionId: text(row.session_id) as ProviderSessionId,
    permissionMode: permissionModeSchema.parse(row.permission_mode),
  };
}

function bindings(database: DatabaseSync, id: MemberId): SessionBinding[] {
  return database
    .prepare('SELECT * FROM session_bindings WHERE member_id = ? ORDER BY project_id')
    .all(id)
    .map(bindingRecord);
}

function requireRevision(current: number, expected: number): void {
  if (current !== expected) {
    throw new Error('Configuration revision conflict. Reload before saving.');
  }
}

const memberReferenceColumns = `
  (SELECT count(*) FROM session_bindings WHERE member_id = m.id) AS bindings,
  (SELECT count(*) FROM tasks WHERE member_id = m.id) AS tasks
`;

const providerReferenceColumns = `
  (SELECT count(*) FROM members WHERE provider_id = p.id) AS members,
  (SELECT count(*) FROM session_bindings WHERE provider_id = p.id) AS bindings,
  (SELECT count(*) FROM tasks t WHERE t.provider_id = p.id OR
    (t.provider_id IS NULL AND t.member_id IN (
      SELECT id FROM members WHERE provider_id = p.id
    ))) AS tasks
`;

const providerTaskColumns = `
  (SELECT max(submitted_at) FROM tasks t
    WHERE t.provider_id = p.id
      AND json_extract(t.execution_snapshot_json, '$.providerRevision') = p.revision
      AND t.dispatch_started_at IS NOT NULL AND t.stop_reason = 'end_turn'
      AND t.status IN ('submitted', 'accepted', 'rejected')) AS last_task_at,
  (SELECT max(finished_at) FROM tasks t
    WHERE t.provider_id = p.id
      AND json_extract(t.execution_snapshot_json, '$.providerRevision') = p.revision
      AND t.cancel_requested_at IS NULL AND t.status IN ('failed', 'interrupted')
      AND t.error_code IN ('provider_disconnected', 'provider_control_timeout')) AS last_failure_at,
  (SELECT max(finished_at) FROM tasks t
    WHERE t.provider_id = p.id AND t.error_code = 'provider_auth_required'
      AND t.cancel_requested_at IS NULL AND t.status IN ('failed', 'interrupted')
      AND json_extract(t.execution_snapshot_json, '$.providerRevision') = p.revision) AS last_auth_at
`;

function optionalTimestamp(value: SQLOutputValue | undefined) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function withTaskEvidence(state: ProviderState | undefined, row: Row): ProviderState | undefined {
  const lastTaskAt = optionalTimestamp(row.last_task_at);
  const lastFailureAt = optionalTimestamp(row.last_failure_at);
  const lastAuthAt = optionalTimestamp(row.last_auth_at);
  const noEvidence = [lastTaskAt, lastFailureAt, lastAuthAt].every((at) => at === undefined);
  if (state === undefined && noEvidence) {
    return undefined;
  }

  const result: ProviderState = {
    ...state,
    models: state?.models ?? [],
    ...(lastTaskAt === undefined
      ? {}
      : { lastTaskAt, lastSuccessAt: Math.max(state?.lastSuccessAt ?? 0, lastTaskAt) }),
  };

  for (const [at, status] of [
    [lastTaskAt, 'ready'],
    [lastFailureAt, 'failed'],
    [lastAuthAt, 'auth'],
  ] as const) {
    if (at !== undefined && (result.checkedAt === undefined || at > result.checkedAt)) {
      result.status = status;
      result.checkedAt = at;
    }
  }
  return result;
}

function memberReferenceCounts(row: Row): MemberReferences {
  return { bindings: integer(row.bindings), tasks: integer(row.tasks) };
}

function providerReferenceCounts(row: Row): ProviderReferences {
  return { members: integer(row.members), ...memberReferenceCounts(row) };
}

function memberReferences(database: DatabaseSync, id: MemberId) {
  const row = database
    .prepare(`SELECT ${memberReferenceColumns} FROM members m WHERE id = ?`)
    .get(id);

  if (!row) {
    throw new Error('Unknown member: ' + id);
  }

  return memberReferenceCounts(row);
}

function providerReferences(database: DatabaseSync, id: ProviderId) {
  const row = database
    .prepare(`SELECT ${providerReferenceColumns} FROM providers p WHERE id = ?`)
    .get(id);

  if (!row) {
    throw new Error('Unknown provider: ' + id);
  }

  return providerReferenceCounts(row);
}

function referencedModels(rows: readonly Row[]) {
  return new Set(rows.map((row) => modelNameKey(text(row.provider_id), text(row.model_id))));
}

function providerModels(database: DatabaseSync, provider: ProviderConfiguration) {
  return referencedModels(
    database
      .prepare('SELECT provider_id, model_id FROM members WHERE provider_id = ?')
      .all(provider.id),
  );
}

function catalog(database: DatabaseSync, projectId?: string, cacheDirectory?: string) {
  const members = database
    .prepare(`
      SELECT m.*, ${memberReferenceColumns},
        (SELECT json_extract(t.execution_snapshot_json, '$.actualModelName')
         FROM tasks t JOIN providers p ON p.id = t.provider_id
         WHERE t.project_id = ? AND t.member_id = m.id AND t.provider_id = m.provider_id
           AND t.dispatch_started_at IS NOT NULL
           AND json_extract(t.execution_snapshot_json, '$.providerRevision') = p.revision
           AND json_extract(t.execution_snapshot_json, '$.modelId') = m.model_id
           AND json_extract(t.execution_snapshot_json, '$.actualModelId') = m.model_id
           AND json_type(t.execution_snapshot_json, '$.actualModelName') = 'text'
           AND trim(json_extract(t.execution_snapshot_json, '$.actualModelName')) <> ''
         ORDER BY t.dispatch_started_at DESC, t.id DESC LIMIT 1) AS model_name
      FROM members m ORDER BY sort_order, name, id
    `)
    .all(projectId ?? null);
  const providers = database
    .prepare(`SELECT p.*, ${providerReferenceColumns}
      ${cacheDirectory === undefined ? '' : ', ' + providerTaskColumns}
      FROM providers p ORDER BY created_at, id`)
    .all();
  const cache =
    cacheDirectory === undefined
      ? undefined
      : readProviderCache(cacheDirectory, providers.map(providerRecord), referencedModels(members));

  return {
    members: members.map((row) => {
      const member = memberRecord(row);
      const taskModelName =
        typeof row.model_name === 'string' && row.model_name.trim() ? row.model_name : undefined;
      const modelName =
        cache?.names.get(modelNameKey(member.providerId, member.modelId)) ?? taskModelName;

      return {
        ...member,
        ...(modelName === undefined ? {} : { modelName }),
        references: memberReferenceCounts(row),
      };
    }),
    providers: providers.map((row) => {
      const provider = providerRecord(row);
      const service =
        cache === undefined ? undefined : withTaskEvidence(cache.states.get(provider.id), row);

      return {
        ...provider,
        references: providerReferenceCounts(row),
        ...(service === undefined ? {} : { service }),
      };
    }),
  };
}

function requireUnusedMember(database: DatabaseSync, id: MemberId): void {
  const references = memberReferences(database, id);
  if (references.bindings) {
    throw new Error('The member has existing session bindings.');
  }
  if (references.tasks) {
    throw new Error('The member has existing tasks.');
  }
}

function memberParameters(input: MemberInput) {
  const value = parseMember(input);

  return {
    ...value,
    permissionMode: value.permissionMode ?? 'read-only',
    enabled: value.enabled ? 1 : 0,
  };
}

function requireMemberSettings(
  database: DatabaseSync,
  input: MemberInput,
  previous?: Member,
): void {
  const channelChanged =
    !previous || previous.providerId !== input.providerId || previous.modelId !== input.modelId;
  const checkModel =
    (channelChanged || (!previous.enabled && input.enabled)) && isAccountModel(input.modelId);
  const checkWrite =
    input.permissionMode === 'workspace-write' &&
    (previous?.providerId !== input.providerId || previous.permissionMode !== input.permissionMode);

  if (!checkWrite && !checkModel) {
    return;
  }

  const provider = getProvider(database, input.providerId);
  if (checkModel && provider.kind === 'deepseek-harness') {
    requireDshModel(input.modelId);
  }

  const writable =
    provider.kind === 'deepseek-harness' && provider.settings.permissionMode === 'workspace-write';

  if (checkWrite && !writable) {
    throw new Error('The provider does not allow workspace write access.');
  }
}

function insertMember(database: DatabaseSync, id: MemberId, input: MemberInput): Member {
  requireMemberSettings(database, input);
  const timestamp = Date.now();
  database
    .prepare(`
    INSERT INTO members (
      id, name, description, avatar, enabled, sort_order, provider_id, model_id,
      reasoning_effort, permission_mode, instructions, revision, created_at, updated_at
    ) VALUES (
      :id, :name, :description, :avatar, :enabled, :sortOrder, :providerId, :modelId,
      :reasoningEffort, :permissionMode, :instructions, 1, :timestamp, :timestamp
    )
  `)
    .run({ ...memberParameters(input), id, timestamp });

  return getMember(database, id);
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
    requireUnusedMember(database, id);
  }
  requireMemberSettings(database, input, current);

  const updated = database
    .prepare(`
    UPDATE members SET
      name = :name, description = :description, avatar = :avatar, enabled = :enabled,
      sort_order = :sortOrder, provider_id = :providerId, model_id = :modelId,
      reasoning_effort = :reasoningEffort, permission_mode = :permissionMode, instructions = :instructions,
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
  requireUnusedMember(database, id);
  database.prepare('DELETE FROM members WHERE id = ? AND revision = ?').run(id, revision);
}

function moveMember(
  database: DatabaseSync,
  id: MemberId,
  revision: number,
  direction: 'up' | 'down',
): void {
  const members = listMembers(database);
  const index = members.findIndex((member) => member.id === id);
  const current = members[index];
  if (!current) {
    throw new Error('Unknown member: ' + id);
  }

  requireRevision(current.revision, revision);

  const nextIndex = index + (direction === 'up' ? -1 : 1);
  const neighbor = members[nextIndex];
  if (!neighbor) {
    return;
  }

  members[index] = neighbor;
  members[nextIndex] = current;
  const moved = new Set([current.id, neighbor.id]);
  const update = database.prepare(`
    UPDATE members SET sort_order = ?, revision = revision + 1, updated_at = ?
    WHERE id = ?
  `);
  const timestamp = Date.now();
  for (const [order, member] of members.entries()) {
    if (member.sortOrder !== order || moved.has(member.id)) {
      update.run(order, timestamp, member.id);
    }
  }
}

function insertProvider(
  database: DatabaseSync,
  id: ProviderId,
  draft: ProviderDraft,
): ProviderConfiguration {
  const input = parseProviderDraft(draft);
  const timestamp = Date.now();
  database
    .prepare(`
      INSERT INTO providers (
        id, kind, name, enabled, settings_json, revision, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `)
    .run(
      id,
      input.kind,
      input.name,
      input.enabled ? 1 : 0,
      JSON.stringify(input.settings),
      timestamp,
      timestamp,
    );

  return getProvider(database, id);
}

function requireProviderWithoutHistory(references: ProviderReferences): void {
  if (references.bindings) {
    throw new Error('The provider has existing session bindings.');
  }
  if (references.tasks) {
    throw new Error('The provider has existing tasks.');
  }
}

function updateProvider(
  database: DatabaseSync,
  id: ProviderId,
  revision: number,
  edit: (current: ProviderConfiguration) => ProviderInput,
): ProviderConfiguration {
  const current = getProvider(database, id);
  requireRevision(current.revision, revision);
  const kind = current.kind;
  const entryPath = current.settings.entryPath;
  const args = current.settings.args ?? [];
  const originalArgs = [...args];
  const value = parseProviderDraft({ ...parseProvider(edit(current)), kind });
  const newArgs = value.settings.args ?? [];
  const sameEndpoint =
    entryPath === value.settings.entryPath &&
    originalArgs.length === newArgs.length &&
    originalArgs.every((arg, index) => arg === newArgs[index]);

  if (!sameEndpoint && kind === 'acp') {
    requireProviderWithoutHistory(providerReferences(database, id));
  }

  const updated = database
    .prepare(`
    UPDATE providers SET
      name = ?, enabled = ?, settings_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND revision = ?
    RETURNING *
  `)
    .get(
      value.name,
      value.enabled ? 1 : 0,
      JSON.stringify(value.settings),
      Date.now(),
      id,
      revision,
    );

  if (!updated) {
    throw new Error('The provider update returned no record.');
  }

  return providerRecord(updated);
}

function deleteProvider(database: DatabaseSync, id: ProviderId, revision: number): void {
  requireRevision(getProvider(database, id).revision, revision);
  const references = providerReferences(database, id);
  if (references.members) {
    throw new Error('The provider has existing members.');
  }

  requireProviderWithoutHistory(references);

  database.prepare('DELETE FROM providers WHERE id = ? AND revision = ?').run(id, revision);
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
    catalog(scope) {
      return readSnapshot((database) =>
        catalog(database, scope?.projectId, scope === undefined ? undefined : root),
      );
    },
    recordProbe(provider, probe) {
      const referenced = readSnapshot((database) => {
        const current = database
          .prepare('SELECT revision FROM providers WHERE id = ?')
          .get(provider.id);

        return current?.revision === provider.revision
          ? providerModels(database, provider)
          : undefined;
      });

      if (referenced) {
        writeProviderProbe(root, provider, probe, referenced);
      }
    },
    providerState(provider) {
      return readSnapshot((database) => {
        const row = database
          .prepare(`SELECT ${providerTaskColumns} FROM providers p WHERE id = ? AND revision = ?`)
          .get(provider.id, provider.revision);

        if (row === undefined) {
          return undefined;
        }

        const cache = readProviderCache(root, [provider], providerModels(database, provider));
        return withTaskEvidence(cache.states.get(provider.id), row);
      });
    },
    readCatalog(select) {
      return readSnapshot((database) =>
        select({
          getProvider: (id) => getProvider(database, id),
          listProviders: () => listProviders(database),
          listMembers: () => listMembers(database),
        }),
      );
    },
    getProvider(id) {
      return read((database) => getProvider(database, id));
    },
    listProviders() {
      return read(listProviders);
    },
    createProvider(input) {
      return write((database) => insertProvider(database, randomUUID() as ProviderId, input));
    },
    updateProvider(id, revision, edit) {
      return write((database) => updateProvider(database, id, revision, edit));
    },
    deleteProvider(id, revision) {
      write((database) => deleteProvider(database, id, revision));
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
    updateMember(id, revision, edit) {
      return write((database) => updateMember(database, id, revision, edit));
    },
    deleteMember(id, revision) {
      write((database) => deleteMember(database, id, revision));
    },
    moveMember(id, revision, direction) {
      write((database) => moveMember(database, id, revision, direction));
    },
    bindings(id) {
      return read((database) => bindings(database, id));
    },
    memberReferences(id) {
      return read((database) => memberReferences(database, id));
    },
    providerReferences(id) {
      return read((database) => providerReferences(database, id));
    },
    snapshot(id) {
      return readSnapshot((database) => {
        const member = getMember(database, id);
        const provider = getProvider(database, member.providerId);

        return { member, provider };
      });
    },
  };
}
