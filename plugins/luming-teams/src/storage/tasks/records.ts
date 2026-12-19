import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import {
  parseDelivery,
  parseOrigin,
  parseRequest,
  parseSnapshot,
  parseTaskReview,
  statuses,
  type TaskEvent,
  type TaskPhase,
  type TaskRecord,
  type TaskStatus,
  type TaskSummary,
} from '../../contracts/task.ts';

type Row = Record<string, SQLOutputValue>;

const phases: readonly TaskPhase[] = [
  'waiting_member',
  'preparing',
  'connecting',
  'creating_session',
  'resuming_session',
  'configuring',
  'prompting',
  'working',
  'tool_call',
  'delivering',
  'awaiting_review',
  'cancelling',
  'finished',
];

function text(value: SQLOutputValue | undefined): string {
  if (typeof value !== 'string') {
    throw new Error('Invalid text in stored task.');
  }

  return value;
}

function optionalText(value: SQLOutputValue | undefined): string | null {
  return value === null ? null : text(value);
}

function integer(value: SQLOutputValue | undefined): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new Error('Invalid integer in stored task.');
  }

  return value;
}

function optionalInteger(value: SQLOutputValue | undefined): number | null {
  return value === null ? null : integer(value);
}

function json(value: SQLOutputValue | undefined): unknown {
  return JSON.parse(text(value));
}

function status(value: SQLOutputValue | undefined): TaskStatus {
  const result = statuses.find((entry) => entry === value);
  if (!result) {
    throw new Error('Invalid status in stored task.');
  }

  return result;
}

function phase(value: SQLOutputValue | undefined): TaskPhase {
  const result = phases.find((entry) => entry === value);
  if (!result) {
    throw new Error('Invalid phase in stored task.');
  }

  return result;
}

function request(row: Row) {
  return parseRequest({
    requestId: row.request_id,
    memberId: row.member_id,
    title: row.title,
    objective: row.objective,
    instructions: row.instructions,
    scope: json(row.scope_json),
    acceptanceCriteria: json(row.criteria_json),
    references: json(row.references_json),
    previousTaskId: row.previous_task_id,
    relation: row.relation,
  });
}

function origin(row: Row) {
  return parseOrigin({
    ...(row.origin_thread_id !== null ? { threadId: text(row.origin_thread_id) } : {}),
    ...(row.origin_turn_id !== null ? { turnId: text(row.origin_turn_id) } : {}),
    ...(row.coordinator_model !== null ? { coordinatorModel: text(row.coordinator_model) } : {}),
  });
}

function delivery(database: DatabaseSync, id: string) {
  const row = database.prepare('SELECT * FROM task_deliveries WHERE task_id = ?').get(id);
  if (!row) {
    return null;
  }

  return parseDelivery({
    content: row.content,
    summary: row.summary,
    artifacts: json(row.artifacts_json),
    evidence: json(row.evidence_json),
    limitations: json(row.limitations_json),
    submittedAt: row.submitted_at,
  });
}

function review(database: DatabaseSync, id: string) {
  const row = database.prepare('SELECT * FROM task_reviews WHERE task_id = ?').get(id);
  if (!row) {
    return null;
  }

  return parseTaskReview({
    expectedRevision: row.expected_revision,
    decision: row.decision,
    summary: row.summary,
    checks: json(row.checks_json),
    evidence: json(row.evidence_json),
    ...(row.feedback !== null ? { feedback: row.feedback } : {}),
    reviewerKind: row.reviewer_kind,
    reviewerModel: row.reviewer_model,
    reviewedAt: row.reviewed_at,
  });
}

function state(row: Row) {
  return {
    providerId: optionalText(row.provider_id),
    sessionId: optionalText(row.session_id),
    snapshot:
      row.execution_snapshot_json === null
        ? null
        : parseSnapshot(json(row.execution_snapshot_json)),
    status: status(row.status),
    phase: phase(row.phase),
    progressMessage: text(row.progress_message),
    revision: integer(row.revision),
    stopReason: optionalText(row.stop_reason),
    errorCode: optionalText(row.error_code),
    errorMessage: optionalText(row.error_message),
    partialOutput: optionalText(row.partial_output),
    startedAt: optionalInteger(row.started_at),
    dispatchStartedAt: optionalInteger(row.dispatch_started_at),
    submittedAt: optionalInteger(row.submitted_at),
    reviewedAt: optionalInteger(row.reviewed_at),
    cancelRequestedAt: optionalInteger(row.cancel_requested_at),
    finishedAt: optionalInteger(row.finished_at),
    updatedAt: integer(row.updated_at),
  };
}

export function taskRecord(database: DatabaseSync, row: Row): TaskRecord {
  const id = text(row.id);

  return {
    id,
    projectId: text(row.project_id),
    request: request(row),
    origin: origin(row),
    createdAt: integer(row.created_at),
    ...state(row),
    delivery: delivery(database, id),
    review: review(database, id),
  };
}

export function taskSummary(row: Row): TaskSummary {
  return {
    id: text(row.id),
    memberId: text(row.member_id),
    title: text(row.title),
    status: status(row.status),
    phase: phase(row.phase),
    revision: integer(row.revision),
    progressMessage: text(row.progress_message),
    createdAt: integer(row.created_at),
    updatedAt: integer(row.updated_at),
  };
}

export function taskEvent(row: Row): TaskEvent {
  return {
    taskId: text(row.task_id),
    sequence: integer(row.sequence),
    kind: text(row.kind),
    status: status(row.status),
    phase: phase(row.phase),
    message: text(row.message),
    at: integer(row.created_at),
  };
}
