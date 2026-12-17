import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline';
import lockfile from 'proper-lockfile';
import {
  expiresHeader,
  handoffRoute,
  identityRoute,
  instanceHeader,
  instanceVariable,
  panelHeader,
  panelRoute,
  readIdentity,
  readServiceBuild,
  runtimeProtocol,
  sameServiceIdentity,
  type ServiceIdentity,
  validReleaseVersion,
  versionVariable,
} from './managed-service-protocol.js';

interface RuntimeOptions {
  readonly runtimeDirectory: string;
  readonly dataRoot: string;
  readonly actorId: string;
  readonly unavailable: (message: string, cause?: unknown) => Error;
  readonly reportFailure: (error: unknown) => void;
}

interface RuntimeBuild {
  readonly version: string;
  readonly build: string;
}

interface LocalService {
  readonly origin: string;
  readonly token: string;
  readonly agentToken: string;
  readonly pid: number;
  readonly actorId: string;
  readonly version: string;
  readonly identity?: ServiceIdentity;
  readonly superseded: readonly string[];
}

type ManagedService = LocalService & { readonly identity: ServiceIdentity };

interface RuntimeRequest {
  readonly route: string;
  readonly method: 'GET' | 'POST';
  readonly mediaType?: string;
  readonly commandId?: string;
  readonly assetRange?: {
    readonly start: number;
    readonly length: number;
    readonly expectedRevision?: string;
  };
  readonly body?: Uint8Array | Blob;
}

const readyTimeoutMillis = 15_000;
const requestTimeoutMillis = 90_000;
const managementTimeoutMillis = 3_000;
const handoffTimeoutMillis = 8_000;
const privateToken = /^[A-Za-z0-9_-]{43}$/u;
const loopbackOrigin = /^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/u;
const releaseKeyPattern = /^[0-9A-Za-z.+-]{1,96}:[0-9a-f]{64}$/u;
const suggestionAgentRoute = '/luming.studio.v1.BoardSuggestionService/SubmitBoardSuggestion';
const choiceAgentRoute = '/luming.studio.v1.BoardSuggestionService/ChooseAgentBoardSuggestion';
const activityAgentRoute = '/luming.studio.v1.BoardRoomService/ChangeAgentActivity';
const createBoardRoute = '/luming.studio.v1.BoardCatalogService/CreateBoard';
const writeAgentRoute = '/luming.studio.v1.BoardAgentWriteService/ApplyAgentBoardEdit';
const receiptAgentRoute = '/luming.studio.v1.BoardAgentWriteService/GetAgentBoardEditReceipt';
const agentFeedbackRoutes = new Set(
  ['ListThreads', 'GetThread', 'ApplyFeedback', 'GetFeedbackReceipt'].map(
    (method) => '/luming.studio.v1.FeedbackService/' + method,
  ),
);

function systemCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !('code' in error)) {
    return undefined;
  }

  return typeof error.code === 'string' ? error.code : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function validateOrigin(value: unknown): string {
  if (typeof value !== 'string' || !loopbackOrigin.test(value)) {
    throw new Error('Studio must listen on a private loopback port.');
  }

  const parsed = new URL(value);
  if (parsed.origin !== value) {
    throw new Error('Invalid Studio loopback service address.');
  }

  return value;
}

function readVersion(value: unknown): string {
  if (!isRecord(value) || value.name !== 'luming-studio-ii') {
    throw new Error('The Studio runtime plugin manifest is missing or incompatible.');
  }
  if (!validReleaseVersion(value.version)) {
    throw new Error('The Studio plugin manifest has no valid version.');
  }

  return value.version;
}

function releaseKey(release: RuntimeBuild) {
  return release.version + ':' + release.build;
}

function readSuperseded(value: unknown): readonly string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error('Invalid Studio service build history.');
  }

  return value.map((key: unknown) => {
    if (typeof key !== 'string' || !releaseKeyPattern.test(key)) {
      throw new Error('Invalid Studio service build history.');
    }

    return key;
  });
}

function supersededBuilds(existing: LocalService | undefined, release: RuntimeBuild) {
  const keys = new Set(existing?.superseded);
  const running = existing?.identity;
  if (running) {
    keys.add(releaseKey(running));
  }
  keys.delete(releaseKey(release));

  return [...keys];
}

