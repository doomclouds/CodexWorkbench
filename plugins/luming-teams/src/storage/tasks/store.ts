import { resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { TaskRecord } from '../../contracts/task.ts';
import type { TaskStore } from '../../core/ports/tasks.ts';
import { transaction, withTeamsDatabase } from '../database.ts';
import { taskEvent, taskRecord, taskRecordQuery, taskSummary } from './records.ts';
import { applyChange, insertTask } from './writes.ts';

function findTaskRow(database: DatabaseSync, projectId: string, id: string) {
  return database
    .prepare(`${taskRecordQuery} WHERE t.project_id = ? AND t.id = ?`)
    .get(projectId, id);
}

function getTaskRow(database: DatabaseSync, projectId: string, id: string) {
  const row = findTaskRow(database, projectId, id);
  if (!row) {
    throw new Error('Unknown task: ' + id);
  }

  return row;
}

function memberIdentity(database: DatabaseSync, id: string, requireEnabled: boolean) {
  const member = database
    .prepare(`
      SELECT m.name, m.avatar FROM members m JOIN providers p ON m.provider_id = p.id
      WHERE m.id = ? AND (? = 0 OR (m.enabled = 1 AND p.enabled = 1))
    `)
    .get(id, requireEnabled ? 1 : 0);

  if (!member) {
    if (requireEnabled) {
      throw new Error('Selected member unavailable.');
    }

    throw new Error('Unknown member: ' + id);
  }
  if (typeof member.name !== 'string' || typeof member.avatar !== 'string') {
    throw new Error('Invalid member identity.');
  }

  return { memberName: member.name, memberAvatar: member.avatar };
}

function createTask(
  database: DatabaseSync,
  projectId: string,
  initial: TaskRecord,
  beforeInsert: (parent: TaskRecord | undefined) => void,
  requireEnabled: boolean,
) {
  if (initial.projectId !== projectId) {
    throw new Error('Task project does not match the store project.');
  }

  const existing = database
    .prepare(`${taskRecordQuery} WHERE t.project_id = ? AND t.request_id = ?`)
    .get(projectId, initial.request.requestId);

  if (existing) {
    const task = taskRecord(existing);
    if (JSON.stringify(task.request) !== JSON.stringify(initial.request)) {
      throw new Error('Task request conflict. The request ID is already in use.');
    }

    return {
      task,
      created: false,
      ...(task.snapshot
        ? { memberName: task.snapshot.memberName, memberAvatar: task.snapshot.memberAvatar }
        : memberIdentity(database, task.request.memberId, false)),
    };
  }

  const identity = memberIdentity(database, initial.request.memberId, requireEnabled);
  const parentId = initial.request.previousTaskId;
  const parent = parentId === null ? undefined : findTaskRow(database, projectId, parentId);
  beforeInsert(parent && taskRecord(parent));
  insertTask(database, initial);

  return {
    task: taskRecord(getTaskRow(database, projectId, initial.id)),
    created: true,
    ...identity,
  };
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
    create(initial, beforeInsert, requireEnabled = false) {
      return write((database) =>
        createTask(database, projectId, initial, beforeInsert, requireEnabled),
      );
    },
    createGroup(initial, beforeInsert, requireEnabled) {
      return write((database) =>
        initial.map((task) =>
          createTask(
            database,
            projectId,
            task,
            (parent) => beforeInsert(task, parent),
            requireEnabled,
          ),
        ),
      );
    },
    change(id, decide) {
      return write((database) => {
        const row = getTaskRow(database, projectId, id);
        const task = taskRecord(row);
        const target = { id: task.id, projectId: task.projectId, revision: task.revision };
        const change = decide(task);
        if (!change) {
          return taskRecord(row);
        }

        const updated = applyChange(database, target, change);
        if (change.delivery || change.review) {
          return taskRecord(getTaskRow(database, projectId, id));
        }

        return taskRecord({ ...row, ...updated });
      });
    },
    get(id) {
      return read((database) => taskRecord(getTaskRow(database, projectId, id)));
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
      const { memberId = null, status = null, limit, offset, after } = filter;

      return read((database) =>
        database
          .prepare(`
        SELECT ${summaryColumns} FROM tasks
        WHERE project_id = :projectId AND (:memberId IS NULL OR member_id = :memberId)
          AND (:status IS NULL OR status = :status)
          AND (:time IS NULL OR (created_at, id) < (:time, :id))
        ORDER BY created_at DESC, id DESC LIMIT :limit OFFSET :offset
      `)
          .all({
            projectId,
            memberId,
            status,
            limit,
            offset,
            time: after?.createdAt ?? null,
            id: after?.id ?? null,
          })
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
    recentEvents(id, limit) {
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
            SELECT * FROM task_events WHERE task_id = ? AND kind <> 'heartbeat'
            ORDER BY sequence DESC LIMIT ?
          `)
          .all(id, limit)
          .map(taskEvent)
          .reverse();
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
