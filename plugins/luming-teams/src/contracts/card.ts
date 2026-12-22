import { z } from 'zod';
import { statuses } from './task.ts';
import { taskMessageSchema } from './communication.ts';

export const timelineEventSchema = z.object({
  sequence: z.int().positive(),
  kind: z.string(),
  at: z.int().nonnegative(),
  message: z.string(),
});

export type TimelineEvent = z.infer<typeof timelineEventSchema>;

const time = z.int().nonnegative().optional();

export const cardSchema = z.object({
  taskId: z.string().min(1),
  title: z.string().min(1),
  memberId: z.string().min(1),
  memberName: z.string().optional(),
  avatar: z.string().optional(),
  status: z.enum(statuses),
  phase: z.string().min(1),
  revision: z.int().nonnegative(),
  progressMessage: z.string(),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
  modelId: z.string().optional(),
  modelName: z.string().optional(),
  startedAt: time,
  dispatchStartedAt: time,
  submittedAt: time,
  finishedAt: time,
  reasoningEffort: z.string().optional(),
  events: z.array(timelineEventSchema).optional(),
  messages: z.array(taskMessageSchema).optional(),
  reportCount: z.int().nonnegative().optional(),
  communication: z.boolean().optional(),
  access: z.enum(['read-only', 'workspace-write']).optional(),
  deliverySummary: z.string().optional(),
  unresolvedCommunication: z.boolean().optional(),
  dispatched: z.boolean().optional(),
  review: z
    .object({ summary: z.string(), passed: z.int().nonnegative(), total: z.int().nonnegative() })
    .optional(),
  errorMessage: z.string().optional(),
});

export const groupSchema = z.object({
  title: z.string().min(1),
  tasks: z.array(cardSchema).min(2),
});
export const groupUpdates = z.object({ updates: z.array(cardSchema) });

export type CardView = z.infer<typeof cardSchema>;
