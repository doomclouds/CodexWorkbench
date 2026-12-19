import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { TaskRecord } from '../../contracts/task.ts';
import type { TaskStore } from '../../core/ports/tasks.ts';
import { transaction, withTeamsDatabase } from '../database.ts';
import { taskEvent, taskRecord, taskSummary } from './records.ts';
import { applyChange, insertTask } from './writes.ts';

function findTask(database: DatabaseSync, projectId: string, id: string) {
  const row = database
    .prepare('SELECT * FROM tasks WHERE project_id = ? AND id = ?')
    .get(projectId, id);

  return row && taskRecord(database, row);
}

function getTask(database: DatabaseSync, projectId: string, id: string): TaskRecord {
  const task = findTask(database, projectId, id);
  if (!task) {
    throw new Error('Unknown task: ' + id);
  }

  return task;
}

function createTask(
  database: DatabaseSync,
  projectId: string,
  initial: TaskRecord,
  beforeInsert: (parent: TaskRecord | undefined) => void,
) {
  if (initial.projectId !== projectId) {
    throw new Error('Task project does not match the store project.');
  }

  const existing = database
    .prepare('SELECT * FROM tasks WHERE project_id = ? AND request_id = ?')
    .get(projectId, initial.request.requestId);

  if (existing) {
    const task = taskRecord(database, existing);
    if (JSON.stringify(task.request) !== JSON.stringify(initial.request)) {
      throw new Error('Task request conflict. The request ID is already in use.');
    }

    return { task, created: false };
  }

  if (!database.prepare('SELECT 1 FROM members WHERE id = ?').get(initial.request.memberId)) {
    throw new Error('Unknown member: ' + initial.request.memberId);
  }

  const parentId = initial.request.previousTaskId;
  beforeInsert(parentId === null ? undefined : findTask(database, projectId, parentId));
  insertTask(database, initial);

  return { task: getTask(database, projectId, initial.id), created: true };
}

const summaryColumns =
  'id, member_id, title, status, phase, revision, progress_message, created_at, updated_at';

export function createTaskStore(directory: string, projectId: string): TaskStore {
  const root = resolve(directory);

  function read<T>(operation: (database: DatabaseSync) => T): T {
    return withTeamsDatabase(root, (database) =>
      transaction(database, () => operation(database), 'read'),
    );
  }

  function write<T>(operation: (database: DatabaseSync) => T): T {
    return withTeamsDatabase(root, (database) => transaction(database, () => operation(database)));
  }

  return {
    create(initial, beforeInsert) {
      return write((database) => createTask(database, projectId, initial, beforeInsert));
    },
    change(id, decide) {
      return write((database) => {
        const task = getTask(database, projectId, id);
        const change = decide(task);
        if (!change) {
          return task;
        }

        applyChange(database, task, change);

        return getTask(database, projectId, id);
      });
    },
    get(id) {
      return read((database) => getTask(database, projectId, id));
    },
    progress(id) {
      return read((database) => {
        const row = database
          .prepare(`SELECT ${summaryColumns} FROM tasks WHERE project_id = ? AND id = ?`)
          .get(projectId, id);

        if (!row) {
          throw new Error('Unknown task: ' + id);
        }

        return taskSummary(row);
      });
    },
    list(filter) {
      const { memberId = null, status = null, limit, offset } = filter;

      return read((database) =>
        database
          .prepare(`
        SELECT ${summaryColumns} FROM tasks
        WHERE project_id = :projectId AND (:memberId IS NULL OR member_id = :memberId)
          AND (:status IS NULL OR status = :status)
        ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset
      `)
          .all({ projectId, memberId, status, limit, offset })
          .map(taskSummary),
      );
    },
    events(id, afterSequence) {
      return read((database) => {
        if (
          !database
            .prepare('SELECT 1 FROM tasks WHERE project_id = ? AND id = ?')
            .get(projectId, id)
        ) {
          throw new Error('Unknown task: ' + id);
        }

        return database
          .prepare(`
          SELECT * FROM task_events WHERE task_id = ? AND sequence > ? ORDER BY sequence LIMIT 100
        `)
          .all(id, afterSequence)
          .map(taskEvent);
      });
    },
    active() {
      return read((database) =>
        database
          .prepare(`
        SELECT id FROM tasks WHERE project_id = ? AND status IN ('queued', 'running')
        ORDER BY created_at, id
      `)
          .all(projectId)
          .map((row) => {
            if (typeof row.id !== 'string') {
              throw new Error('Invalid task ID.');
            }

            return row.id;
          }),
      );
    },
  };
}
