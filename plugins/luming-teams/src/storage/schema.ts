import { DatabaseSync } from 'node:sqlite';
import {
  defaultControlTimeoutMs,
  defaultPromptTimeoutMs,
  defaultProviderId,
} from '../contracts/configuration.ts';

export const schemaVersion = 5;
export const previousSchemaVersion = 4;
export const builtInProviderId = defaultProviderId;

let expectedSchemas: Record<4 | 5, string> | undefined;

function schemaDefinition(database: DatabaseSync): string {
  const entries = database
    .prepare(`
      SELECT type, name, tbl_name, sql
      FROM sqlite_schema
      WHERE name NOT GLOB 'sqlite_*'
      ORDER BY type, name
    `)
    .all();

  return JSON.stringify(entries);
}

function requireSchema(database: DatabaseSync, version: 4 | 5): void {
  if (expectedSchemas === undefined) {
    using reference = new DatabaseSync(':memory:');
    createVersionFourTables(reference);
    const previous = schemaDefinition(reference);
    createMessageTable(reference);
    expectedSchemas = { 4: previous, 5: schemaDefinition(reference) };
  }
  if (schemaDefinition(database) !== expectedSchemas[version]) {
    throw new Error(
      'Unsupported Teams database schema: current version has a different structure.',
    );
  }
}

export function requireCurrentSchema(database: DatabaseSync): void {
  requireSchema(database, schemaVersion);
}

