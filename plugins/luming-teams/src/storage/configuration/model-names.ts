import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stderr } from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import { transaction } from '../database.ts';

const filename = 'model-names.sqlite';

export function modelNameKey(providerId: string, modelId: string) {
  return JSON.stringify([providerId, modelId]);
}

function initialize(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS model_names (
      provider_id TEXT NOT NULL,
      provider_revision INTEGER NOT NULL,
      model_id TEXT NOT NULL,
      model_name TEXT NOT NULL,
      PRIMARY KEY (provider_id, provider_revision, model_id)
    ) STRICT;
  `);
}

function reportCacheFailure(operation: 'read' | 'save', error: unknown) {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  const reason = typeof code === 'string' ? code : 'unknown error';
  stderr.write(
    'Teams could not ' + operation + ' the cached model display names (' + reason + ').\n',
  );
}

export function readModelNames(directory: string, providers: readonly ProviderConfiguration[]) {
  const names = new Map<string, string>();
  const path = join(directory, filename);
  if (!existsSync(path)) {
    return names;
  }

  try {
    const revisions = new Map<string, number>(providers.map(({ id, revision }) => [id, revision]));
    using database = new DatabaseSync(path, { readOnly: true, timeout: 5000 });
    for (const row of database.prepare('SELECT * FROM model_names').all()) {
      const { provider_id, provider_revision, model_id, model_name } = row;
      if (
        typeof provider_id !== 'string' ||
        typeof model_id !== 'string' ||
        typeof model_name !== 'string'
      ) {
        continue;
      }

      if (revisions.get(provider_id) === provider_revision && validText(model_name)) {
        names.set(modelNameKey(provider_id, model_id), model_name);
      }
    }
  } catch (error) {
    names.clear();
    reportCacheFailure('read', error);
  }

  return names;
}

function validText(value: string) {
  return value.trim().length > 0 && value.isWellFormed() && !value.includes('\0');
}

export function writeModelNames(
  directory: string,
  { id, revision }: ProviderConfiguration,
  options: readonly ProviderOption[],
) {
  const choices = options.find((option) => option.id === 'model')?.choices;
  const names = new Map<string, string>();
  for (const choice of choices ?? []) {
    if (validText(choice.value) && validText(choice.name) && !names.has(choice.value)) {
      names.set(choice.value, choice.name);
    }
  }
  if (!names.size) {
    return;
  }

  try {
    using database = new DatabaseSync(join(directory, filename), { timeout: 5000 });
    transaction(database, () => {
      initialize(database);
      const upsert = database.prepare(`
        INSERT INTO model_names (provider_id, provider_revision, model_id, model_name)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (provider_id, provider_revision, model_id)
        DO UPDATE SET model_name = excluded.model_name
      `);

      for (const [modelId, name] of names) {
        upsert.run(id, revision, modelId, name);
      }
      database
        .prepare('DELETE FROM model_names WHERE provider_id = ? AND provider_revision < ?')
        .run(id, revision);
    });
  } catch (error) {
    reportCacheFailure('save', error);
  }
}
