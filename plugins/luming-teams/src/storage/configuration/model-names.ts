import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stderr } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';
import { isAccountModel, missingDshModel, parseDshModel } from '../../contracts/dsh.ts';
import {
  providerStateSchema,
  type CachedModel,
  type Probe,
  type ProviderState,
} from '../../contracts/provider-state.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import { transaction } from '../database.ts';

const filename = 'model-names.sqlite';

export function modelNameKey(providerId: string, modelId: string) {
  return JSON.stringify([providerId, modelId]);
}

function retiredAccountModel(provider: ProviderConfiguration, modelId: string) {
  return provider.kind === 'deepseek-harness' && isAccountModel(modelId);
}

function initializeProviderState(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS provider_state (
      provider_id TEXT NOT NULL,
      provider_revision INTEGER NOT NULL,
      state_json TEXT NOT NULL CHECK (json_valid(state_json)),
      effort_times_json TEXT NOT NULL CHECK (json_valid(effort_times_json)),
      first_seen_json TEXT CHECK (json_valid(first_seen_json)),
      PRIMARY KEY (provider_id, provider_revision)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS complete_directory_observation (
      provider_id TEXT NOT NULL,
      provider_revision INTEGER NOT NULL,
      observed_at INTEGER NOT NULL,
      PRIMARY KEY (provider_id, provider_revision, observed_at)
    ) STRICT;
  `);

  if (
    !database
      .prepare('PRAGMA table_info(provider_state)')
      .all()
      .some(({ name }) => name === 'first_seen_json')
  ) {
    database.exec(
      'ALTER TABLE provider_state ADD COLUMN first_seen_json TEXT CHECK (json_valid(first_seen_json))',
    );
  }
}

function reportCacheFailure(operation: 'read' | 'save', error: unknown) {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  const reason = typeof code === 'string' ? code : 'unknown error';
  stderr.write(
    'Teams could not ' + operation + ' the cached provider directory (' + reason + ').\n',
  );
}

function readProviderStates(
  database: DatabaseSync,
  revisions: ReadonlyMap<string, number>,
  states: Map<string, ProviderState>,
) {
  for (const row of database.prepare('SELECT * FROM provider_state').all()) {
    if (
      typeof row.provider_id === 'string' &&
      revisions.get(row.provider_id) === row.provider_revision &&
      typeof row.state_json === 'string'
    ) {
      try {
        const state = providerStateSchema.parse(JSON.parse(row.state_json));
        restoreEffortTimes(state, row.effort_times_json);
        states.set(row.provider_id, state);
      } catch (error) {
        reportCacheFailure('read', error);
      }
    }
  }
}

function reconcileDirectory(
  provider: ProviderConfiguration,
  state: ProviderState,
  referenced: ReadonlySet<string>,
  firstSeen?: Map<string, number>,
) {
  if (provider.kind !== 'deepseek-harness') {
    return;
  }

  const sources = new Set<string>();
  for (const model of state.models) {
    const source = model.confirmed && parseDshModel(model.id)?.source;
    if (source) {
      sources.add(source);
    }
  }

  let partial = false;
  state.models = state.models.filter(({ id, confirmed }) => {
    if (isAccountModel(id)) {
      firstSeen?.delete(id);
      return false;
    }
    if (confirmed) {
      return true;
    }

    if (!missingDshModel(id, sources)) {
      partial = true;
      return true;
    }
    firstSeen?.delete(id);
    return referenced.has(modelNameKey(provider.id, id));
  });

  if (!partial && sources.size && state.refreshedAt !== undefined) {
    state.completeAt = state.refreshedAt;
  }
}

export function readProviderCache(
  directory: string,
  providers: readonly ProviderConfiguration[],
  referenced: ReadonlySet<string>,
) {
  const names = new Map<string, string>();
  const states = new Map<string, ProviderState>();
  const path = join(directory, filename);
  if (!existsSync(path)) {
    return { names, states };
  }

  try {
    const revisions = new Map<string, number>(providers.map(({ id, revision }) => [id, revision]));
    using database = new DatabaseSync(path, { readOnly: true, timeout: 5000 });
    readProviderStates(database, revisions, states);
    for (const provider of providers) {
      const state = states.get(provider.id);
      if (state === undefined) {
        continue;
      }

      reconcileDirectory(provider, state, referenced);
      for (const model of state.models) {
        names.set(modelNameKey(provider.id, model.id), model.name);
      }
    }
  } catch (error) {
    names.clear();
    states.clear();
    reportCacheFailure('read', error);
  }

  return { names, states };
}

function validText(value: string) {
  return value.trim().length > 0 && value.isWellFormed() && !value.includes('\0');
}

function modelChoices(
  provider: ProviderConfiguration,
  options: readonly ProviderOption[] | undefined,
) {
  const models = new Map<string, CachedModel>();
  for (const choice of options?.find((option) => option.id === 'model')?.choices ?? []) {
    const available =
      validText(choice.value) &&
      validText(choice.name) &&
      !retiredAccountModel(provider, choice.value);

    if (available && !models.has(choice.value)) {
      models.set(choice.value, {
        id: choice.value,
        name: choice.name,
        ...(choice.group === undefined ? {} : { channel: choice.group }),
        confirmed: true,
      });
    }
  }

  return models;
}

function newer(at: number, previous: number | undefined) {
  return previous === undefined || at > previous;
}

function cachedTimes(value: unknown) {
  const times = new Map<string, number>();
  if (!Array.isArray(value)) {
    throw new Error('Invalid cached model timestamps.');
  }

  for (const entry of value) {
    const valid =
      Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number';

    if (!valid || !Number.isSafeInteger(entry[1])) {
      throw new Error('Invalid cached model timestamp.');
    }

    times.set(entry[0], entry[1]);
  }

  return times;
}

function restoreEffortTimes(state: ProviderState, value: unknown) {
  const times =
    typeof value === 'string' ? cachedTimes(JSON.parse(value)) : new Map<string, number>();

  for (const model of state.models) {
    const at = times.get(model.id);
    if (model.efforts && at !== undefined) {
      model.effortsAt = at;
    }
  }
}

function mergeDirectory(
  state: ProviderState,
  models: Map<string, CachedModel>,
  choices: ReadonlyMap<string, CachedModel>,
  at: number,
) {
  if (newer(at, state.refreshedAt)) {
    for (const model of models.values()) {
      model.confirmed = false;
    }
    for (const [id, choice] of choices) {
      const previous = models.get(id);
      models.set(id, { ...choice, efforts: previous?.efforts, effortsAt: previous?.effortsAt });
    }
    state.refreshedAt = at;
    return;
  }

  for (const [id, choice] of choices) {
    if (!models.has(id)) {
      models.set(id, { ...choice, confirmed: false });
    }
  }
}

function recordComplete(
  database: DatabaseSync,
  { id, revision }: ProviderConfiguration,
  at: number,
) {
  database
    .prepare('INSERT OR IGNORE INTO complete_directory_observation VALUES (?, ?, ?)')
    .run(id, revision, at);
}

function restoreFirstSeen(state: ProviderState, value: unknown) {
  if (typeof value === 'string') {
    return cachedTimes(JSON.parse(value));
  }

  return new Map(state.models.map(({ id }) => [id, 0]));
}

function reconcileObservation(
  database: DatabaseSync,
  provider: ProviderConfiguration,
  state: ProviderState,
  referenced: ReadonlySet<string>,
  firstSeen: Map<string, number>,
  legacy = false,
) {
  const previous = state.completeAt;
  reconcileDirectory(provider, state, referenced, firstSeen);
  if (state.completeAt !== undefined && (legacy || state.completeAt !== previous)) {
    recordComplete(database, provider, state.completeAt);
  }
}

function observeModels(
  database: DatabaseSync,
  { id, revision }: ProviderConfiguration,
  firstSeen: Map<string, number>,
  observed: ReadonlySet<string>,
  at: number,
) {
  let invalidUntil = at;
  for (const modelId of observed) {
    const previous = firstSeen.get(modelId);
    if (previous !== undefined && at >= previous) {
      continue;
    }

    invalidUntil = Math.max(invalidUntil, previous ?? Infinity);
    firstSeen.set(modelId, at);
  }
  if (invalidUntil > at) {
    const openEnded = invalidUntil === Infinity;
    database
      .prepare(`DELETE FROM complete_directory_observation
        WHERE provider_id = ? AND provider_revision = ? AND observed_at >= ?
        ${openEnded ? '' : 'AND observed_at < ?'}`)
      .run(id, revision, at, ...(openEnded ? [] : [invalidUntil]));
  }
}

function updateCompleteTime(
  database: DatabaseSync,
  provider: ProviderConfiguration,
  firstSeen: Map<string, number>,
  observed: ReadonlySet<string>,
  choices: ReadonlyMap<string, CachedModel> | undefined,
  at: number,
) {
  observeModels(database, provider, firstSeen, observed, at);
  if (
    choices?.size &&
    ![...firstSeen].some(([modelId, firstAt]) => firstAt <= at && !choices.has(modelId))
  ) {
    recordComplete(database, provider, at);
  }
  const complete = database
    .prepare(
      'SELECT max(observed_at) AS at FROM complete_directory_observation WHERE provider_id = ? AND provider_revision = ?',
    )
    .get(provider.id, provider.revision);

  return typeof complete?.at === 'number' ? complete.at : undefined;
}

function mergeEfforts(
  provider: ProviderConfiguration,
  probe: Probe,
  models: Map<string, CachedModel>,
  choices: ReadonlyMap<string, CachedModel>,
) {
  const modelId =
    probe.modelId ?? probe.options?.find((option) => option.id === 'model')?.currentValue;
  const efforts = probe.options?.find((option) => option.id === 'reasoning_effort')?.choices;
  if (!modelId || !efforts?.length || retiredAccountModel(provider, modelId)) {
    return;
  }
  if (!newer(probe.at, models.get(modelId)?.effortsAt)) {
    return modelId;
  }

  if (!models.has(modelId)) {
    const choice = choices.get(modelId);
    models.set(modelId, { ...(choice ?? { id: modelId, name: modelId }), confirmed: false });
  }
  const model = models.get(modelId);
  if (model !== undefined) {
    model.efforts = efforts.map(({ value, name }) => ({ value, name }));
    model.effortsAt = probe.at;
  }
  return modelId;
}

export function writeProviderProbe(
  directory: string,
  provider: ProviderConfiguration,
  probe: Probe,
  referenced: ReadonlySet<string>,
) {
  const { id, revision } = provider;
  try {
    using database = new DatabaseSync(join(directory, filename), { timeout: 5000 });
    transaction(database, () => {
      initializeProviderState(database);
      const row = database
        .prepare('SELECT * FROM provider_state WHERE provider_id = ? AND provider_revision = ?')
        .get(id, revision);
      const state: ProviderState =
        typeof row?.state_json === 'string'
          ? providerStateSchema.parse(JSON.parse(row.state_json))
          : { models: [] };
      restoreEffortTimes(state, row?.effort_times_json);
      const firstSeen = restoreFirstSeen(state, row?.first_seen_json);
      reconcileObservation(
        database,
        provider,
        state,
        referenced,
        firstSeen,
        typeof row?.first_seen_json !== 'string',
      );

      for (const modelId of firstSeen.keys()) {
        if (retiredAccountModel(provider, modelId)) {
          firstSeen.delete(modelId);
        }
      }

      const models = new Map(state.models.map((model) => [model.id, model]));

      if (newer(probe.at, state.checkedAt)) {
        state.status = probe.status;
        state.checkedAt = probe.at;
      }
      if (probe.discovery && newer(probe.at, state.attemptedAt)) {
        state.attemptedAt = probe.at;
      }
      if (probe.status === 'ready') {
        if (newer(probe.at, state.lastSuccessAt)) {
          state.lastSuccessAt = probe.at;
        }
        const choices = modelChoices(provider, probe.options);
        const discovery = probe.discovery && probe.modelId === undefined;
        if (discovery) {
          mergeDirectory(state, models, choices, probe.at);
        }
        const effortModel = mergeEfforts(provider, probe, models, choices);
        const observed = new Set(discovery ? choices.keys() : []);
        if (effortModel !== undefined) {
          observed.add(effortModel);
        }
        state.completeAt = updateCompleteTime(
          database,
          provider,
          firstSeen,
          observed,
          discovery ? choices : undefined,
          probe.at,
        );
      }
      const effortTimes = new Map<string, number>();
      state.models = Array.from(models.values());
      reconcileObservation(database, provider, state, referenced, firstSeen);
      state.models = state.models.map(({ effortsAt, ...model }) => {
        if (effortsAt !== undefined) {
          effortTimes.set(model.id, effortsAt);
        }
        return model;
      });
      database
        .prepare(`
        INSERT INTO provider_state (provider_id, provider_revision, state_json, effort_times_json, first_seen_json)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (provider_id, provider_revision) DO UPDATE SET
          state_json = excluded.state_json, effort_times_json = excluded.effort_times_json,
          first_seen_json = excluded.first_seen_json
      `)
        .run(
          id,
          revision,
          JSON.stringify(providerStateSchema.parse(state)),
          JSON.stringify([...effortTimes]),
          JSON.stringify([...firstSeen]),
        );
      database
        .prepare('DELETE FROM provider_state WHERE provider_id = ? AND provider_revision < ?')
        .run(id, revision);
      database
        .prepare(
          'DELETE FROM complete_directory_observation WHERE provider_id = ? AND provider_revision < ?',
        )
        .run(id, revision);
    });
  } catch (error) {
    reportCacheFailure('save', error);
  }
}
