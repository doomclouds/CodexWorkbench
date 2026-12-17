import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  createTestServiceLifecycle,
  openUnmanagedGuestWeb,
  readManagedBuild,
} from '../support/service-lifecycle.js';

const instanceId = 'fa64f410-5a82-4bd2-b992-96be2f8d526c';
const owner = 'Bearer fixture-owner';
const headers = { authorization: owner, 'x-studio-runtime-instance': instanceId };
const identity = {
  protocol: 1,
  instanceId,
  build: 'a'.repeat(64),
  version: '1.0.4',
  actorId: 'fixture-owner',
  pid: 123,
} as const;

function deferred() {
  let notify: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    notify = resolve;
  });

  return { promise, resolve: () => notify?.() };
}

async function setup() {
  const started = deferred();
  const finish = deferred();
  let now = 100;
  let shuttingDown = 0;
  const lifecycle = createTestServiceLifecycle({
    identity,
    authorizeOwner: (request) => request.headers.authorization === owner,
    requestShutdown: () => {
      shuttingDown += 1;
    },
    now: () => now,
  });
  const server = createServer((request, response) => {
    const guest = request.url === '/guest-edit';
    lifecycle
      .handle(request, response, guest, async () => {
        if (request.method === 'POST') {
          started.resolve();
          await finish.promise;
        }
        response.writeHead(204).end();
      })
      .catch((error: unknown) => {
        response.destroy(error instanceof Error ? error : new Error(String(error)));
      });
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;

  return {
    started: started.promise,
    finish: finish.resolve,
    handoff: () => fetch(origin + '/studio-private/runtime/handoff', { method: 'POST', headers }),
    request: (path: string, init?: RequestInit) => fetch(origin + path, init),
    elapse(milliseconds: number) {
      now += milliseconds;
    },
    shutdownCount: () => shuttingDown,
    async close() {
      finish.resolve();
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

test('binds backend management and private business traffic to the running instance', async () => {
  const server = await setup();
  try {
    const path = '/studio-private/runtime';
    expect((await server.request(path, { headers: { authorization: owner } })).status).toBe(401);
    expect(
      (await server.request(path, { headers: { ...headers, authorization: 'Bearer agent' } }))
        .status,
    ).toBe(401);
    const connected = await server.request(path, { headers });
    expect(connected.status).toBe(200);
    expect(await connected.json()).toEqual(identity);
    expect((await server.request('/business', { headers: { authorization: owner } })).status).toBe(
      401,
    );
    expect((await server.request('/business', { headers })).status).toBe(204);

    expect((await server.handoff()).status).toBe(202);
    expect((await server.request('/business', { headers })).status).toBe(503);
    expect((await server.handoff()).status).toBe(202);
    expect(server.shutdownCount()).toBe(1);
  } finally {
    await server.close();
  }
});

test('keeps handoff blocked until an in-flight operation settles after client cancellation', async () => {
  const server = await setup();
  const controller = new AbortController();
  try {
    const requested = server.request('/write', {
      method: 'POST',
      signal: controller.signal,
      headers,
    });
    await server.started;
    controller.abort();
    await expect(requested).rejects.toMatchObject({ name: 'AbortError' });

    const blocked = await server.handoff();
    expect(blocked.status).toBe(409);
    expect(await blocked.json()).toEqual({ panels: 0, requests: 1, recentGuest: false });
    server.finish();
    await expect.poll(async () => (await server.handoff()).status).toBe(202);
  } finally {
    await server.close();
  }
});

test('blocks handoff for a connected guest and gives recent guest activity time to resume', async () => {
  const server = await setup();
  try {
    const guest = server.request('/guest-edit', { method: 'POST' });
    await server.started;
    const active = await server.handoff();
    expect(active.status).toBe(409);
    expect(await active.json()).toEqual({ panels: 0, requests: 1, recentGuest: false });
    server.finish();
    expect((await guest).status).toBe(204);
    const grace = await server.handoff();
    expect(grace.status).toBe(409);
    expect(await grace.json()).toEqual({ panels: 0, requests: 0, recentGuest: true });
    server.elapse(30_001);
    expect((await server.handoff()).status).toBe(202);
    expect(server.shutdownCount()).toBe(1);
    expect((await server.request('/guest-edit')).status).toBe(503);
  } finally {
    await server.close();
  }
});

test('includes the shared server module in both build identities and keeps it private', async () => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'studio-managed-build-'));
  try {
    await mkdir(join(directory, 'web', 'assets'), { recursive: true });
    for (const name of [
      'server.mjs',
      'backend.mjs',
      'svg-preview-worker.mjs',
      'workbook-export-worker.mjs',
      'app.html',
      'resvg.wasm',
      'web/index.html',
      ...Array.from({ length: 40 }, (_, index) => 'web/assets/file-' + index + '.js'),
    ]) {
      await writeFile(join(directory, name), name);
    }

    const shared = join(directory, 'shared.mjs');
    await writeFile(shared, 'export const value = 1;');
    const original = await readManagedBuild(directory);
    const serialBuild = 'de21227895302bf2302c9cf6448b6692924e2738312944f9857812b5ad360e39';
    expect(original.build).toBe(serialBuild);
    expect(original.html.toString()).toBe('app.html');
    await writeFile(join(directory, 'unrelated.mjs'), 'unused');
    const backend = await readManagedBuild(directory, true);
    expect(backend.build).toBe(original.build);
    assert.ok(backend.guestAssets);
    expect(await backend.guestAssets('/shared.mjs')).toBeUndefined();
    expect(await backend.guestAssets('/workbook-export-worker.mjs')).toBeUndefined();
    const script = await backend.guestAssets('/assets/file-9.js');
    expect(Buffer.from(script?.bytes ?? []).toString()).toBe('web/assets/file-9.js');

    await writeFile(shared, 'export const value = 2;');
    const updated = await readManagedBuild(directory);
    expect(updated.build).not.toBe(original.build);
    expect((await readManagedBuild(directory, true)).build).toBe(updated.build);

    await rm(shared);
    await expect(readManagedBuild(directory)).rejects.toMatchObject({
      code: 'ENOENT',
      path: shared,
    });
    const app = join(directory, 'app.html');
    await rm(app);
    await expect(readManagedBuild(directory)).rejects.toMatchObject({ code: 'ENOENT', path: app });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('continues to serve refreshed Web assets from disk when running unmanaged', async () => {
  const directory = await mkdtemp(join(await realpath(tmpdir()), 'studio-unmanaged-web-'));
  try {
    const index = join(directory, 'index.html');
    const assets = join(directory, 'assets');
    await mkdir(assets);
    await writeFile(index, '<html>initial</html>');
    const read = await openUnmanagedGuestWeb(directory);
    const original = await read('/');
    expect(Buffer.from(original?.bytes ?? []).toString()).toContain('initial');
    expect(await read('/assets/updated.js')).toBeUndefined();

    await writeFile(index, '<html>updated</html>');
    await writeFile(join(assets, 'updated.js'), 'export const updated = true;');
    const next = await read('/');
    const script = await read('/assets/updated.js');
    expect(Buffer.from(next?.bytes ?? []).toString()).toContain('updated');
    expect(script?.contentType).toBe('text/javascript; charset=utf-8');
    expect(Buffer.from(script?.bytes ?? []).toString()).toBe('export const updated = true;');
    expect(await read('/assets/../index.html')).toBeUndefined();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
