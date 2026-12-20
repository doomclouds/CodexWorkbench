import type { PermissionMode } from './configuration.ts';

interface Access {
  permissionMode?: PermissionMode;
}

export function canWrite(provider: { kind: string; settings: Access }, member: Access) {
  return (
    provider.kind === 'deepseek-harness' &&
    provider.settings.permissionMode === 'workspace-write' &&
    member.permissionMode === 'workspace-write'
  );
}
