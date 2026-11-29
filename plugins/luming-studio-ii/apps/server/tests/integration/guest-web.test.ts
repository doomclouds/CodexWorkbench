import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { expect, test } from 'vitest';
import { createGuestWeb } from '../../src/bootstrap/index.js';

type GuestWebArguments = Parameters<typeof createGuestWeb>;
type GuestWebOptions = GuestWebArguments[0] & {
  readonly pickPort?: GuestWebArguments[1];
};

const loopback = '127.0.0.1';
const loadAssets: GuestWebOptions['loadAssets'] = async () => async () => ({
  bytes: Buffer.from('Studio guest'),
  contentType: 'text/html; charset=utf-8',
});

function randomPort(minimum: number, exclusiveMaximum: number) {
  return minimum + Math.floor(Math.random() * (exclusiveMaximum - minimum));
}

function fixture({ pickPort, ...overrides }: Partial<GuestWebOptions> = {}) {
  return createGuestWeb(
    {
      loadAssets,
      lanHost: () => loopback,
      createHandler: (scope, origin) => (_request, response) => {
        response.end(JSON.stringify({ scope, origin: origin() }));
      },
      ...overrides,
    },
    pickPort,
  );
}

async function listen(server: Server, requestedPort = 0): Promise<number> {
  server.listen(requestedPort, loopback);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('The test TCP listener has no numeric port.');
  }

  return address.port;
}

async function close(server: Server) {
  if (server.listening) {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
}

function originFor(guest: ReturnType<typeof fixture>, scope: 'local' | 'lan'): URL {
  const origin = guest.origin(scope);
  if (!origin) {
    throw new Error('The guest listener did not publish its origin.');
  }

  return new URL(origin);
}

async function checkScope(origin: URL, scope: 'local' | 'lan') {
  const response = await fetch(new URL('/scope', origin));
  expect(response.ok).toBe(true);
  expect(await response.json()).toEqual({ scope, origin: origin.origin });
}

test('retries an occupied port and keeps one browser-ready listener per sharing scope', async () => {
  const occupied = createServer();
  const taken = await listen(occupied);
  const candidateRanges: [number, number][] = [];
  let assetReads = 0;
  const guest = fixture({
    pickPort(minimum, maximum) {
      candidateRanges.push([minimum, maximum]);

      return candidateRanges.length === 1 ? taken : randomPort(minimum, maximum);
    },
    loadAssets() {
      assetReads++;

      return loadAssets();
    },
  });

  try {
    await Promise.all([guest.activate('local'), guest.activate('local')]);
    const local = originFor(guest, 'local');
    expect(candidateRanges[0]).toEqual([49_152, 65_536]);
    expect(candidateRanges.length).toBeGreaterThan(1);
    expect(Number(local.port)).toBeGreaterThanOrEqual(49_152);
    expect(Number(local.port)).not.toBe(taken);
    expect(local.hostname).toBe(loopback);
    expect(assetReads).toBe(1);
    await checkScope(local, 'local');
    const invitation = new URL('/?board=test#invite=fixture', local);

    await Promise.all([guest.activate('local'), guest.activate('lan')]);
    const lan = originFor(guest, 'lan');
    expect(assetReads).toBe(2);
    expect(Number(lan.port)).toBeGreaterThanOrEqual(49_152);
    expect(lan.port).not.toBe(local.port);
    await checkScope(lan, 'lan');
    expect(guest.origin('local')).toBe(invitation.origin);
    expect(await (await fetch(invitation)).text()).toBe('Studio guest');

    await guest.close();
    expect(guest.origin('local')).toBeUndefined();
    expect(guest.origin('lan')).toBeUndefined();
    await expect(fetch(invitation)).rejects.toThrow();
  } finally {
    await guest.close();
    await close(occupied);
  }
});

test('honors the configured LAN port when it is occupied and when it becomes available', async () => {
  const occupied = createServer();
  const taken = await listen(occupied);
  const guest = fixture({
    lanPort: taken,
    pickPort() {
      throw new Error('A fixed LAN port must not pick a replacement.');
    },
  });

  try {
    await expect(guest.activate('lan')).rejects.toMatchObject({ code: 'EADDRINUSE' });
    expect(guest.origin('lan')).toBeUndefined();

    await close(occupied);
    await guest.activate('lan');
    expect(guest.origin('lan')).toBe('http://' + loopback + ':' + taken);
  } finally {
    await guest.close();
    await close(occupied);
  }
});

test('bounds repeated conflicts and permits a fresh activation after a rejected start', async () => {
  const occupied = createServer();
  const taken = await listen(occupied);
  let exhausted = true;
  let attempts = 0;
  const guest = fixture({
    pickPort(minimum, maximum) {
      attempts++;

      return exhausted ? taken : randomPort(minimum, maximum);
    },
  });

  try {
    await expect(guest.activate('local')).rejects.toMatchObject({
      cause: { code: 'EADDRINUSE' },
    });
    expect(attempts).toBe(16);
    expect(guest.origin('local')).toBeUndefined();

    exhausted = false;
    await guest.activate('local');
    await checkScope(originFor(guest, 'local'), 'local');
  } finally {
    await guest.close();
    await close(occupied);
  }
});

test('closes a listener started during shutdown without publishing an invitation origin', async () => {
  type Assets = Awaited<ReturnType<GuestWebOptions['loadAssets']>>;
  let provideAssets: (assets: Assets) => void = () => {
    throw new Error('The asset load promise did not initialize.');
  };
  const assets = new Promise<Assets>((resolve) => {
    provideAssets = resolve;
  });
  let bound: number | undefined;
  const guest = fixture({
    loadAssets: () => assets,
    pickPort(minimum, maximum) {
      bound = randomPort(minimum, maximum);

      return bound;
    },
  });
  const activating = guest.activate('local');
  const stopped = guest.close();
  const rebind = createServer();
  try {
    provideAssets(await loadAssets());
    await Promise.all([activating, stopped]);
    expect(guest.origin('local')).toBeUndefined();
    await expect(guest.activate('local')).rejects.toThrow('shutting down');
    if (bound === undefined) {
      throw new Error('The delayed listener did not attempt to bind.');
    }

    expect(await listen(rebind, bound)).toBe(bound);
  } finally {
    await stopped;
    await close(rebind);
  }
});
