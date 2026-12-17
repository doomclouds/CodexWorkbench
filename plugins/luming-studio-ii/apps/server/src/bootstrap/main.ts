import { timingSafeEqual } from 'node:crypto';
import { networkInterfaces, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import {
  createServiceLifecycle,
  instanceVariable,
  loadGuestWebAssets,
  readIdentity,
  readServiceBuild,
  runtimeProtocol,
  versionVariable,
} from '../infrastructure/platform/index.js';
import { createGuestWeb, createWhiteboardServer } from './index.js';

const authPrefix = 'Bearer ';
const databaseVariable = 'LUMING_STUDIO_II_DB';
const actorVariable = 'LUMING_STUDIO_II_ACTOR';
const tokenVariable = 'LUMING_STUDIO_II_TOKEN';
const agentTokenVariable = 'LUMING_STUDIO_II_AGENT_TOKEN';
const portVariable = 'LUMING_STUDIO_II_PORT';
const webRootVariable = 'LUMING_STUDIO_II_WEB_ROOT';
const lanHostVariable = 'LUMING_STUDIO_II_LAN_HOST';
const lanPortVariable = 'LUMING_STUDIO_II_LAN_PORT';
const privateAddress = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/u;

function readSetting(name: string) {
  const value = process.env[name];
  if (!value?.trim()) {
    throw new Error('Set ' + name + ' before starting the whiteboard service.');
  }

  return value;
}

function lanHost() {
  const configured = process.env[lanHostVariable];
  if (configured) {
    return configured;
  }

  const addresses = Object.values(networkInterfaces()).flatMap((entries) => entries ?? []);
  const available = addresses.find(
    ({ internal, family, address }) =>
      family === 'IPv4' && !internal && privateAddress.test(address),
  );

  if (!available) {
    throw Object.assign(new Error('No local network address is available for Studio sharing.'), {
      code: 'EADDRNOTAVAIL',
    });
  }

  return available.address;
}

const actorId = readSetting(actorVariable);
const token = Buffer.from(readSetting(tokenVariable), 'utf8');
const agentSecret = process.env[agentTokenVariable]?.trim();
const agentToken = agentSecret ? Buffer.from(agentSecret, 'utf8') : undefined;

function matchesToken(supplied: Uint8Array, expected: Uint8Array | undefined) {
  return (
    expected !== undefined &&
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  );
}

function suppliedToken(value: string | undefined) {
  if (value?.startsWith(authPrefix)) {
    return Buffer.from(value.slice(authPrefix.length), 'utf8');
  }
}

function agentAuthor(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && /^agent-[A-Za-z0-9_-]{1,128}$/u.test(value)
    ? value
    : undefined;
}

if (matchesToken(token, agentToken)) {
  throw new Error('Studio App and Agent credentials must be distinct.');
}

async function managedRuntime() {
  const instanceId = process.env[instanceVariable];
  const version = process.env[versionVariable];
  if (instanceId === undefined && version === undefined) {
    return undefined;
  }

  const { build, guestAssets } = await readServiceBuild(
    fileURLToPath(new URL('.', import.meta.url)),
    true,
  );
  const identity = readIdentity({
    protocol: runtimeProtocol,
    instanceId,
    version,
    build,
    actorId,
    pid: process.pid,
  });

  if (!identity || !guestAssets) {
    throw new Error('Invalid managed Studio service identity.');
  }

  return { identity, guestAssets };
}

function reportFailure(error: unknown) {
  const name = error instanceof Error ? error.name : 'UnknownError';
  process.stderr.write('Whiteboard request failed (' + name + ').\n');
}

function readOwnerDisplayName() {
  try {
    return userInfo().username;
  } catch (error) {
    reportFailure(error);
    return undefined;
  }
}

const managed = await managedRuntime();
const lifecycle =
  managed &&
  createServiceLifecycle({
    identity: managed.identity,
    authorizeOwner(request) {
      const supplied = suppliedToken(request.headers.authorization);

      return supplied !== undefined && matchesToken(supplied, token);
    },
    requestShutdown: handleShutdown,
    now: Date.now,
  });
let shuttingDown: Promise<void> | undefined;

const guestWeb = createGuestWeb({
  loadAssets() {
    if (managed) {
      return Promise.resolve(managed.guestAssets);
    }

    return loadGuestWebAssets(
      process.env[webRootVariable] ??
        fileURLToPath(new URL('../../../web/dist/app/', import.meta.url)),
    );
  },
  lanHost,
  lanPort: Number(process.env[lanPortVariable] ?? '0'),
  bindings: {
    read: (scope) => runtime.sharingListenerBindings.read(scope),
    write: (scope, binding) => runtime.sharingListenerBindings.write(scope, binding),
  },
  createHandler: (scope, origin) => runtime.createGuestHandler({ scope, origin }),
  onError: reportFailure,
});
const databasePath = readSetting(databaseVariable);
const runtime: ReturnType<typeof createWhiteboardServer> = createWhiteboardServer({
  databasePath,
  workbookExportWorker: new URL(
    import.meta.url.endsWith('.mjs')
      ? './workbook-export-worker.mjs'
      : './workbook-export-worker.js',
    import.meta.url,
  ),
  svgPreviews:
    databasePath === ':memory:'
      ? undefined
      : {
          directory: join(dirname(databasePath), 'svg-display-cache'),
          worker: new URL('./svg-preview-worker.mjs', import.meta.url),
        },
  serviceLifecycle: lifecycle?.handle,
  resolveActor(request) {
    const supplied = suppliedToken(request.headers.authorization);
    if (!supplied) {
      return undefined;
    }
    if (matchesToken(supplied, token)) {
      return { id: actorId, kind: 'human' as const };
    }
    if (matchesToken(supplied, agentToken)) {
      return {
        id: actorId,
        kind: 'agent' as const,
        feedbackAuthorId: agentAuthor(request.headers['x-studio-feedback-agent-id']),
        creationAuthorId: agentAuthor(request.headers['x-studio-agent-creator-id']),
      };
    }

    return undefined;
  },
  onError: reportFailure,
  sharing: {
    inviteOrigin: guestWeb.origin,
    activateScope: guestWeb.activate,
    listenerFailure: guestWeb.failure,
    ownerDisplayName: readOwnerDisplayName(),
  },
});

try {
  const address = await runtime.listen(Number(process.env[portVariable] ?? '0'));
  await Promise.all(
    runtime.activeSharingScopes().map((scope) => guestWeb.activate(scope).catch(reportFailure)),
  );
  process.stdout.write(address.origin + '\n');
} catch (error) {
  await runtime.close();
  throw error;
}

async function shutdown() {
  lifecycle?.stopAcceptingRequests();
  try {
    await guestWeb.close();
  } catch (error) {
    reportFailure(error);
    process.exitCode = 1;
  }

  await runtime.close();
}

function handleShutdown() {
  shuttingDown ??= shutdown().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write('Could not stop the whiteboard service. ' + message + '\n');
    process.exitCode = 1;
  });
}

process.once('SIGINT', handleShutdown);
process.once('SIGTERM', handleShutdown);
