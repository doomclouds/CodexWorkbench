import { afterEach, beforeEach } from 'vitest';
import { createWhiteboardServer } from '../../src/bootstrap/index.js';
import { actorHeader } from '../support/whiteboard-client.js';
import { createTemporaryDatabase, seedWhiteboardDatabase } from '../support/whiteboard-database.js';

const listenAttempts = 6;
const probeTimeout = 3_000;

function isBlockedFetchPort(error: unknown): boolean {
  const cause = error instanceof Error ? error.cause : undefined;

  return cause instanceof Error && cause.message === 'bad port';
}

type ResolveTestActor = Parameters<typeof createWhiteboardServer>[0]['resolveActor'];

export async function openWhiteboardTestServer(
  options: Parameters<typeof createWhiteboardServer>[0],
) {
  let lastError: unknown;
  for (let count = 0; count < listenAttempts; count++) {
    const runtime = createWhiteboardServer(options);
    try {
      const address = await runtime.listen();
      await fetch(address, { method: 'HEAD', signal: AbortSignal.timeout(probeTimeout) });

      return { runtime, address };
    } catch (error) {
      await runtime.close();
      if (!isBlockedFetchPort(error)) {
        throw error;
      }

      lastError = error;
    }
  }

  throw new Error('No test listener accepted a Fetch request.', { cause: lastError });
}

function resolveTestActor(request: Parameters<ResolveTestActor>[0]) {
  const actorId = request.headers[actorHeader];

  return typeof actorId === 'string' ? { id: actorId } : undefined;
}

export function useWhiteboardTestServer(
  resolveActor: ResolveTestActor = resolveTestActor,
  seedDatabase = seedWhiteboardDatabase,
) {
  let database: ReturnType<typeof createTemporaryDatabase> | undefined;
  let server: ReturnType<typeof createWhiteboardServer> | undefined;
  let address: URL | undefined;
  let errors: unknown[];

  async function start() {
    if (!database) {
      throw new Error('The test database has not been created');
    }

    const opened = await openWhiteboardTestServer({
      databasePath: database.path,
      resolveActor,
      onError(error) {
        errors.push(error);
      },
    });
    server = opened.runtime;
    address = opened.address;
  }

  beforeEach(async () => {
    database = createTemporaryDatabase();
    errors = [];
    seedDatabase(database.path);
    await start();
  });

  afterEach(async () => {
    try {
      await server?.close();
    } finally {
      database?.dispose();
      database = undefined;
      server = undefined;
      address = undefined;
    }
  });

  return {
    get address() {
      if (!address) {
        throw new Error('The test server has not started');
      }

      return address;
    },
    get databasePath() {
      if (!database) {
        throw new Error('The test database has not been created');
      }

      return database.path;
    },
    get errors() {
      return errors;
    },
    async restart() {
      await server?.close();
      server = undefined;
      address = undefined;
      await start();
    },
  };
}
