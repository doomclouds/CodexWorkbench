import { z } from 'zod';

function field(maximum: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(maximum)
    .refine((text) => text.isWellFormed() && !text.includes('\0'));
}

const party = z.enum(['member', 'leader']);
const content = {
  kind: z.enum(['report', 'question', 'answer', 'instruction', 'information', 'decision']),
  text: field(2000),
  stage: field(120).optional(),
  next: field(500).optional(),
  replyTo: z.int().positive().optional(),
};

export const messageInputSchema = z.strictObject({ requestId: field(120), ...content });
export const taskMessageSchema = z.strictObject({
  taskId: z.string().min(1),
  sequence: z.int().positive(),
  sender: party,
  recipient: party,
  ...content,
  status: z.enum([
    'queued',
    'offered',
    'acknowledged',
    'replied',
    'expired',
    'cancelled',
    'unknown',
  ]),
  at: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
});

export type TaskMessage = z.infer<typeof taskMessageSchema>;
export type MessageInput = z.infer<typeof messageInputSchema>;

export const unresolvedCommunication =
  '交付时仍有消息未确认或问题未回复，请在「任务进展」中核对后再验收。';

export interface MemberExchange {
  message?: MessageInput;
  acknowledge?: number[];
  waitMs?: number;
}

export interface MemberChannel {
  readonly signal: AbortSignal;
  exchange(
    input: MemberExchange,
  ): Promise<{ recorded?: number; messages: TaskMessage[]; pending?: boolean }>;
  reportPlan(text: string): void;
  setAvailable(available: boolean): void;
}