async function readService(path: string): Promise<LocalService | undefined> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, 'utf8')) as unknown;
  } catch (error) {
    if (systemCode(error) === 'ENOENT') {
      return undefined;
    }

    throw error;
  }
  if (!isRecord(value)) {
    throw new Error('Invalid Studio service record.');
  }

  const { token, agentToken, pid, actorId, version } = value;
  const validProcess = typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 0;
  const validIdentity = typeof actorId === 'string' && validReleaseVersion(version);
  if (!validProcess || !validIdentity || typeof token !== 'string') {
    throw new Error('Invalid Studio service record.');
  }
  if (!privateToken.test(token) || typeof agentToken !== 'string') {
    throw new Error('Invalid Studio service credential.');
  }
  if (!privateToken.test(agentToken) || agentToken === token) {
    throw new Error('Invalid Studio service credential.');
  }

  return {
    origin: validateOrigin(value.origin),
    token,
    agentToken,
    pid,
    actorId,
    version,
    identity: readIdentity(value),
    superseded: readSuperseded(value.superseded),
  };
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);

    return true;
  } catch (error) {
    if (systemCode(error) === 'ESRCH') {
      return false;
    }
    if (systemCode(error) === 'EPERM') {
      return true;
    }

    throw error;
  }
}

function managementRequest(
  service: ManagedService,
  route: string,
  method: 'GET' | 'POST' | 'DELETE',
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(managementTimeoutMillis);
  return fetch(new URL(route, service.origin), {
    method,
    headers: {
      ...headers,
      authorization: 'Bearer ' + service.token,
      [instanceHeader]: service.identity.instanceId,
    },
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
}

async function verifyService(service: ManagedService) {
  const response = await managementRequest(service, identityRoute, 'GET');
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('The Studio service did not authenticate its instance.');
  }

  const actual = readIdentity(await response.json());
  if (!actual || !sameServiceIdentity(actual, service.identity)) {
    throw new Error('The Studio service identity did not match its service record.');
  }
}

function handoffBlockers(value: unknown) {
  if (!isRecord(value)) {
    return '';
  }

  const descriptions = [];
  if (typeof value.panels === 'number' && Number.isSafeInteger(value.panels) && value.panels > 0) {
    descriptions.push('有打开的 Studio 面板');
  }
  if (
    typeof value.requests === 'number' &&
    Number.isSafeInteger(value.requests) &&
    value.requests > 0
  ) {
    descriptions.push('有正在处理的请求');
  }
  if (value.recentGuest === true) {
    descriptions.push('最近有访客活动');
  }

  return descriptions.join('、');
}

async function requestHandoff(service: ManagedService, unavailable: RuntimeOptions['unavailable']) {
  let response: Response;
  try {
    response = await managementRequest(service, handoffRoute, 'POST');
  } catch (cause) {
    throw unavailable('无法联系现有 Studio 后台进行交接，请重试。', cause);
  }
  if (response.status === 409) {
    const detail = handoffBlockers(await response.json());
    throw unavailable(
      detail
        ? '现有 Studio 后台' + detail + '。关闭相关面板或等待协作结束后再重试。'
        : '现有 Studio 后台仍在使用。等待协作结束后再重试。',
    );
  }

  await response.body?.cancel();
  if (response.status !== 202) {
    throw unavailable('现有 Studio 后台未接受交接，请重试。');
  }

  const until = Date.now() + handoffTimeoutMillis;
  while (isAlive(service.pid) && Date.now() < until) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  if (isAlive(service.pid)) {
    throw unavailable('现有 Studio 后台正在退出，请稍后重新连接。');
  }
}

async function releaseFile(path: string) {
  try {
    await unlink(path);
  } catch (error) {
    if (systemCode(error) !== 'ENOENT') {
      throw error;
    }
  }
}

async function writeService(path: string, record: LocalService) {
  const temp = path + '.' + randomUUID();
  try {
    const { identity, ...connection } = record;
    await writeFile(temp, JSON.stringify({ ...connection, ...identity }), {
      flag: 'wx',
      mode: 0o600,
    });
    await rename(temp, path);
  } finally {
    await releaseFile(temp);
  }
}

function waitForOrigin(child: ChildProcess): Promise<string> {
  const output = child.stdout;
  if (!output) {
    throw new Error('Studio background service has no readiness channel.');
  }

  const reader = createInterface({ input: output });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      finish();
      reject(new Error('Studio background service did not become ready.'));
    }, readyTimeoutMillis);

    function finish() {
      clearTimeout(timer);
      child.off('error', handleError);
      child.off('exit', handleExit);
      reader.off('line', handleLine);
      reader.close();
    }

    function handleError(error: Error) {
      finish();
      reject(error);
    }

    function handleExit() {
      finish();
      reject(new Error('Studio background service exited before listening.'));
    }

    function handleLine(line: string) {
      finish();
      try {
        resolve(validateOrigin(line));
      } catch (error) {
        reject(error);
      }
    }

    child.once('error', handleError);
    child.once('exit', handleExit);
    reader.once('line', handleLine);
  });
}

