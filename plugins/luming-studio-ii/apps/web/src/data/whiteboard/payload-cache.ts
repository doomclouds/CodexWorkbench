import type { WhiteboardObject, WhiteboardPayload, WhiteboardPayloadResult } from './contracts.js';

interface CachedPayload {
  readonly objectKind: string;
  readonly version: bigint;
  readonly payload?: WhiteboardPayload;
}

export interface PayloadRequest extends Pick<CachedPayload, 'objectKind' | 'version'> {
  readonly id: string;
}

const batchLimit = 48;
const cacheLimit = 256;

function cachePayload(
  result: WhiteboardPayloadResult,
  request: PayloadRequest | undefined,
  object: WhiteboardObject | undefined,
): CachedPayload | undefined {
  const current = object?.payloadVersion;
  if (!request || current === undefined || request.objectKind !== object?.kind) {
    return;
  }

  const { version, objectKind } = request;
  if (result.kind === 'unavailable') {
    return current === version ? { version, objectKind } : undefined;
  }
  if (result.payload.version >= current) {
    return { version: result.payload.version, objectKind, payload: result.payload };
  }
  if (current > version) {
    return;
  }

  throw new Error('服务返回了旧版对象正文。');
}

export function createPayloadCache(objectAt: (id: string) => WhiteboardObject | undefined) {
  let entries = new Map<string, CachedPayload>();
  let visible = new Set<string>();

  function pending(id: string): PayloadRequest | undefined {
    const object = objectAt(id);
    if (object?.payloadVersion === undefined) {
      return;
    }

    const { kind: objectKind, payloadVersion: version } = object;
    const cached = entries.get(id);
    if (cached?.objectKind !== objectKind || cached.version < version) {
      return { id, objectKind, version };
    }
  }

  function missing(limit = batchLimit) {
    const requests: PayloadRequest[] = [];
    for (const id of visible) {
      const request = pending(id);
      if (request) {
        requests.push(request);
        if (requests.length === limit) {
          break;
        }
      }
    }

    return requests;
  }

  function merge(requests: readonly PayloadRequest[], results: readonly WhiteboardPayloadResult[]) {
    const requested = new Map(requests.map((request) => [request.id, request]));
    const next = new Map(entries);
    for (const result of results) {
      const id = result.kind === 'loaded' ? result.payload.id : result.id;
      const cached = cachePayload(result, requested.get(id), objectAt(id));
      if (cached) {
        next.delete(id);
        next.set(id, cached);
      }
    }

    for (const id of next.keys()) {
      if (next.size <= cacheLimit) {
        break;
      }

      if (!visible.has(id)) {
        next.delete(id);
      }
    }

    entries = next;
  }

  function reconcile(results?: readonly WhiteboardPayloadResult[]) {
    for (const [id, entry] of entries) {
      const object = objectAt(id);
      if (object?.payloadVersion === undefined || object.kind !== entry.objectKind) {
        entries.delete(id);
      }
    }

    if (results?.length) {
      const requests = results.flatMap((result) => {
        if (result.kind !== 'loaded') {
          return [];
        }

        const { id, version } = result.payload;
        const object = objectAt(id);
        return object?.payloadVersion === version ? [{ id, objectKind: object.kind, version }] : [];
      });
      merge(requests, results);
    }
  }

  function project() {
    const payloads = new Map<string, WhiteboardPayload>();
    for (const [id, { payload }] of entries) {
      if (payload) {
        payloads.set(id, payload);
      }
    }
    return payloads;
  }

  function observe(ids: readonly string[]) {
    visible = new Set(ids);
  }

  return { observe, pending, missing, merge, reconcile, project };
}
