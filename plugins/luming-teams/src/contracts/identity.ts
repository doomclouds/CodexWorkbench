import type { PermissionMode } from './configuration.ts';

declare const identity: unique symbol;

type Id<Kind extends string> = string & { readonly [identity]: Kind };

export type MemberId = Id<'member'>;
export type ProjectId = Id<'project'>;
export type ProviderId = Id<'provider'>;
export type ProviderSessionId = Id<'provider-session'>;
export type TaskId = Id<'task'>;

export interface SessionKey {
  readonly projectId: ProjectId;
  readonly memberId: MemberId;
}

export interface SessionBinding {
  readonly key: SessionKey;
  readonly providerId: ProviderId;
  readonly sessionId: ProviderSessionId;
  readonly permissionMode: PermissionMode;
}

export interface TaskRef {
  readonly key: SessionKey;
  readonly taskId: TaskId;
}
