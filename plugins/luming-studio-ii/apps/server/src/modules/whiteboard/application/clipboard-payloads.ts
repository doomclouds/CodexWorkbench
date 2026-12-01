import {
  readBoardAssetSource,
  rewritePayloadAssetReferences,
  type ResolveAssetReference,
} from '@codexworkbench/luming-studio-ii-whiteboard-shared/asset-references';
import type {
  BoardEditAsset,
  BoardEditRejection,
  JsonObject,
  JsonValue,
  PayloadRecord,
} from '../domain/index.js';
import type { BoardEditWriter } from '../ports/index.js';

interface ClipboardResources {
  readonly sourceBoardId: string;
  readonly destinationBoardId: string;
  readonly assetNamespace: string;
  readonly ids: ReadonlyMap<string, string>;
  readonly writer: BoardEditWriter;
  readonly availableBytes: number;
}

interface CopiedPayloads {
  readonly payloads: readonly PayloadRecord[];
  readonly assets: readonly BoardEditAsset[];
}

const assetPrefix = '/studio-archive-assets/';

class ClipboardDataError extends Error {
  constructor(readonly reason: BoardEditRejection) {
    super('Clipboard data could not be copied');
  }
}

function propertyValue(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}

function makeAssetResolver(scope: ClipboardResources) {
  const mapped = new Map<string, BoardEditAsset>();
  let budget = scope.availableBytes;

  const resolve: ResolveAssetReference = (source, kind) => {
    const reference = readBoardAssetSource(source);
    if (!reference) {
      return source;
    }

    const { boardId, assetId: sourceId } = reference;
    if (boardId !== scope.sourceBoardId) {
      if (kind === 'text') {
        return source;
      }

      throw new ClipboardDataError('invalidEdit');
    }

    const found = mapped.get(sourceId);
    if (found) {
      return assetPrefix + scope.destinationBoardId + '/' + found.assetId;
    }

    const read = scope.writer.getExportAsset?.(boardId, sourceId, budget);
    if (!read) {
      if (kind === 'text') {
        return source;
      }

      throw new ClipboardDataError('objectNotFound');
    }
    if (read.kind === 'tooLarge') {
      throw new ClipboardDataError('tooLarge');
    }

    const assetId = 'paste-' + scope.assetNamespace + '-' + mapped.size;
    const bytes = Uint8Array.from(atob(read.asset.base64), (value) => value.charCodeAt(0));
    if (bytes.byteLength !== read.asset.byteLength || bytes.byteLength > budget) {
      throw new ClipboardDataError('tooLarge');
    }

    budget -= bytes.byteLength;
    mapped.set(sourceId, { assetId, mimeType: read.asset.mimeType, bytes });

    return assetPrefix + scope.destinationBoardId + '/' + assetId;
  };

  return { resolve, assets: () => [...mapped.values()] };
}

function todoSource(source: JsonObject, scope: ClipboardResources): JsonObject {
  const { boardId, objectId } = source;
  const currentBoard = boardId === undefined || boardId === scope.sourceBoardId;
  if (!currentBoard || typeof objectId !== 'string') {
    return source;
  }

  const copied = scope.ids.get(objectId);

  return copied === undefined
    ? { ...source, boardId: scope.sourceBoardId }
    : { ...source, boardId: scope.destinationBoardId, objectId: copied, version: '0' };
}

function rebindTodos(data: JsonObject, scope: ClipboardResources): JsonObject {
  if (!Array.isArray(data.items)) {
    return data;
  }

  const items = data.items.map((entry) => {
    const item = propertyValue(entry);
    const source = propertyValue(item?.sourceRef);

    return item && source ? { ...item, sourceRef: todoSource(source, scope) } : entry;
  });

  return { ...data, items };
}

function payloadData(
  payload: PayloadRecord,
  scope: ClipboardResources,
  resolve: ResolveAssetReference,
): JsonObject {
  const { data, bodyKind } = payload;
  if (bodyKind === 'todo') {
    return rebindTodos(data, scope);
  }

  return scope.sourceBoardId === scope.destinationBoardId
    ? data
    : rewritePayloadAssetReferences(bodyKind, data, resolve);
}

export function clipboardPayloads(
  bodies: readonly PayloadRecord[],
  scope: ClipboardResources,
): CopiedPayloads | BoardEditRejection {
  const references = makeAssetResolver(scope);
  const payloads: PayloadRecord[] = [];
  try {
    for (const payload of bodies) {
      const objectId = scope.ids.get(payload.objectId);
      if (!objectId) {
        return 'invalidEdit';
      }

      payloads.push({
        ...payload,
        objectId,
        payloadVersion: 0n,
        data: payloadData(payload, scope, references.resolve),
      });
    }
  } catch (error) {
    if (error instanceof ClipboardDataError) {
      return error.reason;
    }

    throw error;
  }

  return { payloads, assets: references.assets() };
}