async function startBackend(
  options: RuntimeOptions,
  release: RuntimeBuild,
  superseded: readonly string[],
  servicePath: string,
  log: number,
) {
  const { dataRoot, runtimeDirectory, actorId } = options;
  const token = randomBytes(32).toString('base64url');
  const agentToken = randomBytes(32).toString('base64url');
  const instanceId = randomUUID();
  const child = spawn(process.execPath, [join(runtimeDirectory, 'backend.mjs')], {
    cwd: runtimeDirectory,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', log],
    env: {
      ...process.env,
      LUMING_STUDIO_II_DB: join(dataRoot, 'studio.sqlite'),
      LUMING_STUDIO_II_ACTOR: actorId,
      LUMING_STUDIO_II_TOKEN: token,
      LUMING_STUDIO_II_AGENT_TOKEN: agentToken,
      LUMING_STUDIO_II_PORT: '0',
      LUMING_STUDIO_II_WEB_ROOT: join(runtimeDirectory, 'web'),
      [instanceVariable]: instanceId,
      [versionVariable]: release.version,
    },
  });

  try {
    const origin = await waitForOrigin(child);
    if (child.pid === undefined) {
      throw new Error('Studio background service has no process identity.');
    }

    const identity = {
      ...release,
      protocol: runtimeProtocol,
      instanceId,
      pid: child.pid,
      actorId,
    } as const;
    const record = { origin, token, agentToken, ...identity, identity, superseded };
    await verifyService(record);
    await writeService(servicePath, record);

    return record;
  } catch (error) {
    child.kill();
    throw error;
  } finally {
    child.stdout?.destroy();
    child.unref();
  }
}

async function launch(
  options: RuntimeOptions,
  release: RuntimeBuild,
  superseded: readonly string[],
  servicePath: string,
) {
  const log = await open(join(options.dataRoot, 'backend.log'), 'a', 0o600);
  try {
    return await startBackend(options, release, superseded, servicePath, log.fd);
  } finally {
    await log.close();
  }
}

async function acquireService(
  options: RuntimeOptions,
  release: RuntimeBuild,
  allowHandoff: boolean,
): Promise<ManagedService> {
  const { dataRoot, actorId, unavailable } = options;
  const state = join(dataRoot, 'service.json');
  const unlock = await lockfile.lock(dataRoot, {
    realpath: false,
    lockfilePath: join(dataRoot, 'service-start.lock'),
    retries: { retries: 185, factor: 1, minTimeout: 150, maxTimeout: 150 },
  });

  try {
    const existing = await readService(state).catch((cause: unknown) => {
      throw unavailable('无法读取 Studio 后台状态，无法确认该数据目录是否已在使用。', cause);
    });

    if (existing && isAlive(existing.pid)) {
      if (existing.actorId !== actorId) {
        throw unavailable('此数据目录正在由另一个 Studio 身份使用。');
      }
      if (!existing.identity) {
        throw unavailable(
          '此数据目录中的旧版 Studio 后台不支持安全交接。保存并关闭协作后，退出旧后台再重试。',
        );
      }

      const managed = { ...existing, identity: existing.identity };
      try {
        await verifyService(managed);
      } catch (cause) {
        throw unavailable('无法核实现有 Studio 后台的运行身份。请检查该后台后重试。', cause);
      }
      if (existing.version === release.version && existing.identity.build === release.build) {
        return managed;
      }
      if (!allowHandoff || existing.superseded.includes(releaseKey(release))) {
        throw unavailable('Studio 后台已切换到另一构建，请重新打开 Studio 插件。');
      }

      await requestHandoff(managed, unavailable);
    }

    return await launch(options, release, supersededBuilds(existing, release), state);
  } finally {
    await unlock();
  }
}

