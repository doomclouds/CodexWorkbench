import type { SessionBinding, SessionKey } from '../../contracts/identity.ts';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';

export class SessionBusyError extends Error {
  constructor() {
    super('Another Teams process is using this member session.');
    this.name = 'SessionBusyError';
  }
}

export interface ProviderEndpoint {
  readonly kind: ProviderConfiguration['kind'];
  readonly entryPath: string | null;
  readonly args?: readonly string[];
}

export interface SessionStore {
  exclusive<T>(key: SessionKey, run: () => Promise<T>): Promise<T>;
  find(key: SessionKey): SessionBinding | undefined;
  insert(binding: SessionBinding, endpoint: ProviderEndpoint): void;
}
