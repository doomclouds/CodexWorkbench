import type { SessionBinding, SessionKey } from '../../contracts/identity.ts';
import type { ProviderSession, SessionOpenObserver, SessionProvider } from '../ports/provider.ts';
import type { SessionStore } from '../ports/sessions.ts';

type Operation<T> = (session: ProviderSession, binding: SessionBinding) => Promise<T>;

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
  provider: SessionProvider,
  operation: Operation<T>,
  openObserver?: SessionOpenObserver,
): Promise<T> {
  const prior = store.find(key);
  if (prior && prior.providerId !== provider.id) {
    throw new Error('The member session belongs to a different provider.');
  }

  const session = await provider.open(key.projectId, prior?.sessionId, openObserver);
  await using active = { session, [Symbol.asyncDispose]: () => session.close() };
  if (prior && session.id !== prior.sessionId) {
    throw new Error('The provider resumed a different session.');
  }

  const binding = prior ?? { key, providerId: provider.id, sessionId: session.id };
  if (!prior) {
    store.insert(binding);
  }

  return await operation(active.session, binding);
}

export function withSession<T>(
  store: SessionStore,
  key: SessionKey,
  prepare: () => {
    provider: SessionProvider;
    operation: Operation<T>;
    openObserver?: SessionOpenObserver;
  },
): Promise<T> {
  return enqueue(key, () =>
    store.exclusive(key, () => {
      const { provider, operation, openObserver } = prepare();

      return execute(store, key, provider, operation, openObserver);
    }),
  );
}
