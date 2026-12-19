import type { SessionBinding, SessionKey } from '../../contracts/identity.ts';

export class SessionBusyError extends Error {
  constructor() {
    super('Another Teams process is using this member session.');
    this.name = 'SessionBusyError';
  }
}

export interface SessionStore {
  exclusive<T>(key: SessionKey, run: () => Promise<T>): Promise<T>;
  find(key: SessionKey): SessionBinding | undefined;
  insert(binding: SessionBinding): void;
}
