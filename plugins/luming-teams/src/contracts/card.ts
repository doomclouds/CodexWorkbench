import { z } from 'zod';
import { statuses } from './task.ts';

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
  dispatched: z.boolean().optional(),
  review: z
    .object({ summary: z.string(), passed: z.int().nonnegative(), total: z.int().nonnegative() })
    .optional(),
  errorMessage: z.string().optional(),
});

export type CardView = z.infer<typeof cardSchema>;
