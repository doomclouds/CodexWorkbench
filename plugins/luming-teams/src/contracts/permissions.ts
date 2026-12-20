import type { PermissionMode } from './configuration.ts';

interface Access {
  permissionMode?: PermissionMode;
}

interface ProviderAccess {
  kind: string;
  settings: Access;
}

export function providerAllowsWorkspaceWrite(provider: ProviderAccess) {
  return (
    provider.kind === 'deepseek-harness' && provider.settings.permissionMode === 'workspace-write'
  );
}

export function canWrite(provider: ProviderAccess, member: Access) {
  return providerAllowsWorkspaceWrite(provider) && member.permissionMode === 'workspace-write';
}

export function raisesWorkspaceWrite(
  current: ProviderAccess & { enabled: boolean },
  next: ProviderAccess & { enabled: boolean },
) {
  return (
    providerAllowsWorkspaceWrite(next) &&
    (!providerAllowsWorkspaceWrite(current) || (!current.enabled && next.enabled))
  );
}
