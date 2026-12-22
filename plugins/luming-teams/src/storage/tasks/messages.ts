import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import {
  messageInputSchema,
  taskMessageSchema,
  type MessageInput,
  type TaskMessage,
} from '../../contracts/communication.ts';
import type { TaskRecord, TaskState } from '../../contracts/task.ts';

type Row = Record<string, SQLOutputValue>;
type MessageTask = Pick<
  TaskRecord,
  'id' | 'status' | 'cancelRequestedAt' | 'snapshot' | 'dispatchStartedAt'
>;

function messageRecord(row: Row): TaskMessage {
  return taskMessageSchema.parse({
    taskId: row.task_id,
    sequence: row.sequence,
    sender: row.sender,
    recipient: row.recipient,
    kind: row.kind,
    text: row.text,
    replyTo: row.reply_to ?? undefined,
    stage: row.stage ?? undefined,
    next: row.next ?? undefined,
    status: row.status,
    at: row.created_at,
    updatedAt: row.updated_at,
  });
}

function requireRunning(task: MessageTask): void {
  if (task.status !== 'running' || task.cancelRequestedAt !== null) {
    throw new Error('Only a running task can exchange messages.');
  }
}

function appendEvent(
  database: DatabaseSync,
  id: string,
  kind: 'communication' | 'receipt',
  at: number,
): number {
  const updated = database
    .prepare(`
      UPDATE tasks SET revision = revision + 1, updated_at = MAX(updated_at, ?)
      WHERE id = ? RETURNING revision
    `)
    .get(at, id);

  if (typeof updated?.revision !== 'number') {
    throw new Error('The message event has no task revision.');
  }

  database
    .prepare(`
      INSERT INTO task_events (task_id, sequence, kind, status, phase, message, created_at)
      SELECT id, revision, ?, status, phase, ?, updated_at FROM tasks WHERE id = ?
    `)
    .run(kind, kind === 'communication' ? '任务消息' : '消息状态已更新', id);

  return updated.revision;
}

function updateStatus(
  database: DatabaseSync,
  message: TaskMessage,
  status: TaskMessage['status'],
  at: number,
): TaskMessage {
  const updatedAt = Math.max(at, message.updatedAt);
  database
    .prepare(
      'UPDATE task_messages SET status = ?, updated_at = ? WHERE task_id = ? AND sequence = ?',
    )
    .run(status, updatedAt, message.taskId, message.sequence);
  appendEvent(database, message.taskId, 'receipt', updatedAt);

  return { ...message, status, updatedAt };
}

function getMessage(database: DatabaseSync, id: string, sequence: number): TaskMessage {
  const row = database
    .prepare('SELECT * FROM task_messages WHERE task_id = ? AND sequence = ?')
    .get(id, sequence);

  if (!row) {
    throw new Error('Unknown message sequence: ' + sequence);
  }

  return messageRecord(row);
}

function replyTarget(
  database: DatabaseSync,
  id: string,
  sender: TaskMessage['sender'],
  input: MessageInput,
): TaskMessage | undefined {
  if (input.kind !== 'answer' && input.kind !== 'decision') {
    if (input.replyTo !== undefined) {
      throw new Error('Only an answer or decision can reference a question.');
    }

    return undefined;
  }
  if (input.kind === 'decision' && sender !== 'leader') {
    throw new Error('Only the leader can record a decision.');
  }
  if (input.replyTo === undefined) {
    throw new Error('The referenced question is required.');
  }

  const target = getMessage(database, id, input.replyTo);
  const awaitingReply = target.status === 'offered' || target.status === 'acknowledged';
  if (target.kind !== 'question' || target.sender === sender || !awaitingReply) {
    throw new Error('The referenced question cannot be answered.');
  }

  return target;
}

function sameRequest(message: TaskMessage, input: MessageInput): boolean {
  return (
    message.kind === input.kind &&
    message.text === input.text &&
    message.replyTo === input.replyTo &&
    message.stage === input.stage &&
    message.next === input.next
  );
}

function closeQuestion(database: DatabaseSync, target: TaskMessage, at: number): void {
  updateStatus(database, target, 'replied', at);
  const decisions = database
    .prepare(`
      SELECT * FROM task_messages
      WHERE task_id = ? AND kind = 'decision' AND reply_to = ? AND status = 'acknowledged'
      ORDER BY sequence
    `)
    .all(target.taskId, target.sequence)
    .map(messageRecord);

  for (const decision of decisions) {
    updateStatus(database, decision, 'replied', at);
  }
}

