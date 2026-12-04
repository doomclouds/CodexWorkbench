import type { createWhiteboardRepository } from '../infrastructure/adapters/whiteboard/index.js';
import { createSvgPreviewCache } from '../infrastructure/platform/index.js';
import { svgPreviewEdges } from '../modules/whiteboard/application/index.js';

export interface SvgPreviewRuntime {
  readonly directory: string;
  readonly worker: URL;
}

type Repository = ReturnType<typeof createWhiteboardRepository>;

export function createBoardSvgPreviewCache(
  repository: Repository,
  runtime: SvgPreviewRuntime,
  onError: (error: unknown) => void,
): ReturnType<typeof createSvgPreviewCache> {
  return createSvgPreviewCache({
    ...runtime,
    edges: svgPreviewEdges,
    onError,
    source: ({ boardId, objectId, payloadVersion }) =>
      repository.read((reader) => {
        const [payload] = reader.getPayloads(boardId, [objectId]);
        if (payload?.bodyKind !== 'svg' || payload.payloadVersion !== payloadVersion) {
          return undefined;
        }

        const source = payload.data.source;

        return typeof source === 'string' ? source : undefined;
      }),
    current: ({ boardId, objectId, payloadVersion }) =>
      repository.read((reader) => {
        const [object] = reader.getObjects(boardId, [objectId]);

        return object?.kind === 'svg' && object.payloadVersion === payloadVersion;
      }),
    list: (boardId) =>
      repository.read((reader) =>
        reader
          .listObjects(boardId)
          .flatMap(({ kind, objectId, payloadVersion }) =>
            kind === 'svg' && payloadVersion !== undefined ? [{ objectId, payloadVersion }] : [],
          ),
      ),
  });
}
