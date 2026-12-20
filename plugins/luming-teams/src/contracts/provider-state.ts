import { z } from 'zod';
import type { ProviderOption } from './provider.ts';

const status = z.enum(['ready', 'failed', 'auth']);
const time = z.int().nonnegative().optional();
const cachedModel = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  channel: z.string().optional(),
  confirmed: z.boolean(),
  effortsAt: time,
  efforts: z.array(z.strictObject({ value: z.string(), name: z.string() })).optional(),
});

export const providerStateSchema = z.strictObject({
  status: status.optional(),
  checkedAt: time,
  lastSuccessAt: time,
  lastTaskAt: time,
  refreshedAt: time,
  completeAt: time,
  attemptedAt: time,
  models: z.array(cachedModel),
});

export type ProviderState = z.infer<typeof providerStateSchema>;
export type CachedModel = z.infer<typeof cachedModel>;
export interface DiscoverySnapshot {
  observedAt: number;
  options: readonly ProviderOption[];
}

export interface Probe {
  at: number;
  status: z.infer<typeof status>;
  discovery: boolean;
  options?: readonly ProviderOption[];
  modelId?: string;
}

const halfHour = 30 * 60 * 1000;
const day = 24 * 60 * 60 * 1000;

export function maintenanceDue(state?: ProviderState, now = Date.now()) {
  const outdated = state?.refreshedAt === undefined || now - state.refreshedAt >= day;
  if (outdated && (state?.attemptedAt === undefined || now - state.attemptedAt >= halfHour)) {
    return 'discover';
  }
  if (state?.checkedAt === undefined || now - state.checkedAt >= halfHour) {
    return 'test';
  }

  return undefined;
}
