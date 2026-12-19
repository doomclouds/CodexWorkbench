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

  const session = await provider.open(cwd, prior?.sessionId, openObserver);
  await using active = { session, [Symbol.asyncDispose]: () => session.close() };
  if (prior && session.id !== prior.sessionId) {
    throw new Error('The provider resumed a different session.');
  }

  const binding = prior ?? { key, providerId: provider.id, sessionId: session.id };
  if (!prior) {
    store.insert(binding, endpoint);
  }

  return await operation(active.session, binding);
}

export function withSession<T>(
  store: SessionStore,
  key: SessionKey,
  prepare: () => SessionOperation<T>,
): Promise<T> {
  return enqueue(key, () => store.exclusive(key, () => execute(store, key, prepare())));
}
