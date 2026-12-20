import { z } from 'zod';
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
export const waitInput = taskInput.extend({ timeoutMs: z.int().min(0).max(15000).default(15000) });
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
