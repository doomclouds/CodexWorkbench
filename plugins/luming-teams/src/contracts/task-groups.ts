import { z } from 'zod';
import { statuses } from './task.ts';

const id = z.string().min(1);
const time = z.int().nonnegative();
const item = z.strictObject({
  id,
  title: id,
  memberId: id,
  memberName: z.string(),
  avatar: z.string(),
  status: z.enum(statuses),
  revision: z.int().positive(),
  createdAt: time,
  startedAt: time.nullable(),
  submittedAt: time.nullable(),
  finishedAt: time.nullable(),
});
export const taskGroupSchema = z.strictObject({
  id,
  title: id,
  createdAt: time,
  tasks: z.array(item).min(1),
});
export const groupsSchema = z.strictObject({
  items: z.array(taskGroupSchema),
  hasMore: z.boolean(),
});

export type TaskGroup = z.infer<typeof taskGroupSchema>;
export type GroupItem = z.infer<typeof item>;
