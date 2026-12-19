import { z } from 'zod';
import type { MemberId, ProviderId } from './identity.ts';

const text = z.string().refine((value) => value.isWellFormed() && !value.includes('\0'));
const required = text.refine((value) => value.trim().length > 0);
const name = required.transform((value) => value.trim());
const timeout = z.int().min(1).max(2147483647);
const id = required;
const providerId = id.transform((value) => value as ProviderId);
const metadata = {
  revision: z.int().positive(),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
};

export const defaultProviderId = 'deepseek-harness' as ProviderId;
export const providerKinds = ['deepseek-harness', 'acp'] as const;

export type ProviderKind = (typeof providerKinds)[number];

export const providerSchema = z.strictObject({
  name,
  enabled: z.boolean(),
  settings: z.strictObject({
    entryPath: required.nullable(),
    controlTimeoutMs: timeout,
    promptTimeoutMs: timeout,
    args: z.array(text).optional(),
  }),
});

const providerDraft = providerSchema.extend({ kind: z.enum(providerKinds) });

type ProviderFields = z.infer<typeof providerDraft>;

function validLauncher(value: ProviderFields) {
  const { settings, kind } = value;

  return kind === 'deepseek-harness' ? !settings.args?.length : settings.entryPath !== null;
}

const launcherRule = {
  message: 'Invalid launcher settings for provider kind.',
  path: ['settings'],
};
export const providerDraftSchema = providerDraft.refine(validLauncher, launcherRule);
export const providerRecordSchema = providerDraft
  .extend({ id: providerId, ...metadata })
  .refine(validLauncher, launcherRule);

export const avatars = ['whale', 'chick', 'owl', 'fox'] as const;
export const memberSchema = z.strictObject({
  name,
  description: text.default(''),
  avatar: z.enum(avatars),
  enabled: z.boolean(),
  sortOrder: z.int(),
  providerId,
  modelId: required,
  reasoningEffort: text.nullable().default(null),
  instructions: required,
});

export const memberRecordSchema = memberSchema.extend({
  id: id.transform((value) => value as MemberId),
  ...metadata,
});

export type MemberInput = z.infer<typeof memberSchema>;
export type MemberDraft = z.input<typeof memberSchema>;
export type ProviderInput = z.infer<typeof providerSchema>;
export type ProviderDraft = z.infer<typeof providerDraftSchema>;
export type Member = z.infer<typeof memberRecordSchema>;
export type ProviderConfiguration = z.infer<typeof providerRecordSchema>;

export interface MemberReferences {
  bindings: number;
  tasks: number;
}

export interface ProviderReferences extends MemberReferences {
  members: number;
}

export function parseProviderId(input: string): ProviderId {
  return providerId.parse(input);
}

export function parseMember(input: unknown): MemberInput {
  return memberSchema.parse(input);
}

export function parseProvider(input: unknown): ProviderInput {
  return providerSchema.parse(input);
}

export function parseProviderDraft(input: unknown): ProviderDraft {
  return providerDraftSchema.parse(input);
}
