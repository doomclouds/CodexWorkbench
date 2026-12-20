import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stderr } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';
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

function initializeProviderState(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS provider_state (
      provider_id TEXT NOT NULL,
      provider_revision INTEGER NOT NULL,
      state_json TEXT NOT NULL CHECK (json_valid(state_json)),
      effort_times_json TEXT NOT NULL CHECK (json_valid(effort_times_json)),
      PRIMARY KEY (provider_id, provider_revision)
    ) STRICT;
  `);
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
        states.set(row.provider_id, providerStateSchema.parse(JSON.parse(row.state_json)));
      } catch (error) {
        reportCacheFailure('read', error);
      }
    }
  }
}

export function readProviderCache(directory: string, providers: readonly ProviderConfiguration[]) {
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
    for (const [providerId, state] of states) {
      for (const model of state.models) {
        names.set(modelNameKey(providerId, model.id), model.name);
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

function modelChoices(options: readonly ProviderOption[] | undefined) {
  const models = new Map<string, CachedModel>();
  for (const choice of options?.find((option) => option.id === 'model')?.choices ?? []) {
    if (validText(choice.value) && validText(choice.name) && !models.has(choice.value)) {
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

function effortTimes(value: unknown) {
  const times = new Map<string, number>();
  if (!Array.isArray(value)) {
    throw new Error('Invalid cached effort timestamps.');
  }

  for (const entry of value) {
    const valid =
      Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number';

    if (!valid || !Number.isSafeInteger(entry[1])) {
      throw new Error('Invalid cached effort timestamp.');
    }

    times.set(entry[0], entry[1]);
  }

  return times;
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
      const efforts = models.get(id)?.efforts;
      models.set(id, { ...choice, efforts });
    }
    state.refreshedAt = at;
    if (choices.size > 0 && choices.size === models.size) {
      state.completeAt = at;
    }
    return;
  }

  let added = false;
  for (const [id, choice] of choices) {
    if (!models.has(id)) {
      models.set(id, { ...choice, confirmed: false });
      added = true;
    }
  }
  const complete = choices.size > 0 && choices.size === models.size;

  if (complete && (added || newer(at, state.completeAt))) {
    state.completeAt = at;
  }
}

function mergeEfforts(
  probe: Probe,
  times: Map<string, number>,
  models: Map<string, CachedModel>,
  choices: ReadonlyMap<string, CachedModel>,
) {
  const modelId =
    probe.modelId ?? probe.options?.find((option) => option.id === 'model')?.currentValue;
  const efforts = probe.options?.find((option) => option.id === 'reasoning_effort')?.choices;
  if (!modelId || !efforts?.length || !newer(probe.at, times.get(modelId))) {
    return;
  }

  if (!models.has(modelId)) {
    const choice = choices.get(modelId);
    models.set(modelId, { ...(choice ?? { id: modelId, name: modelId }), confirmed: false });
  }
  const model = models.get(modelId);
  if (model !== undefined) {
    model.efforts = efforts.map(({ value, name }) => ({ value, name }));
    times.set(modelId, probe.at);
  }
}

export function writeProviderProbe(
  directory: string,
  { id, revision }: ProviderConfiguration,
  probe: Probe,
) {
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
      const times =
        typeof row?.effort_times_json === 'string'
          ? effortTimes(JSON.parse(row.effort_times_json))
          : new Map<string, number>();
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
        const choices = modelChoices(probe.options);
        if (probe.discovery && probe.modelId === undefined) {
          mergeDirectory(state, models, choices, probe.at);
        }
        mergeEfforts(probe, times, models, choices);
      }
      state.models = [...models.values()];
      database
        .prepare(`
        INSERT INTO provider_state (provider_id, provider_revision, state_json, effort_times_json)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (provider_id, provider_revision) DO UPDATE SET
          state_json = excluded.state_json, effort_times_json = excluded.effort_times_json
      `)
        .run(
          id,
          revision,
          JSON.stringify(providerStateSchema.parse(state)),
          JSON.stringify([...times]),
        );
      database
        .prepare('DELETE FROM provider_state WHERE provider_id = ? AND provider_revision < ?')
        .run(id, revision);
    });
  } catch (error) {
    reportCacheFailure('save', error);
  }
}
