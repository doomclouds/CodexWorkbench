import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import { taskGroupSchema, type GroupItem, type TaskGroup } from '../../contracts/task-groups.ts';
import type { TaskRecord } from '../../contracts/task.ts';
import { requireDshModel } from '../../contracts/dsh.ts';
import type {
  CreatedTask,
  TaskActivity,
  TaskGroupFilter,
  TaskStore,
} from '../../core/ports/tasks.ts';
import { transaction, withTeamsDatabase } from '../database.ts';
import {
  invalidateMessages,
  readMessages,
  receiveMessages,
  recentMessageActivities,
  sendMessage,
} from './messages.ts';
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

function requireTaskExists(database: DatabaseSync, projectId: string, id: string): void {
  if (!database.prepare('SELECT 1 FROM tasks WHERE project_id = ? AND id = ?').get(projectId, id)) {
    throw new Error('Unknown task: ' + id);
  }
}

function checkWritePermission(database: DatabaseSync, memberId: string) {
  const allowed = database
    .prepare(`
    SELECT 1 FROM members m JOIN providers p ON m.provider_id=p.id
    WHERE m.id=? AND m.enabled=1 AND p.enabled=1
      AND p.kind='deepseek-harness' AND m.permission_mode='workspace-write'
      AND json_extract(p.settings_json,'$.permissionMode')='workspace-write'
  `)
    .get(memberId);

  if (!allowed) {
    throw new Error('Workspace write access denied.');
  }
}

