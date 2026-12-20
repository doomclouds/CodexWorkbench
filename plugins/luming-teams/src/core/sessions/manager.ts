import type { SessionBinding, SessionKey } from '../../contracts/identity.ts';
import type { ProviderSession, SessionOpenObserver, SessionProvider } from '../ports/provider.ts';
import type { ProviderEndpoint, SessionStore } from '../ports/sessions.ts';

type Operation<T> = (session: ProviderSession, binding: SessionBinding) => Promise<T>;

interface SessionOperation<T> {
  cwd: string;
  provider: SessionProvider;
  endpoint: ProviderEndpoint;
  operation: Operation<T>;
  openObserver?: SessionOpenObserver;
}

const pending = new Map<string, Promise<void>>();

async function enqueue<T>(key: SessionKey, run: () => Promise<T>): Promise<T> {
  const id = JSON.stringify([key.projectId, key.memberId]);
  const previous = pending.get(id);
  const release = Promise.withResolvers<void>();
  pending.set(id, release.promise);

  try {
    await previous;
    return await run();
  } finally {
    release.resolve();
    if (pending.get(id) === release.promise) {
      pending.delete(id);
    }
  }
}

async function execute<T>(
  store: SessionStore,
  key: SessionKey,
  { cwd, provider, endpoint, operation, openObserver }: SessionOperation<T>,
): Promise<T> {
  const prior = store.find(key);
  if (prior && prior.providerId !== provider.id) {
    throw new Error('The member session belongs to a different provider.');
  }

  const permissionMode = endpoint.permissionMode;
  const resume = prior?.permissionMode === permissionMode ? prior : undefined;
  const session = await provider.open(cwd, resume?.sessionId, openObserver);
  await using active = { session, [Symbol.asyncDispose]: () => session.close() };
  if (resume && session.id !== resume.sessionId) {
    throw new Error('The provider resumed a different session.');
  }
  if (prior && !resume && session.id === prior.sessionId) {
    throw new Error('The provider reused a session from a different permission mode.');
  }

  const binding = resume ?? { key, providerId: provider.id, sessionId: session.id, permissionMode };
  if (!prior) {
    store.insert(binding, endpoint);
  } else if (!resume) {
    store.replace(prior, binding, endpoint);
  }
  store.assertCurrent(binding, endpoint);

  return await operation(active.session, binding);
}

export function withSession<T>(
  store: SessionStore,
  key: SessionKey,
  prepare: () => SessionOperation<T>,
): Promise<T> {
  return enqueue(key, () => store.exclusive(key, () => execute(store, key, prepare())));
}
