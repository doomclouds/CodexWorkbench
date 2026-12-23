import { z } from 'zod';
import { providerStateSchema } from './provider-state.ts';
import { timelineEventSchema } from './card.ts';
import { taskMessageSchema } from './communication.ts';
import {
  memberRecordSchema,
  memberSchema,
  providerDraftSchema,
  providerRecordSchema,
  providerSchema,
} from './configuration.ts';
import { delivery, phases, statuses, taskRequestSchema, taskReview } from './task.ts';

const id = z.string().min(1);
export const emptyInput = z.strictObject({});
const count = z.int().nonnegative();
const revision = z.int().positive();
const references = z.strictObject({ bindings: count, tasks: count });
const managedMember = memberRecordSchema.extend({
  modelName: id.optional(),
  references,
});
const managedProvider = providerRecordSchema.safeExtend({
  service: providerStateSchema.optional(),
  references: references.extend({ members: count }),
});
export const catalogSchema = z.strictObject({
  members: z.array(managedMember),
  providers: z.array(managedProvider),
  projectName: id.nullable(),
});

export type Catalog = z.infer<typeof catalogSchema>;
export type ManagedMember = z.infer<typeof managedMember>;
export type ManagedProvider = z.infer<typeof managedProvider>;

export const diagnosticsSchema = z.strictObject({
  protocolVersion: count,
  canResume: z.boolean(),
  canClose: z.boolean(),
});
export const credentialResultSchema = z.strictObject({
  status: z.enum(['current', 'changed', 'cancelled']),
  configured: z.boolean(),
  canManage: z.boolean(),
  reason: z.string().optional(),
});

export type CredentialResult = z.infer<typeof credentialResultSchema>;

const optionsSchema = z.array(
  z.strictObject({
    id,
    currentValue: z.string(),
    choices: z.array(
      z.strictObject({ value: z.string(), name: z.string(), group: z.string().optional() }),
    ),
  }),
);

export const discoverySchema = z.strictObject({ observedAt: count, options: optionsSchema });

const summary = z.strictObject({
  id,
  status: z.enum(statuses),
  phase: z.enum(phases),
  revision: count,
  progressMessage: z.string(),
  createdAt: count,
  updatedAt: count,
});
export const historyDetailSchema = summary.extend({
  request: taskRequestSchema,
  events: z.array(timelineEventSchema),
  messages: z.array(taskMessageSchema).optional(),
  memberName: id.optional(),
  modelId: id.optional(),
  modelName: id.optional(),
  reasoningEffort: z.string().optional(),
  delivery: delivery.nullable(),
  review: taskReview.nullable(),
  stopReason: z.string().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  partialOutput: z.string().nullable(),
  startedAt: count.nullable(),
  dispatchStartedAt: count.nullable(),
  submittedAt: count.nullable(),
  reviewedAt: count.nullable(),
  cancelRequestedAt: count.nullable(),
  finishedAt: count.nullable(),
});

export type HistoryDetail = z.infer<typeof historyDetailSchema>;

export const memberTarget = z.strictObject({ memberId: z.uuid(), expectedRevision: revision });
export const providerTarget = z.strictObject({ providerId: id, expectedRevision: revision });
const memberChanges = memberSchema
  .extend({
    description: memberSchema.shape.description.unwrap(),
    reasoningEffort: memberSchema.shape.reasoningEffort.unwrap(),
  })
  .partial();
const changed = (patch: object) => Object.keys(patch).length > 0;
export const memberUpdate = memberTarget.extend({ changes: memberChanges.refine(changed) });
export const providerUpdate = providerTarget.extend({
  changes: providerSchema.partial().refine(changed),
});

const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('catalog') }),
  z.strictObject({ action: z.literal('createMember'), input: memberSchema }),
  memberUpdate.extend({ action: z.literal('updateMember') }),
  memberTarget.extend({ action: z.literal('deleteMember') }),
  memberTarget.extend({ action: z.literal('moveMember'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ action: z.literal('createProvider'), input: providerDraftSchema }),
  providerUpdate.extend({ action: z.literal('updateProvider') }),
  providerTarget.extend({ action: z.literal('deleteProvider') }),
  providerTarget.extend({ action: z.literal('maintainProvider') }),
  providerTarget.extend({ action: z.literal('providerCredentialStatus') }),
  providerTarget.extend({ action: z.literal('setProviderCredential') }),
  providerTarget.extend({ action: z.literal('deleteProviderCredential') }),
  z.strictObject({
    action: z.literal('testConnection'),
    providerId: id,
    expectedRevision: revision,
  }),
  z.strictObject({
    action: z.literal('discoverOptions'),
    providerId: id,
    expectedRevision: revision,
    modelId: id.optional(),
  }),
  z.strictObject({
    action: z.literal('groups'),
    limit: revision.max(50),
    groupId: id.optional(),
    query: z.string().optional(),
    status: z.enum(statuses).optional(),
    after: z.strictObject({ createdAt: count, id }).optional(),
  }),
  z.strictObject({ action: z.literal('detail'), taskId: z.uuid() }),
]);
export const adminInput = z.strictObject({ adminToken: z.uuid(), command });

export type AdminCommand = z.input<typeof command>;
export type ParsedCommand = z.output<typeof command>;