function createVersionFourTables(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE providers (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('deepseek-harness', 'acp')),
      name TEXT NOT NULL UNIQUE,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      settings_json TEXT NOT NULL CHECK (json_valid(settings_json)),
      revision INTEGER NOT NULL CHECK (revision >= 1),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE members (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      avatar TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      sort_order INTEGER NOT NULL,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE RESTRICT,
      model_id TEXT NOT NULL,
      reasoning_effort TEXT,
      permission_mode TEXT NOT NULL DEFAULT 'read-only' CHECK (permission_mode IN ('read-only','workspace-write')),
      instructions TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision >= 1),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE session_bindings (
      project_id TEXT NOT NULL,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
      provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE RESTRICT,
      session_id TEXT NOT NULL,
      permission_mode TEXT NOT NULL DEFAULT 'read-only' CHECK (permission_mode IN ('read-only','workspace-write')),
      PRIMARY KEY (project_id, member_id),
      UNIQUE (provider_id, session_id)
    ) STRICT;

    CREATE INDEX session_bindings_member
      ON session_bindings (member_id);

    CREATE TABLE tasks (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      member_id TEXT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
      request_id TEXT NOT NULL,
      provider_id TEXT REFERENCES providers(id) ON DELETE RESTRICT,
      session_id TEXT,
      previous_task_id TEXT,
      relation TEXT CHECK (relation IN ('retry', 'rework')),
      group_id TEXT REFERENCES tasks(id) ON DELETE RESTRICT,
      group_title TEXT,
      group_order INTEGER CHECK (
        (group_id IS NULL AND group_title IS NULL AND group_order IS NULL) OR
        (group_id IS NOT NULL AND group_title IS NOT NULL AND group_order IS NOT NULL AND group_order >= 0)
      ),
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      instructions TEXT NOT NULL,
      scope_json TEXT NOT NULL CHECK (json_valid(scope_json)),
      criteria_json TEXT NOT NULL CHECK (json_valid(criteria_json)),
      references_json TEXT NOT NULL CHECK (json_valid(references_json)),
      execution_snapshot_json TEXT CHECK (json_valid(execution_snapshot_json)),
      origin_thread_id TEXT,
      origin_turn_id TEXT,
      coordinator_model TEXT,
      status TEXT NOT NULL CHECK (status IN (
        'queued', 'running', 'submitted', 'accepted', 'rejected', 'failed', 'cancelled', 'interrupted'
      )),
      phase TEXT NOT NULL CHECK (phase IN (
        'waiting_member', 'preparing', 'connecting', 'creating_session', 'resuming_session',
        'configuring', 'prompting', 'working', 'tool_call', 'delivering', 'awaiting_review',
        'cancelling', 'finished'
      )),
      progress_message TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision >= 1),
      stop_reason TEXT,
      error_code TEXT,
      error_message TEXT,
      partial_output TEXT,
      created_at INTEGER NOT NULL,
      started_at INTEGER,
      dispatch_started_at INTEGER,
      submitted_at INTEGER,
      reviewed_at INTEGER,
      cancel_requested_at INTEGER,
      finished_at INTEGER,
      updated_at INTEGER NOT NULL,
      UNIQUE (project_id, request_id),
      UNIQUE (project_id, id),
      CHECK ((previous_task_id IS NULL) = (relation IS NULL)),
      CHECK (session_id IS NULL OR provider_id IS NOT NULL),
      FOREIGN KEY (project_id, previous_task_id) REFERENCES tasks(project_id, id) ON DELETE RESTRICT
    ) STRICT;
    CREATE INDEX tasks_member_history ON tasks (project_id, member_id, created_at DESC);
    CREATE INDEX tasks_member ON tasks (member_id);
    CREATE INDEX tasks_status ON tasks (project_id, status, updated_at);
    CREATE INDEX tasks_session ON tasks (provider_id, session_id);
    CREATE INDEX tasks_group_members ON tasks (project_id, COALESCE(group_id, id), group_order);
    CREATE INDEX tasks_group_history ON tasks (project_id, created_at DESC, id DESC)
      WHERE group_id IS NULL OR group_id = id;
    CREATE INDEX tasks_previous ON tasks (previous_task_id);

    CREATE TABLE task_deliveries (
      task_id TEXT PRIMARY KEY NOT NULL REFERENCES tasks(id) ON DELETE RESTRICT,
      content TEXT NOT NULL,
      summary TEXT,
      artifacts_json TEXT NOT NULL CHECK (json_valid(artifacts_json)),
      evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
      limitations_json TEXT NOT NULL CHECK (json_valid(limitations_json)),
      submitted_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE task_reviews (
      task_id TEXT PRIMARY KEY NOT NULL REFERENCES tasks(id) ON DELETE RESTRICT,
      expected_revision INTEGER NOT NULL CHECK (expected_revision >= 1),
      decision TEXT NOT NULL CHECK (decision IN ('accept', 'reject')),
      reviewer_kind TEXT NOT NULL CHECK (reviewer_kind = 'codex'),
      reviewer_model TEXT,
      summary TEXT NOT NULL,
      checks_json TEXT NOT NULL CHECK (json_valid(checks_json)),
      evidence_json TEXT NOT NULL CHECK (json_valid(evidence_json)),
      feedback TEXT,
      reviewed_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE task_events (
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE RESTRICT,
      sequence INTEGER NOT NULL CHECK (sequence >= 1),
      kind TEXT NOT NULL,
      status TEXT NOT NULL,
      phase TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (task_id, sequence)
    ) STRICT;
  `);
}

function createMessageTable(database: DatabaseSync): void {
  database.exec(`
    CREATE TABLE task_messages (
      task_id TEXT NOT NULL,
      sequence INTEGER NOT NULL CHECK (sequence >= 1),
      request_id TEXT NOT NULL,
      sender TEXT NOT NULL CHECK (sender IN ('leader', 'member')),
      recipient TEXT NOT NULL CHECK (recipient IN ('leader', 'member')),
      kind TEXT NOT NULL CHECK (kind IN (
        'report', 'question', 'answer', 'instruction', 'information', 'decision'
      )),
      text TEXT NOT NULL,
      reply_to INTEGER,
      stage TEXT,
      next TEXT,
      status TEXT NOT NULL CHECK (status IN (
        'queued', 'offered', 'acknowledged', 'replied', 'expired', 'cancelled', 'unknown'
      )),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (task_id, sequence),
      UNIQUE (task_id, sender, request_id),
      FOREIGN KEY (task_id, sequence) REFERENCES task_events(task_id, sequence) ON DELETE RESTRICT,
      FOREIGN KEY (task_id, reply_to) REFERENCES task_messages(task_id, sequence) ON DELETE RESTRICT,
      CHECK ((reply_to IS NOT NULL) = (kind IN ('answer', 'decision'))),
      CHECK ((kind = 'decision' AND sender = 'leader' AND recipient = 'leader') OR
        (kind <> 'decision' AND sender <> recipient))
    ) STRICT;
  `);
}

export function createSchema(database: DatabaseSync): void {
  createVersionFourTables(database);
  createMessageTable(database);
  const timestamp = Date.now();
  const settings = {
    entryPath: null,
    controlTimeoutMs: defaultControlTimeoutMs,
    promptTimeoutMs: defaultPromptTimeoutMs,
  };
  database
    .prepare(`
      INSERT INTO providers (id, kind, name, enabled, settings_json, revision, created_at, updated_at)
      VALUES (?, ?, ?, 1, ?, 1, ?, ?)
    `)
    .run(
      builtInProviderId,
      builtInProviderId,
      'DeepSeek Harness',
      JSON.stringify(settings),
      timestamp,
      timestamp,
    );
  database.exec(`PRAGMA user_version = ${schemaVersion}`);
}

export function migrateSchema(database: DatabaseSync): void {
  requireSchema(database, previousSchemaVersion);
  createMessageTable(database);
  database.exec(`PRAGMA user_version = ${schemaVersion}`);
}
