import {
  createServer,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';

export type GuestWebScope = 'local' | 'lan';

export type GuestWebFailure =
  | 'portInUse'
  | 'addressUnavailable'
  | 'permissionDenied'
  | 'startupFailed';

interface ListenerBinding {
  readonly host: string;
  readonly port: number;
}

interface WebAsset {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

type GuestWebAssets = (pathname: string) => Promise<WebAsset | undefined>;

export interface GuestWebOptions {
  readonly loadAssets: () => Promise<GuestWebAssets>;
  readonly lanHost: () => string;
  readonly lanPort?: number;
  readonly bindings?: {
    readonly read: (scope: GuestWebScope) => ListenerBinding | undefined;
    readonly write: (scope: GuestWebScope, binding: ListenerBinding) => void;
  };
  readonly pickPort: (minimum: number, exclusiveMaximum: number) => number;
  readonly createHandler: (
    scope: GuestWebScope,
    origin: () => string | undefined,
  ) => RequestListener;
  readonly onError?: (error: unknown) => void;
}

const loopback = '127.0.0.1';
const originProtocol = 'http://';
const firstDynamicPort = 49_152;
const lastDynamicPort = 65_535;
const dynamicBindAttempts = 16;
const retryableBindErrors = new Set(['EADDRINUSE', 'EACCES']);
const bindingFailures = new Map<string, GuestWebFailure>([
  ['EADDRINUSE', 'portInUse'],
  ['EADDRNOTAVAIL', 'addressUnavailable'],
  ['ENOTFOUND', 'addressUnavailable'],
  ['EACCES', 'permissionDenied'],
]);

function errorCode(error: unknown) {
  return error instanceof Error && 'code' in error ? String(error.code) : '';
}

function bindingFailure(error: unknown): GuestWebFailure {
  const cause = error instanceof Error ? error.cause : undefined;

  return bindingFailures.get(errorCode(error) || errorCode(cause)) ?? 'startupFailed';
}

async function sendAsset(
  read: GuestWebAssets,
  path: string,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const asset = await read(path);
  if (!asset) {
    response.writeHead(404).end();
    return;
  }

  response
    .writeHead(200, {
      'content-type': asset.contentType,
      'content-length': asset.bytes.byteLength,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    })
    .end(request.method === 'HEAD' ? undefined : asset.bytes);
}

function listener(
  read: GuestWebAssets,
  guest: RequestListener,
  onError: GuestWebOptions['onError'],
): RequestListener {
  return (request, response) => {
    response.setHeader('referrer-policy', 'no-referrer');
    const path = request.url?.split('?', 1)[0] ?? '/';
    const asset = path === '/' || path.startsWith('/assets/');
    const readable = request.method === 'GET' || request.method === 'HEAD';
    if (asset && readable) {
      sendAsset(read, path, request, response).catch((error: unknown) => {
        onError?.(error);
        response.writeHead(500).end();
      });

      return;
    }

    guest(request, response);
  };
}

type GuestListener = Awaited<ReturnType<typeof startGuestListener>>;

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    function listening() {
      server.removeListener('error', failed);
      resolve();
    }

    function failed(error: unknown) {
      server.removeListener('error', failed);
      server.removeListener('listening', listening);
      reject(error);
    }

    server.once('error', failed);
    try {
      server.listen(port, host, listening);
    } catch (error) {
      failed(error);
    }
  });
}

async function bindGuestListener(
  server: Server,
  port: number,
  host: string,
  pickPort: GuestWebOptions['pickPort'],
) {
  if (port !== 0) {
    await listen(server, port, host);
    return;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < dynamicBindAttempts; attempt++) {
    try {
      await listen(server, pickPort(firstDynamicPort, lastDynamicPort + 1), host);
      return;
    } catch (error) {
      if (!retryableBindErrors.has(errorCode(error))) {
        throw error;
      }

      lastError = error;
    }
  }

  throw new Error('Studio sharing could not bind a browser-compatible dynamic port.', {
    cause: lastError,
  });
}

async function startGuestListener(options: GuestWebOptions, scope: GuestWebScope) {
  const binding = options.bindings?.read(scope);
  const host = binding?.host ?? (scope === 'local' ? loopback : options.lanHost());
  const port = binding?.port ?? (scope === 'lan' ? (options.lanPort ?? 0) : 0);
  const read = await options.loadAssets();
  const listenerState: { origin?: string } = {};
  const guest = options.createHandler(scope, () => listenerState.origin);
  const server = createServer(listener(read, guest, options.onError));
  await bindGuestListener(server, port, host, options.pickPort);

  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Studio sharing did not get an HTTP address.');
  }

  function close() {
    return new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
      server.closeAllConnections();
    });
  }

  try {
    if (!binding) {
      options.bindings?.write(scope, { host: address.address, port: address.port });
    }
  } catch (error) {
    await close();
    throw error;
  }

  const hostname = address.family === 'IPv6' ? '[' + address.address + ']' : address.address;
  const origin = originProtocol + hostname + ':' + address.port;
  listenerState.origin = origin;

  return { origin, close };
}

export function createGuestWeb(options: GuestWebOptions) {
  const starts = new Map<GuestWebScope, Promise<GuestListener>>();
  const available = new Map<GuestWebScope, GuestListener>();
  const failures = new Map<GuestWebScope, GuestWebFailure>();
  let closing = false;
  let shutdown: Promise<void> | undefined;

  async function activate(scope: GuestWebScope) {
    if (closing) {
      throw new Error('Studio is shutting down.');
    }

    const starting = starts.get(scope) ?? startGuestListener(options, scope);
    starts.set(scope, starting);
    failures.delete(scope);
    try {
      const listener = await starting;
      if (!closing) {
        available.set(scope, listener);
      }
    } catch (error) {
      if (starts.get(scope) === starting) {
        starts.delete(scope);
        failures.set(scope, bindingFailure(error));
      }
      throw error;
    }
  }

  async function closeListeners() {
    closing = true;
    const started = await Promise.allSettled(starts.values());
    starts.clear();
    available.clear();
    failures.clear();
    const listeners = started.filter((entry) => entry.status === 'fulfilled');
    await Promise.all(listeners.map(({ value }) => value.close()));
  }

  function close() {
    shutdown ??= closeListeners();

    return shutdown;
  }

  return {
    activate,
    origin: (scope: GuestWebScope) => available.get(scope)?.origin,
    failure: (scope: GuestWebScope) => failures.get(scope),
    close,
  };
}
