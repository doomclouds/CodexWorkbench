import type { PermissionMode, ProviderConfiguration } from '../../contracts/configuration.ts';
import { providerAllowsWorkspaceWrite } from '../../contracts/permissions.ts';

const permissionNames = {
  'read-only': '只读',
  'workspace-write': '工作区可读写',
} as const;

export const permissionOptions = [
  { id: 'read-only', label: permissionNames['read-only'] },
  { id: 'workspace-write', label: permissionNames['workspace-write'] },
];

export function permissionLabel(mode?: PermissionMode) {
  return permissionNames[mode ?? 'read-only'];
}

export function allowsWorkspaceWrite(provider?: Pick<ProviderConfiguration, 'kind' | 'settings'>) {
  return Boolean(provider && providerAllowsWorkspaceWrite(provider));
}
