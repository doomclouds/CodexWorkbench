import { z } from 'zod';
import type { MemberId, ProviderId } from './identity.ts';

const text = z.string().refine((value) => value.isWellFormed() && !value.includes('\0'));
const required = text.refine((value) => value.trim().length > 0);
const name = required.transform((value) => value.trim());
const timeout = z.int().min(1).max(2147483647);
const providerSchema = z.strictObject({
  name,
  enabled: z.boolean(),
  settings: z.strictObject({
    entryPath: required.nullable(),
    controlTimeoutMs: timeout,
    promptTimeoutMs: timeout,
  }),
});

export const avatars = ['whale', 'chick', 'owl', 'fox'] as const;
const memberSchema = z.strictObject({
  name,
  description: text.default(''),
  avatar: z.enum(avatars),
  enabled: z.boolean(),
  sortOrder: z.int(),
  providerId: required.transform((value) => value as ProviderId),
  modelId: required,
  reasoningEffort: text.nullable().default(null),
  instructions: required,
});

interface Revision {
  readonly revision: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export type MemberInput = z.infer<typeof memberSchema>;
export type MemberDraft = z.input<typeof memberSchema>;
export type ProviderInput = z.infer<typeof providerSchema>;
export type Member = MemberInput & Revision & { readonly id: MemberId };
export type ProviderConfiguration = ProviderInput &
  Revision & {
    readonly id: ProviderId;
    readonly kind: 'deepseek-harness';
  };

export function parseMember(input: unknown): MemberInput {
  return memberSchema.parse(input);
}

export function parseProvider(input: unknown): ProviderInput {
  return providerSchema.parse(input);
}
