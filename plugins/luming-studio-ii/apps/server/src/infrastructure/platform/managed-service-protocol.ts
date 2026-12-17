import { createHash, hash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { isGuestWebFile, snapshotGuestWebAssets } from './guest-web-assets.js';

export const identityRoute = '/studio-private/runtime';
export const panelRoute = identityRoute + '/panel';
export const handoffRoute = identityRoute + '/handoff';
export const instanceHeader = 'x-studio-runtime-instance';
export const panelHeader = 'x-studio-panel-id';
export const expiresHeader = 'x-studio-panel-expires';
export const runtimeProtocol = 1;
export const instanceVariable = 'LUMING_STUDIO_II_SERVICE_INSTANCE';
export const versionVariable = 'LUMING_STUDIO_II_SERVICE_VERSION';
export const guestActivityMillis = 30_000;

export interface ServiceIdentity {
  readonly protocol: typeof runtimeProtocol;
  readonly instanceId: string;
  readonly build: string;
  readonly version: string;
  readonly actorId: string;
  readonly pid: number;
}

const instancePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const buildPattern = /^[0-9a-f]{64}$/u;
const versionPattern = /^[0-9A-Za-z.+-]{1,96}$/u;
const buildReadBatchSize = 32;

export function validInstanceId(value: unknown): value is string {
  return typeof value === 'string' && instancePattern.test(value);
}

export function validReleaseVersion(value: unknown): value is string {
  return typeof value === 'string' && versionPattern.test(value);
}

export function readIdentity(value: unknown): ServiceIdentity | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const { protocol, instanceId, build, version, actorId, pid } = value as Partial<ServiceIdentity>;
  if (protocol !== runtimeProtocol || !validInstanceId(instanceId)) {
    return undefined;
  }

  const validBuild = typeof build === 'string' && buildPattern.test(build);
  const validProcess = typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 0;
  const validRelease = typeof actorId === 'string' && validReleaseVersion(version);
  if (!validBuild || !validProcess || !validRelease) {
    return undefined;
  }

  return { protocol, instanceId, build, version, actorId, pid };
}

export function sameServiceIdentity(left: ServiceIdentity, right: ServiceIdentity): boolean {
  return (
    left.protocol === right.protocol &&
    left.instanceId === right.instanceId &&
    left.build === right.build &&
    left.version === right.version &&
    left.actorId === right.actorId &&
    left.pid === right.pid
  );
}

export async function readServiceBuild(directory: string, retainWeb = false) {
  const webDirectory = join(directory, 'web');
  if (!(await lstat(webDirectory)).isDirectory()) {
    throw new Error('The managed Studio Web root must be a regular directory.');
  }

  const web = await readdir(webDirectory, { recursive: true, withFileTypes: true });
  if (web.some((entry) => entry.isSymbolicLink())) {
    throw new Error('The managed Studio Web build must contain regular files.');
  }

  const files = [
    'app.html',
    'backend.mjs',
    'resvg.wasm',
    'server.mjs',
    'shared.mjs',
    'svg-preview-worker.mjs',
    'workbook-export-worker.mjs',
    ...web
      .filter((entry) => entry.isFile())
      .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/')),
  ].sort();
  const build = createHash('sha256');
  const html = readFile(join(directory, 'app.html'));
  const webSnapshot = new Map<string, Buffer>();
  async function readDigest(path: string) {
    const content = await (path === 'app.html' ? html : readFile(join(directory, path)));
    if (retainWeb && path.startsWith('web/')) {
      const name = path.slice('web/'.length);
      if (isGuestWebFile(name)) {
        webSnapshot.set(name, content);
      }
    }

    return { path, digest: hash('sha256', content, 'buffer') };
  }

  for (let offset = 0; offset < files.length; offset += buildReadBatchSize) {
    const batch = files.slice(offset, offset + buildReadBatchSize);
    const results = await Promise.allSettled(batch.map(readDigest));
    for (const result of results) {
      if (result.status === 'rejected') {
        throw result.reason;
      }

      build.update(result.value.path).update('\0').update(result.value.digest);
    }
  }

  return {
    build: build.digest('hex'),
    html: await html,
    guestAssets: retainWeb ? snapshotGuestWebAssets(webSnapshot) : undefined,
  };
}
