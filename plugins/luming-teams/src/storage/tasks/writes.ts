import type { DatabaseSync } from 'node:sqlite';
import type { TaskDelivery, TaskRecord, TaskReview, TaskState } from '../../contracts/task.ts';
import type { TaskChange } from '../../core/ports/tasks.ts';
import { unresolvedCommunication } from '../../contracts/communication.ts';

function stateParameters(state: TaskState) {
  return {
    providerId: state.providerId,
    sessionId: state.sessionId,
    snapshot: state.snapshot === null ? null : JSON.stringify(state.snapshot),
    status: state.status,
    phase: state.phase,
    progressMessage: state.progressMessage,
    revision: state.revision,
    stopReason: state.stopReason,
    errorCode: state.errorCode,
    errorMessage: state.errorMessage,
    partialOutput: state.partialOutput,
    startedAt: state.startedAt,
    dispatchStartedAt: state.dispatchStartedAt,
    submittedAt: state.submittedAt,
    reviewedAt: state.reviewedAt,
    cancelRequestedAt: state.cancelRequestedAt,
    finishedAt: state.finishedAt,
    updatedAt: state.updatedAt,
  };
}

function insertEvent(database: DatabaseSync, id: string, state: TaskState, kind: string): void {
  database
    .prepare(`
    INSERT INTO task_events (task_id, sequence, kind, status, phase, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
    .run(
      id,
      state.revision,
      kind,
      state.status,
      state.phase,
      state.progressMessage,
      state.updatedAt,
    );
}

export function insertTask(database: DatabaseSync, initial: TaskRecord): void {
  const { id, projectId, request, origin, createdAt } = initial;
  database
    .prepare(`
    INSERT INTO tasks (
      id, project_id, member_id, request_id, previous_task_id, relation, title, objective,
      instructions, scope_json, criteria_json, references_json,
      origin_thread_id, origin_turn_id, coordinator_model, created_at,
      provider_id, session_id, execution_snapshot_json, status, phase, progress_message, revision,
      stop_reason, error_code, error_message, partial_output, started_at, dispatch_started_at,
      submitted_at, reviewed_at, cancel_requested_at, finished_at, updated_at
    ) VALUES (
      :id, :projectId, :memberId, :requestId, :previousTaskId, :relation, :title, :objective,
      :instructions, :scope, :criteria, :references,
      :threadId, :turnId, :coordinatorModel, :createdAt,
      :providerId, :sessionId, :snapshot, :status, :phase, :progressMessage, :revision,
      :stopReason, :errorCode, :errorMessage, :partialOutput, :startedAt, :dispatchStartedAt,
      :submittedAt, :reviewedAt, :cancelRequestedAt, :finishedAt, :updatedAt
    )
  `)
    .run({
      id,
      projectId,
      createdAt,
      memberId: request.memberId,
      requestId: request.requestId,
      previousTaskId: request.previousTaskId,
      relation: request.relation,
      title: request.title,
      objective: request.objective,
      instructions: request.instructions,
      scope: JSON.stringify(request.scope),
      criteria: JSON.stringify(request.acceptanceCriteria),
      references: JSON.stringify(request.references),
      threadId: origin.threadId ?? null,
      turnId: origin.turnId ?? null,
      coordinatorModel: origin.coordinatorModel ?? null,
      ...stateParameters(initial),
    });
  insertEvent(database, id, initial, 'created');
}

function insertDelivery(database: DatabaseSync, id: string, delivery: TaskDelivery): void {
  const unresolved = database
    .prepare(`
    SELECT 1 FROM task_messages WHERE task_id = ? AND (
      status IN ('queued', 'offered', 'unknown', 'cancelled') OR
      (status = 'acknowledged' AND kind IN ('question','decision'))
    ) LIMIT 1
  `)
    .get(id);
  const limitations = unresolved
    ? [...delivery.limitations, unresolvedCommunication]
    : delivery.limitations;
  database
    .prepare(`
    INSERT INTO task_deliveries (
      task_id, content, summary, artifacts_json, evidence_json, limitations_json, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `)
    .run(
      id,
      delivery.content,
      delivery.summary,
      JSON.stringify(delivery.artifacts),
      JSON.stringify(delivery.evidence),
      JSON.stringify(limitations),
      delivery.submittedAt,
    );
}

function insertReview(database: DatabaseSync, id: string, review: TaskReview): void {
  database
    .prepare(`
    INSERT INTO task_reviews (
      task_id, expected_revision, decision, reviewer_kind, reviewer_model, summary,
      checks_json, evidence_json, feedback, reviewed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
    .run(
      id,
      review.expectedRevision,
      review.decision,
      review.reviewerKind,
      review.reviewerModel,
      review.summary,
      JSON.stringify(review.checks),
      JSON.stringify(review.evidence),
      review.feedback ?? null,
      review.reviewedAt,
    );
}

export function applyChange(
  database: DatabaseSync,
  current: Pick<TaskRecord, 'id' | 'projectId' | 'revision'>,
  change: TaskChange,
) {
  if (change.state.revision !== current.revision + 1) {
    throw new Error('Task revision must advance by one.');
  }

  const updated = database
    .prepare(`
    UPDATE tasks SET
      provider_id = :providerId, session_id = :sessionId, execution_snapshot_json = :snapshot,
      status = :status, phase = :phase, progress_message = :progressMessage, revision = :revision,
      stop_reason = :stopReason, error_code = :errorCode, error_message = :errorMessage,
      partial_output = :partialOutput, started_at = :startedAt,
      dispatch_started_at = :dispatchStartedAt, submitted_at = :submittedAt, reviewed_at = :reviewedAt,
      cancel_requested_at = :cancelRequestedAt, finished_at = :finishedAt, updated_at = :updatedAt
    WHERE id = :id AND project_id = :projectId
    RETURNING *
  `)
    .get({ id: current.id, projectId: current.projectId, ...stateParameters(change.state) });

  if (!updated) {
    throw new Error('The task update returned no record.');
  }

  if (change.delivery) {
    insertDelivery(database, current.id, change.delivery);
  }
  if (change.review) {
    insertReview(database, current.id, change.review);
  }

  insertEvent(database, current.id, change.state, change.kind);

  return updated;
}
