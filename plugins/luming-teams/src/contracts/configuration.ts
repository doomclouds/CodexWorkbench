import { z } from 'zod';
import type { MemberId, ProviderId } from './identity.ts';

const text = z.string().refine((value) => value.isWellFormed() && !value.includes('\0'));
const required = text.refine((value) => value.trim().length > 0);
const name = required.transform((value) => value.trim());
const timeout = z.int().min(1).max(2147483647);
const identifier = z.uuid().refine((value) => value === value.toLowerCase());
const providerId = required.transform((value) => value as ProviderId);
const metadata = {
  revision: z.int().positive(),
  createdAt: z.int().nonnegative(),
  updatedAt: z.int().nonnegative(),
};

export const defaultProviderId = 'deepseek-harness' as ProviderId;
export const defaultControlTimeoutMs = 15000;
export const defaultPromptTimeoutMs = 900000;
const providerIdentifier = z
  .union([z.literal(defaultProviderId), identifier])
  .transform((value) => value as ProviderId);
export const providerKinds = ['deepseek-harness', 'acp'] as const;
export const permissionModeSchema = z.enum(['read-only', 'workspace-write']);

export type ProviderKind = (typeof providerKinds)[number];
export type PermissionMode = z.infer<typeof permissionModeSchema>;

const credentialFlag =
  /(?:^|[\s"'])--(?:api[_-]?key|(?:api|access|auth|bearer|refresh|id)[_-]?token|token|client[_-]?secret|secret(?:[_-](?:access[_-])?key)?|password|private[_-]?key)(?:=|\s|$)/iu;
const credentialAssignment =
  /(?:^|[=\s"'])(?:[a-z\d]+[_-])*(?:api[_-]?key|access[_-]?token|auth[_-]?token|refresh[_-]?token|token|password|client[_-]?secret|secret(?:[_-](?:access[_-])?key)?|private[_-]?key)=/iu;
const credentialHeader = /(?:^|[=\s"'])(?:authorization:\s*(?:basic|bearer)\s|x-api-key:\s*)/iu;
const credentialUrl = /[a-z][a-z\d+.-]*:\/\/[^/\s:@]*:[^/\s@]+@/iu;

export function hasInlineCredentials(value: string): boolean {
  return [credentialFlag, credentialAssignment, credentialHeader, credentialUrl].some((pattern) =>
    pattern.test(value),
  );
}

const launchText = text.refine((value) => !hasInlineCredentials(value), {
  message: 'Provider launch settings cannot contain inline credentials.',
});

export const providerSchema = z.strictObject({
  name,
  enabled: z.boolean(),
  settings: z.strictObject({
    entryPath: launchText.refine((value) => value.trim().length > 0).nullable(),
    controlTimeoutMs: timeout,
    promptTimeoutMs: timeout,
    args: z.array(launchText).optional(),
    permissionMode: permissionModeSchema.optional(),
  }),
});

const providerDraft = providerSchema.extend({ kind: z.enum(providerKinds) });

type ProviderFields = z.infer<typeof providerDraft>;

function validLauncher(value: ProviderFields) {
  const { settings, kind } = value;

  return kind === 'deepseek-harness' ? !settings.args?.length : settings.entryPath !== null;
}

function validPermission(value: ProviderFields) {
  return value.kind === 'deepseek-harness' || value.settings.permissionMode !== 'workspace-write';
}

const launcherRule = {
  message: 'Invalid launcher settings for provider kind.',
  path: ['settings'],
};
const permissionRule = {
  message: 'Workspace write access is only supported by DeepSeek Harness.',
  path: ['settings', 'permissionMode'],
};
export const providerDraftSchema = providerDraft
  .refine(validLauncher, launcherRule)
  .refine(validPermission, permissionRule);
export const providerRecordSchema = providerDraft
  .extend({
    id: providerIdentifier,
    ...metadata,
  })
  .refine(validLauncher, launcherRule)
  .refine(validPermission, permissionRule);

export const avatars = ['whale', 'chick', 'owl', 'fox', 'frog', 'rabbit', 'panda', 'bear'] as const;
export const memberSchema = z.strictObject({
  name,
  description: text.default(''),
  avatar: z.enum(avatars),
  enabled: z.boolean(),
  sortOrder: z.int(),
  providerId,
  modelId: required,
  reasoningEffort: text.nullable().default(null),
  permissionMode: permissionModeSchema.optional(),
  instructions: required,
});

export const memberRecordSchema = memberSchema.extend({
  id: identifier.transform((value) => value as MemberId),
  providerId: providerIdentifier,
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