export async function loadMcpRuntime(input: RuntimeOptions) {
  await mkdir(input.dataRoot, { recursive: true, mode: 0o700 });
  const options = { ...input, dataRoot: await realpath(input.dataRoot) };
  const [manifest, { build, html }] = await Promise.all([
    readFile(join(options.runtimeDirectory, '..', 'plugin.json'), 'utf8'),
    readServiceBuild(options.runtimeDirectory),
  ]);
  const pluginVersion = readVersion(JSON.parse(manifest) as unknown);
  let pending: Promise<ManagedService> | undefined;
  let acquired = false;
  const panelLeases = new Map<string, Promise<ManagedService | undefined>>();

  function localService() {
    pending ??= acquireService(options, { version: pluginVersion, build }, !acquired).then(
      (service) => {
        acquired = true;
        return service;
      },
    );

    return pending;
  }

  function invalidate(acquisition: Promise<ManagedService>) {
    if (pending === acquisition) {
      pending = undefined;
    }
  }

  async function openPanelSession(id: string, expiresAtMillis: number, signal: AbortSignal) {
    signal.throwIfAborted();
    const acquisition = localService();
    let service: ManagedService | undefined;
    const registering = async () => {
      service = await acquisition;
      signal.throwIfAborted();
      const response = await managementRequest(
        service,
        panelRoute,
        'POST',
        {
          [panelHeader]: id,
          [expiresHeader]: String(expiresAtMillis),
        },
        signal,
      );
      await response.body?.cancel();
      if (response.status !== 204) {
        throw options.unavailable('无法打开 Studio 面板。后台正在切换，请重试。');
      }
    };
    const registration = registering();
    panelLeases.set(
      id,
      registration.then(
        () => service,
        (error: unknown) => {
          if (service && error !== signal.reason) {
            options.reportFailure(error);
          }

          return service;
        },
      ),
    );

    try {
      await registration;
    } catch (error) {
      if (!signal.aborted || error !== signal.reason) {
        invalidate(acquisition);
      }
      throw error;
    }
  }

  async function closePanelSession(id: string) {
    const lease = panelLeases.get(id);
    panelLeases.delete(id);
    const service = await lease;
    if (!service) {
      return;
    }

    try {
      const response = await managementRequest(service, panelRoute, 'DELETE', {
        [panelHeader]: id,
      });
      await response.body?.cancel();
    } catch (error) {
      options.reportFailure(error);
    }
  }

  async function forward(
    request: RuntimeRequest,
    signal: AbortSignal,
    role: 'owner' | 'agent',
    author?: { readonly purpose: 'feedback' | 'boardCreation'; readonly id: string },
  ) {
    signal.throwIfAborted();
    const acquisition = localService();
    try {
      const service = await acquisition;
      signal.throwIfAborted();
      const endpoint = new URL(request.route, service.origin);
      if (endpoint.origin !== service.origin) {
        throw new Error('Invalid Studio loopback operation.');
      }

      const credential = role === 'agent' ? service.agentToken : service.token;
      const headers = new Headers({
        authorization: 'Bearer ' + credential,
        [instanceHeader]: service.identity.instanceId,
      });

      if (request.mediaType) {
        headers.set('content-type', request.mediaType);
      }
      if (request.commandId) {
        headers.set('x-studio-command-id', request.commandId);
      }
      if (request.assetRange && request.method === 'GET' && role === 'owner') {
        const { start, length, expectedRevision } = request.assetRange;
        headers.set('x-studio-asset-range', 'bytes=' + start + '-' + (start + length - 1));
        if (expectedRevision !== undefined) {
          headers.set('x-studio-asset-revision', expectedRevision);
        }
      }
      if (author) {
        const header =
          author.purpose === 'feedback'
            ? 'x-studio-feedback-agent-id'
            : 'x-studio-agent-creator-id';
        headers.set(header, author.id);
      }

      const response = await fetch(endpoint, {
        method: request.method,
        headers,
        body: request.body instanceof Uint8Array ? new Uint8Array(request.body) : request.body,
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMillis)]),
      });

      if (response.status === 401) {
        invalidate(acquisition);
      }

      return response;
    } catch (error) {
      if (!signal.aborted || error !== signal.reason) {
        invalidate(acquisition);
      }
      throw error;
    }
  }

  function forwardAgent(route: string, body: Uint8Array, signal: AbortSignal) {
    return forward(
      { route, method: 'POST', mediaType: 'application/protobuf', body },
      signal,
      'agent',
    );
  }

  return {
    html,
    pluginVersion,
    supportsAssetRevision: true,
    openPanelSession,
    closePanelSession,
    dispatch: (request: RuntimeRequest, signal: AbortSignal) => forward(request, signal, 'owner'),
    dispatchAgentSuggestion: (body: Uint8Array, signal: AbortSignal) =>
      forwardAgent(suggestionAgentRoute, body, signal),
    dispatchAgentChoice: (body: Uint8Array, signal: AbortSignal) =>
      forwardAgent(choiceAgentRoute, body, signal),
    dispatchAgentActivity: (body: Uint8Array, signal: AbortSignal) =>
      forwardAgent(activityAgentRoute, body, signal),
    dispatchAgentWrite: (body: Uint8Array, signal: AbortSignal) =>
      forwardAgent(writeAgentRoute, body, signal),
    dispatchAgentReceipt: (body: Uint8Array, signal: AbortSignal) =>
      forwardAgent(receiptAgentRoute, body, signal),
    dispatchAgentCreateBoard: (agentId: string, request: RuntimeRequest, signal: AbortSignal) => {
      if (request.method !== 'POST' || request.route !== createBoardRoute) {
        throw new Error('Invalid Studio Agent board creation operation.');
      }

      return forward(request, signal, 'agent', { purpose: 'boardCreation', id: agentId });
    },
    dispatchAgentFeedback: (agentId: string, request: RuntimeRequest, signal: AbortSignal) => {
      if (request.method !== 'POST' || !agentFeedbackRoutes.has(request.route)) {
        throw new Error('Invalid Studio Agent feedback operation.');
      }

      return forward(request, signal, 'agent', { purpose: 'feedback', id: agentId });
    },
  };
}
