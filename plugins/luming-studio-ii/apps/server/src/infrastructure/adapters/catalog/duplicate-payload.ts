import {
  readBoardAssetSource,
  rewritePayloadAssetReferences,
} from '@codexworkbench/luming-studio-ii-whiteboard-shared/asset-references';

type StoredPayload = Record<string, unknown>;

export interface CopyPayloadScope {
  readonly sourceBoardId: string;
  readonly destinationBoardId: string;
  readonly includeAsset: (assetId: string, required: boolean) => boolean;
}

export class CopyPayloadError extends Error {
  constructor() {
    super('The source board contains an unreadable payload.');
  }
}

function record(value: unknown): StoredPayload | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  return value as StoredPayload;
}

function rebindTodoSource(source: StoredPayload, scope: CopyPayloadScope): boolean {
  if (typeof source.objectId !== 'string' || !source.objectId) {
    return false;
  }

  const { boardId } = source;
  const explicitSource = boardId === scope.sourceBoardId;
  if (boardId !== undefined && !explicitSource) {
    return false;
  }

  if (explicitSource) {
    source.boardId = scope.destinationBoardId;
  }

  const hadVersion = 'version' in source;
  if (hadVersion) {
    delete source.version;
  }

  return explicitSource || hadVersion;
}

function rewriteTodo(body: StoredPayload, scope: CopyPayloadScope): boolean {
  if (!Array.isArray(body.items)) {
    return false;
  }

  let changed = false;
  for (const value of body.items) {
    const source = record(record(value)?.sourceRef);
    if (source && rebindTodoSource(source, scope)) {
      changed = true;
    }
  }

  return changed;
}

export function rewriteCopyPayload(
  bodyKind: string,
  bodyJson: string,
  scope: CopyPayloadScope,
): string | undefined {
  const parsed: unknown = JSON.parse(bodyJson);
  const body = record(parsed);
  if (!body) {
    throw new CopyPayloadError();
  }
  if (bodyKind === 'todo') {
    return rewriteTodo(body, scope) ? JSON.stringify(body) : undefined;
  }

  let changed = false;
  const rewritten = rewritePayloadAssetReferences(bodyKind, body, (source, kind) => {
    const asset = readBoardAssetSource(source);
    if (
      asset?.boardId !== scope.sourceBoardId ||
      !scope.includeAsset(asset.assetId, kind === 'reference')
    ) {
      return source;
    }

    changed = true;

    return '/studio-archive-assets/' + scope.destinationBoardId + '/' + asset.assetId;
  });

  return changed ? JSON.stringify(rewritten) : undefined;
}