function memberIdentity(database: DatabaseSync, id: string, requireEnabled: boolean) {
  const member = database
    .prepare(`
      SELECT m.name, m.avatar, m.model_id, p.kind FROM members m JOIN providers p ON m.provider_id = p.id
      WHERE m.id = ? AND (? = 0 OR (m.enabled = 1 AND p.enabled = 1))
    `)
    .get(id, requireEnabled ? 1 : 0);

  if (!member) {
    if (requireEnabled) {
      throw new Error('Selected member unavailable.');
    }

    throw new Error('Unknown member: ' + id);
  }
  if (
    typeof member.name !== 'string' ||
    typeof member.avatar !== 'string' ||
    typeof member.model_id !== 'string'
  ) {
    throw new Error('Invalid member identity.');
  }

  if (requireEnabled && member.kind === 'deepseek-harness') {
    requireDshModel(member.model_id);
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
  if (initial.request.scope.access === 'workspace-write') {
    checkWritePermission(database, initial.request.memberId);
  }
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

function saveGroup(
  database: DatabaseSync,
  projectId: string,
  title: string,
  records: readonly CreatedTask[],
): void {
  const first = records.find(({ created }) => created);
  if (first === undefined) {
    return;
  }

  const setGroup = database.prepare(`
    UPDATE tasks SET group_id = ?, group_title = ?, group_order = ?
    WHERE project_id = ? AND id = ? AND group_id IS NULL
  `);

  for (const [order, { task, created }] of records.entries()) {
    if (created) {
      setGroup.run(first.task.id, title, order, projectId, task.id);
    }
  }
}

type Row = Record<string, SQLOutputValue>;

function groupItem(row: Row): GroupItem {
  return taskGroupSchema.shape.tasks.element.parse({
    id: row.id,
    title: row.title,
    memberId: row.member_id,
    memberName: row.member_name,
    avatar: row.member_avatar,
    status: row.status,
    revision: row.revision,
    createdAt: row.created_at,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    finishedAt: row.finished_at,
  });
}

const groupHeaderSchema = taskGroupSchema.omit({ tasks: true });

function readGroups(
  database: DatabaseSync,
  projectId: string,
  filter: TaskGroupFilter,
): TaskGroup[] {
  const rows = database
    .prepare(`
      WITH page AS (
        SELECT root.id, COALESCE(root.group_title, root.title) AS title, root.created_at
        FROM tasks root
        WHERE root.project_id = :projectId
          AND (root.group_id IS NULL OR root.group_id = root.id)
          ${filter.groupId === undefined ? '' : 'AND root.id = :groupId'}
          AND (:time IS NULL OR (root.created_at, root.id) < (:time, :afterId))
          AND (:status IS NULL OR root.id IN (
            SELECT COALESCE(child.group_id, child.id) FROM tasks child
            WHERE child.project_id = :projectId AND child.status = :status
          ))
          AND (:query IS NULL OR instr(lower(COALESCE(root.group_title, root.title)), lower(:query)) > 0 OR root.id IN (
            SELECT COALESCE(child.group_id, child.id) FROM tasks child JOIN members m ON m.id = child.member_id
            WHERE child.project_id = :projectId
              AND (
                instr(lower(child.title), lower(:query)) > 0 OR
                instr(lower(COALESCE(json_extract(child.execution_snapshot_json, '$.memberName'), m.name)), lower(:query)) > 0
              )
          ))
        ORDER BY root.created_at DESC, root.id DESC LIMIT :limit
      )
      SELECT page.id AS batch_id, page.title AS batch_title, page.created_at AS batch_created_at,
        t.id, t.member_id, t.title, t.status, t.revision,
        t.created_at, t.started_at, t.submitted_at, t.finished_at,
        COALESCE(json_extract(t.execution_snapshot_json, '$.memberName'), m.name) AS member_name,
        COALESCE(json_extract(t.execution_snapshot_json, '$.memberAvatar'), m.avatar) AS member_avatar
      FROM page
      JOIN tasks t ON t.project_id = :projectId AND COALESCE(t.group_id, t.id) = page.id
      JOIN members m ON m.id = t.member_id
      ORDER BY page.created_at DESC, page.id DESC, t.group_order, t.created_at, t.id
    `)
    .all({
      projectId,
      ...(filter.groupId === undefined ? {} : { groupId: filter.groupId }),
      status: filter.status ?? null,
      query: filter.query?.trim() || null,
      time: filter.after?.createdAt ?? null,
      afterId: filter.after?.id ?? null,
      limit: filter.limit,
    });
  const groups = new Map<string, TaskGroup>();
  for (const row of rows) {
    const { batch_id: id } = row;
    if (typeof id !== 'string') {
      throw new Error('Invalid stored task group.');
    }

    let group = groups.get(id);
    if (group === undefined) {
      const header = groupHeaderSchema.parse({
        id,
        title: row.batch_title,
        createdAt: row.batch_created_at,
      });
      group = { ...header, tasks: [] };
      groups.set(id, group);
    }

    group.tasks.push(groupItem(row));
  }

  return [...groups.values()];
}

function readTaskActivities(
  database: DatabaseSync,
  projectId: string,
  ids: readonly string[],
  eventLimit: number,
) {
  const activities = new Map<string, TaskActivity>();
  if (!ids.length) {
    return activities;
  }

  const encodedIds = JSON.stringify(ids);
  const records = database
    .prepare(`${taskRecordQuery}
      WHERE t.project_id = ? AND t.id IN (SELECT value FROM json_each(?))`)
    .all(projectId, encodedIds)
    .map(taskRecord);

  for (const task of records) {
    activities.set(task.id, { task, events: [] });
  }

  const events = database
    .prepare(`
      SELECT e.* FROM tasks t JOIN task_events e ON e.task_id = t.id
        AND e.sequence IN (
          SELECT sequence FROM task_events
          WHERE task_id = t.id AND sequence <= t.revision
            AND kind NOT IN ('heartbeat', 'communication', 'receipt')
          ORDER BY sequence DESC LIMIT :limit
        )
      WHERE t.project_id = :projectId AND t.id IN (SELECT value FROM json_each(:ids))
      ORDER BY e.task_id, e.sequence
    `)
    .all({ projectId, ids: encodedIds, limit: eventLimit })
    .map(taskEvent);

  for (const event of events) {
    activities.get(event.taskId)!.events.push(event);
  }

  const messageActivities = recentMessageActivities(database, [...activities.keys()], eventLimit);
  for (const [id, communication] of messageActivities) {
    Object.assign(activities.get(id)!, communication);
  }

  return activities;
}

export function createTaskStore(directory: string, projectId: string): TaskStore {
  const root = resolve(directory);
  const cardsPath = join(root, 'task-cards.sqlite');

  function cardKey(threadId: string, ids: readonly string[], memberId?: string) {
    return JSON.stringify([projectId, threadId, ids, memberId]);
  }

  function saveReplayedCard(database: DatabaseSync, threadId: string, records: CreatedTask[]) {
    const ids = records.map(({ task }) => task.id);
    const memberId = records.length === 1 ? records[0]!.task.request.memberId : undefined;
    database.prepare('ATTACH DATABASE ? AS cards').run(cardsPath);
    database.exec(
      'CREATE TABLE IF NOT EXISTS cards.receipts (identity TEXT PRIMARY KEY NOT NULL) STRICT',
    );
    database
      .prepare('INSERT INTO cards.receipts (identity) VALUES (?) ON CONFLICT DO NOTHING')
      .run(cardKey(threadId, ids, memberId));
  }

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
    createGroup(initial, beforeInsert, requireEnabled, title) {
      return write((database) => {
        const records = initial.map((task) =>
          createTask(
            database,
            projectId,
            task,
            (parent) => beforeInsert(task, parent),
            requireEnabled,
          ),
        );

        if (title !== undefined) {
          saveGroup(database, projectId, title, records);
        }
        const threadId = initial[0]?.origin.threadId;
        if (requireEnabled && threadId && records.some(({ created }) => !created)) {
          saveReplayedCard(database, threadId, records);
        }

        return records;
      });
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

        const sending = task.dispatchStartedAt === null && change.state.dispatchStartedAt !== null;
        if (sending && task.request.scope.access === 'workspace-write') {
          checkWritePermission(database, task.request.memberId);
        }
        const updated = applyChange(database, target, change);
        const invalidated = invalidateMessages(database, target.id, change.state);
        if (invalidated || change.delivery || change.review) {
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
    matchesCard(threadId, ids, memberId) {
      if (!ids.length || (ids.length === 1) !== Boolean(memberId)) {
        return false;
      }

      const original = read((database) => {
        const rows = database
          .prepare(`SELECT id, member_id FROM tasks
          WHERE project_id = ? AND origin_thread_id = ? AND COALESCE(group_id, id) = ?
            AND (group_id IS NULL) = ?
          ORDER BY group_order`)
          .all(projectId, threadId, ids[0]!, Number(ids.length === 1));

        if (memberId && rows[0]?.member_id !== memberId) {
          return false;
        }

        return rows.length === ids.length && rows.every((row, i) => row.id === ids[i]);
      });

      if (original || !existsSync(cardsPath)) {
        return original;
      }

      using cards = new DatabaseSync(cardsPath, { readOnly: true, timeout: 5000 });
      return Boolean(
        cards
          .prepare('SELECT 1 FROM receipts WHERE identity = ?')
          .get(cardKey(threadId, ids, memberId)),
      );
    },
    progressBatch(ids, afterRevisions, eventLimit) {
      return read((database) => {
        const rows = database
          .prepare(`SELECT ${summaryColumns} FROM tasks
            WHERE project_id = ? AND id IN (SELECT value FROM json_each(?))`)
          .all(projectId, JSON.stringify(ids))
          .map(taskSummary);
        const byId = new Map(rows.map((row) => [row.id, row]));
        const summaries = ids.map((id) => {
          const progress = byId.get(id);
          if (!progress) {
            throw new Error('Unknown task: ' + id);
          }

          return progress;
        });
        const changed = summaries.filter(
          (progress, index) => progress.revision !== afterRevisions[index],
        );
        const activities = readTaskActivities(
          database,
          projectId,
          changed.map(({ id }) => id),
          eventLimit,
        );

        return summaries.map((progress, index) => ({
          progress,
          activity:
            progress.revision === afterRevisions[index] ? undefined : activities.get(progress.id),
        }));
      });
    },
    activity(id, eventLimit) {
      return read((database) => {
        const activity = readTaskActivities(database, projectId, [id], eventLimit).get(id);
        if (!activity) {
          throw new Error('Unknown task: ' + id);
        }

        return activity;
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
    groups(filter) {
      return read((database) => readGroups(database, projectId, filter));
    },
    events(id, afterSequence) {
      return read((database) => {
        requireTaskExists(database, projectId, id);

        return database
          .prepare(`
          SELECT * FROM task_events WHERE task_id = ? AND sequence > ? ORDER BY sequence LIMIT 100
        `)
          .all(id, afterSequence)
          .map(taskEvent);
      });
    },
    recentEvents(id, limit, revision) {
      return read((database) => {
        const task = database
          .prepare('SELECT revision FROM tasks WHERE project_id = ? AND id = ?')
          .get(projectId, id);

        if (!task) {
          throw new Error('Unknown task: ' + id);
        }

        return database
          .prepare(`
            SELECT * FROM task_events WHERE task_id = ? AND sequence <= ?
              AND kind NOT IN ('heartbeat', 'communication', 'receipt')
            ORDER BY sequence DESC LIMIT ?
          `)
          .all(id, revision ?? task.revision!, limit)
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
    sendMessage(id, sender, input) {
      return write((database) =>
        sendMessage(database, taskRecord(getTaskRow(database, projectId, id)), sender, input),
      );
    },
    exchangeMessages(id, acknowledge, message) {
      return write((database) => {
        const task = taskRecord(getTaskRow(database, projectId, id));
        const recorded = message && sendMessage(database, task, 'member', message);
        const messages = receiveMessages(database, task, acknowledge);

        return { recorded, messages, revision: task.revision };
      });
    },
    messages(id, afterSequence, limit) {
      return read((database) => {
        requireTaskExists(database, projectId, id);
        return readMessages(database, id, afterSequence, limit);
      });
    },
  };
}
