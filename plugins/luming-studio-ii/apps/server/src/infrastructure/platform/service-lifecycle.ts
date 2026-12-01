import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  expiresHeader,
  guestActivityMillis,
  handoffRoute,
  identityRoute,
  instanceHeader,
  panelHeader,
  panelRoute,
  type ServiceIdentity,
  validInstanceId,
} from './managed-service-protocol.js';

interface LifecycleOptions {
  readonly identity: ServiceIdentity;
  readonly authorizeOwner: (request: IncomingMessage) => boolean;
  readonly requestShutdown: () => void;
  readonly now: () => number;
}

function sendJson(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

export function createServiceLifecycle({
  identity,
  authorizeOwner,
  requestShutdown,
  now,
}: LifecycleOptions) {
  const panels = new Map<string, number>();
  let draining = false;
  let activeRequests = 0;
  let lastGuestActivity = -Infinity;

  function stopAcceptingRequests() {
    draining = true;
  }

  function handlePanel(request: IncomingMessage, response: ServerResponse) {
    const id = request.headers[panelHeader];
    if (!validInstanceId(id)) {
      response.writeHead(400).end();
      return;
    }
    if (request.method === 'DELETE') {
      panels.delete(id);
      response.writeHead(204).end();
      return;
    }
    if (request.method !== 'POST') {
      response.writeHead(405).end();
      return;
    }
    if (draining) {
      response.writeHead(503).end();
      return;
    }

    const expires = Number(request.headers[expiresHeader]);
    if (!Number.isSafeInteger(expires) || expires <= now()) {
      response.writeHead(400).end();
      return;
    }

    panels.set(id, expires);
    response.writeHead(204).end();
  }

  function handleHandoff(response: ServerResponse) {
    if (draining) {
      response.writeHead(202).end();
      return;
    }

    const current = now();
    for (const [id, expires] of panels) {
      if (expires <= current) {
        panels.delete(id);
      }
    }
    const recentGuest = current - lastGuestActivity < guestActivityMillis;
    if (panels.size || activeRequests || recentGuest) {
      sendJson(response, 409, { panels: panels.size, requests: activeRequests, recentGuest });
      return;
    }

    stopAcceptingRequests();
    response.writeHead(202).end();
    requestShutdown();
  }

  function handleManagement(request: IncomingMessage, response: ServerResponse): boolean {
    const path = request.url;
    if (path !== identityRoute && path !== panelRoute && path !== handoffRoute) {
      return false;
    }

    if (!authorizeOwner(request) || request.headers[instanceHeader] !== identity.instanceId) {
      response.writeHead(401).end();
    } else if (path === panelRoute) {
      handlePanel(request, response);
    } else if (path === identityRoute && request.method === 'GET') {
      sendJson(response, 200, identity);
    } else if (path === handoffRoute && request.method === 'POST') {
      handleHandoff(response);
    } else {
      response.writeHead(405).end();
    }

    return true;
  }

  async function handle(
    request: IncomingMessage,
    response: ServerResponse,
    guest: boolean,
    run: () => Promise<void>,
  ) {
    if (!guest) {
      if (handleManagement(request, response)) {
        return;
      }

      if (request.headers[instanceHeader] !== identity.instanceId) {
        response.writeHead(401).end();
        return;
      }
    }
    if (draining) {
      response.writeHead(503).end();
      return;
    }

    activeRequests += 1;
    const closed = new Promise<void>((resolve) => {
      response.once('close', resolve);
    });

    try {
      await run();
    } finally {
      await closed;
      activeRequests -= 1;
      if (guest && response.writableFinished && response.statusCode < 300) {
        lastGuestActivity = now();
      }
    }
  }

  return { handle, stopAcceptingRequests };
}