export function sendMessage(
  database: DatabaseSync,
  task: MessageTask,
  sender: TaskMessage['sender'],
  request: MessageInput,
): TaskMessage {
  const input = messageInputSchema.parse(request);
  const existing = database
    .prepare('SELECT * FROM task_messages WHERE task_id = ? AND sender = ? AND request_id = ?')
    .get(task.id, sender, input.requestId);

  if (existing) {
    const message = messageRecord(existing);
    if (!sameRequest(message, input)) {
      throw new Error('Message request conflict. The request ID is already in use.');
    }

    return message;
  }

  requireRunning(task);
  if (sender === 'leader') {
    if (!task.snapshot?.communication || task.dispatchStartedAt === null) {
      throw new Error('Task messaging unavailable.');
    }
  }
  const target = replyTarget(database, task.id, sender, input);
  const at = Date.now();
  const sequence = appendEvent(database, task.id, 'communication', at);
  const recipient = sender === 'member' || input.kind === 'decision' ? 'leader' : 'member';
  const status = recipient === 'member' ? 'queued' : 'acknowledged';
  database
    .prepare(`
      INSERT INTO task_messages (
        task_id, sequence, request_id, sender, recipient, kind, text, reply_to,
        stage, next, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      task.id,
      sequence,
      input.requestId,
      sender,
      recipient,
      input.kind,
      input.text,
      input.replyTo ?? null,
      input.stage ?? null,
      input.next ?? null,
      status,
      at,
      at,
    );

  if (input.kind === 'answer' && target) {
    closeQuestion(database, target, at);
  }

  return getMessage(database, task.id, sequence);
}

export function receiveMessages(
  database: DatabaseSync,
  task: MessageTask,
  acknowledge: readonly number[],
): TaskMessage[] {
  requireRunning(task);
  const at = Date.now();
  for (const sequence of new Set(acknowledge)) {
    const message = getMessage(database, task.id, sequence);
    if (message.recipient !== 'member') {
      throw new Error('Only messages to the member can be acknowledged.');
    }

    if (message.status === 'offered') {
      updateStatus(database, message, 'acknowledged', at);
    } else if (message.status !== 'acknowledged' && message.status !== 'replied') {
      throw new Error('The message has not been offered.');
    }
  }
  const pending = database
    .prepare(`
      SELECT * FROM task_messages WHERE task_id = ? AND recipient = 'member' AND status = 'queued'
      ORDER BY sequence LIMIT 10
    `)
    .all(task.id)
    .map(messageRecord);

  return pending.map((message) => updateStatus(database, message, 'offered', at));
}

export function invalidateMessages(database: DatabaseSync, id: string, state: TaskState): boolean {
  const active = state.status === 'queued' || state.status === 'running';
  const cancelling = state.cancelRequestedAt !== null || state.status === 'cancelled';
  if (active && !cancelling) {
    return false;
  }

  const remaining = database
    .prepare(`
      SELECT * FROM task_messages WHERE task_id = ? AND (
        status IN ('queued', 'offered') OR
        (status = 'acknowledged' AND kind IN ('question', 'decision'))
      )
      ORDER BY sequence
    `)
    .all(id)
    .map(messageRecord);
  const undeliveredStatus = cancelling ? 'cancelled' : 'expired';
  for (const message of remaining) {
    const status = message.status === 'offered' ? 'unknown' : undeliveredStatus;
    updateStatus(database, message, status, state.updatedAt);
  }

  return remaining.length !== 0;
}

export function readMessages(
  database: DatabaseSync,
  id: string,
  afterSequence: number,
  limit: number,
): TaskMessage[] {
  return database
    .prepare(`
      SELECT * FROM task_messages WHERE task_id = ? AND sequence > ? ORDER BY sequence LIMIT ?
    `)
    .all(id, afterSequence, limit)
    .map(messageRecord);
}

export function recentMessageActivities(
  database: DatabaseSync,
  ids: readonly string[],
  limit: number,
): Map<string, { messages: TaskMessage[]; reportCount: number }> {
  const rows = database
    .prepare(`
      WITH ranked AS (
        SELECT *,
          ROW_NUMBER() OVER (PARTITION BY task_id ORDER BY sequence DESC) AS newest_rank,
          MAX(CASE WHEN kind = 'report' AND sender = 'member' THEN sequence END)
            OVER (PARTITION BY task_id) AS latest_report,
          MAX(CASE WHEN kind IN ('answer', 'instruction') AND sender = 'leader' THEN sequence END)
            OVER (PARTITION BY task_id) AS latest_leader_reply,
          COUNT(CASE WHEN kind = 'report' AND sender = 'member' THEN 1 END)
            OVER (PARTITION BY task_id) AS report_count
        FROM task_messages WHERE task_id IN (SELECT value FROM json_each(:ids))
      )
      SELECT * FROM ranked WHERE
        newest_rank <= :limit OR sequence = latest_report OR sequence = latest_leader_reply OR (
          kind IN ('question', 'decision') AND status IN ('queued', 'offered', 'acknowledged')
        )
      ORDER BY task_id, sequence
    `)
    .all({ ids: JSON.stringify(ids), limit });
  const activities = new Map<string, { messages: TaskMessage[]; reportCount: number }>();
  for (const row of rows) {
    const message = messageRecord(row);
    let activity = activities.get(message.taskId);
    if (activity === undefined) {
      if (typeof row.report_count !== 'number') {
        throw new Error('Invalid report count.');
      }

      activity = { messages: [], reportCount: row.report_count };
      activities.set(message.taskId, activity);
    }
    activity.messages.push(message);
  }

  return activities;
}
