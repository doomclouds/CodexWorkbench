import { z } from 'zod';
import { messageInputSchema } from './communication.ts';
import { reviewSchema, statuses, taskRequestSchema } from './task.ts';

export const mentionInput = z.strictObject({ query: z.string() });
export const startInput = taskRequestSchema;
export const groupInput = z.strictObject({
  title: z.string().trim().min(1),
  tasks: z.array(taskRequestSchema).min(2),
});
export const groupProgressInput = z.strictObject({
  groupToken: z.uuid().optional(),
  taskIds: z.array(z.uuid()).min(2).optional(),
  afterRevisions: z.array(z.int().nonnegative()),
});
export const taskInput = z.strictObject({ taskId: z.uuid() });
const messageCursor = z.int().nonnegative();
const waitTarget = taskInput.extend({ afterSequence: messageCursor });
export const waitInput = z
  .strictObject({
    taskId: z.uuid().optional(),
    afterSequence: messageCursor.optional(),
    targets: z.array(waitTarget).min(1).max(100).optional(),
    timeoutMs: z.int().min(0).max(15000).default(15000),
  })
  .refine(
    ({ taskId, afterSequence, targets }) =>
      targets
        ? taskId === undefined &&
          afterSequence === undefined &&
          new Set(targets.map((target) => target.taskId)).size === targets.length
        : taskId !== undefined,
    { message: 'Provide one taskId (with optional afterSequence) or unique targets.' },
  );
export const getInput = waitTarget.extend({
  afterSequence: messageCursor.default(0),
  limit: z.int().min(1).max(99).default(20),
});
export const sendMessageInput = messageInputSchema.omit({ stage: true, next: true }).extend({
  taskId: z.uuid(),
  kind: z.enum(['question', 'answer', 'instruction', 'information', 'decision']),
});
export const reviewInput = reviewSchema.extend({ taskId: z.uuid(), reviewToken: z.uuid() });
export const listInput = z.strictObject({
  status: z.enum(statuses).optional(),
  memberId: z.uuid().optional(),
  limit: z.int().min(1).max(99).default(20),
  offset: z.int().min(0).default(0),
});
export const progressInput = taskInput.extend({
  cardToken: z.uuid().optional(),
  memberId: z.uuid().optional(),
  afterRevision: z.int().min(0).optional(),
});
