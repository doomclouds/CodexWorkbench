import { hasPayloadAssetReference } from '@codexworkbench/luming-studio-ii-whiteboard-shared/asset-references';
import type { BoardSuggestionOperation } from '../domain/index.js';

export function hasBoardSuggestionAssetReference(
  request: BoardSuggestionOperation,
  source: string,
): boolean {
  if (request.kind === 'geometry') {
    const payload = request.operation.kind === 'create' ? request.operation.payload : undefined;
    return (
      payload !== undefined && hasPayloadAssetReference(payload.bodyKind, payload.data, source)
    );
  }

  const { operation } = request;
  switch (operation.kind) {
    case 'document':
      return hasPayloadAssetReference('document', operation.data, source);
    case 'link':
      return hasPayloadAssetReference('link', { href: operation.href }, source);
    case 'crop':
    case 'svgSource':
    case 'sticker':
    case 'table':
    case 'text':
    case 'todo':
      return false;
  }
}
