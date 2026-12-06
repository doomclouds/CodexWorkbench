import type { WhiteboardObject, WhiteboardPayload, WhiteboardPayloadResult } from './contracts.js';

export interface PayloadRequest {
  readonly id: string;
  readonly objectKind: string;
  readonly version: bigint;
}

interface CachedPayload {
  readonly objectKind: string;
  readonly version: bigint;
  readonly payload?: WhiteboardPayload;
}

export type PayloadCache = ReadonlyMap<string, CachedPayload>;

const batchLimit = 48;
const cacheLimit = 256;

export function missingPayloads(
  visible: readonly string[],
  objects: ReadonlyMap<string, WhiteboardObject>,
  cache: PayloadCache,
  limit = batchLimit,
): readonly PayloadRequest[] {
  const requests: PayloadRequest[] = [];
  for (const id of visible) {
    const object = objects.get(id);
    if (!object || object.payloadVersion === undefined) {
      continue;
    }

    const { kind: objectKind, payloadVersion: version } = object;
    const cached = cache.get(id);
    if (cached?.objectKind === objectKind && cached.version >= version) {
      continue;
    }

    requests.push({ id, objectKind, version });
    if (requests.length === limit) {
      break;
    }
  }

  return requests;
}

function cachePayload(
  result: WhiteboardPayloadResult,
  requested: ReadonlyMap<string, PayloadRequest>,
  objects: ReadonlyMap<string, WhiteboardObject>,
): CachedPayload | undefined {
  const id = result.kind === 'loaded' ? result.payload.id : result.id;
  const request = requested.get(id);
  const object = objects.get(id);
  const current = object?.payloadVersion;
  if (!request || current === undefined || request.objectKind !== object?.kind) {
    return undefined;
  }

  const { version, objectKind } = request;
  if (result.kind === 'unavailable') {
    return current === version ? { version, objectKind } : undefined;
  }
  if (result.payload.version >= current) {
    return { version: result.payload.version, objectKind, payload: result.payload };
  }
  if (current > version) {
    return undefined;
  }

  throw new Error('服务返回了旧版对象正文。');
}

export function mergePayloadCache(
  cache: PayloadCache,
  visible: readonly string[],
  objects: ReadonlyMap<string, WhiteboardObject>,
  requests: readonly PayloadRequest[],
  results: readonly WhiteboardPayloadResult[],
): PayloadCache {
  const requested = new Map(requests.map((request) => [request.id, request]));
  const next = new Map(cache);
  for (const result of results) {
    const cached = cachePayload(result, requested, objects);
    if (cached) {
      const id = result.kind === 'loaded' ? result.payload.id : result.id;
      next.delete(id);
      next.set(id, cached);
    }
  }

  const retained = new Set(visible);
  for (const id of next.keys()) {
    if (next.size <= cacheLimit) {
      break;
    }

    if (!retained.has(id)) {
      next.delete(id);
    }
  }

  return next;
}

export function prunePayloadCache(
  cache: PayloadCache,
  objects: ReadonlyMap<string, WhiteboardObject>,
): PayloadCache {
  let retained: Map<string, CachedPayload> | undefined;
  for (const [id, entry] of cache) {
    const object = objects.get(id);
    if (object?.payloadVersion === undefined || object.kind !== entry.objectKind) {
      retained ??= new Map(cache);
      retained.delete(id);
    }
  }

  return retained ?? cache;
}

export function visiblePayloads(
  cache: PayloadCache,
  objects: ReadonlyMap<string, WhiteboardObject>,
): ReadonlyMap<string, WhiteboardPayload> {
  const projected = new Map<string, WhiteboardPayload>();
  for (const [id, { payload, objectKind }] of cache) {
    const object = objects.get(id);
    if (payload && object?.payloadVersion !== undefined && object.kind === objectKind) {
      projected.set(id, payload);
    }
  }

  return projected;
}
