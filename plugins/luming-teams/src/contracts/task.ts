import { z } from 'zod';
import { permissionModeSchema } from './configuration.ts';

const text = z.string().refine((value) => value.isWellFormed() && !value.includes('\0'));
const required = text.refine((value) => value.trim().length > 0);
const resource = z.strictObject({
  kind: required,
  path: required,
  line: z.int().positive().optional(),
});
const evidence = z.strictObject({ kind: required, description: required });
const criterion = z.strictObject({ id: required, description: required });
const scope = z.strictObject({ access: permissionModeSchema, paths: z.array(required) });

export const taskRequestSchema = z.strictObject({
  requestId: required,
  memberId: required,
  title: required,
  objective: required,
  instructions: required,
  scope,
  acceptanceCriteria: z.array(criterion).min(1),
  references: z.array(resource).default([]),
  previousTaskId: required.nullable().default(null),
  relation: z.enum(['retry', 'rework']).nullable().default(null),
});

const origin = z.strictObject({
  threadId: required.optional(),
  turnId: required.optional(),
  coordinatorModel: required.optional(),
});

const check = z.strictObject({
  criterionId: required,
  result: z.enum(['passed', 'failed', 'unverified']),
  reason: required,
});

export const reviewSchema = z.strictObject({
  expectedRevision: z.int().positive(),
  decision: z.enum(['accept', 'reject']),
  summary: required,
  checks: z.array(check).min(1),
  evidence: z.array(evidence).min(1),
  feedback: required.optional(),
});

export const statuses = [
  'queued',
  'running',
  'submitted',
  'accepted',
  'rejected',
  'failed',
  'cancelled',
  'interrupted',
] as const;

export type TaskStatus = (typeof statuses)[number];

export const phases = [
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
] as const;

export type TaskPhase = (typeof phases)[number];

export type TaskInput = z.input<typeof taskRequestSchema>;
export type TaskRequest = z.output<typeof taskRequestSchema>;
export type TaskOrigin = z.infer<typeof origin>;
export type ReviewInput = z.infer<typeof reviewSchema>;

export const taskReview = reviewSchema.extend({
  reviewerKind: z.literal('codex'),
  reviewerModel: required.nullable(),
  reviewedAt: z.int(),
});
export const delivery = z.strictObject({
  content: required,
  summary: text.nullable(),
  artifacts: z.array(resource),
  evidence: z.array(evidence),
  limitations: z.array(text),
  submittedAt: z.int(),
});
const snapshot = z.strictObject({
  communication: z.boolean().optional(),
  memberName: required,
  memberAvatar: required,
  memberRevision: z.int().positive(),
  memberInstructions: required,
  providerName: required,
  providerRevision: z.int().positive(),
  modelId: required,
  reasoningEffort: text.nullable(),
  actualModelId: required.nullable(),
  actualModelName: required.nullable(),
  actualReasoningEffort: text.nullable(),
});

export type TaskReview = z.infer<typeof taskReview>;
export type TaskDelivery = z.infer<typeof delivery>;
export type ExecutionSnapshot = z.infer<typeof snapshot>;

export const parseDelivery = (input: unknown): TaskDelivery => delivery.parse(input);
export const parseSnapshot = (input: unknown): ExecutionSnapshot => snapshot.parse(input);
export const parseTaskReview = (input: unknown): TaskReview => taskReview.parse(input);

export interface TaskState {
  providerId: string | null;
  sessionId: string | null;
  snapshot: ExecutionSnapshot | null;
  status: TaskStatus;
  phase: TaskPhase;
  progressMessage: string;
  revision: number;
  stopReason: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  partialOutput: string | null;
  startedAt: number | null;
  dispatchStartedAt: number | null;
  submittedAt: number | null;
  reviewedAt: number | null;
  cancelRequestedAt: number | null;
  finishedAt: number | null;
  updatedAt: number;
}

export interface TaskRecord extends TaskState {
  id: string;
  projectId: string;
  request: TaskRequest;
  origin: TaskOrigin;
  createdAt: number;
  delivery: TaskDelivery | null;
  review: TaskReview | null;
}

export interface TaskSummary {
  id: string;
  memberId: string;
  title: string;
  status: TaskStatus;
  phase: TaskPhase;
  revision: number;
  progressMessage: string;
  createdAt: number;
  updatedAt: number;
}

export type TaskCursor = Pick<TaskSummary, 'createdAt' | 'id'>;

export interface TaskEvent {
  taskId: string;
  sequence: number;
  kind: string;
  status: TaskStatus;
  phase: TaskPhase;
  message: string;
  at: number;
}

export const parseRequest = (input: unknown): TaskRequest => taskRequestSchema.parse(input);
export const parseOrigin = (input: unknown): TaskOrigin => origin.parse(input);
export const parseReview = (input: unknown): ReviewInput => reviewSchema.parse(input);
