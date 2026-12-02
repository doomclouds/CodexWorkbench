import { fromJson } from '@bufbuild/protobuf';
import { EmbedPayloadSchema } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/payload';
import { WhiteboardService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import type { WhiteboardApplication } from '../../modules/whiteboard/application/index.js';
import { HttpRequestError, requireId } from './request.js';
import { unaryRoute, type RouteEntry } from './unary-route.js';

export function createConvertedEmbedSourceRoute(application: WhiteboardApplication): RouteEntry {
  return unaryRoute(WhiteboardService.method.getConvertedEmbedSource, (actor, request) => {
    const boardId = requireId(request.boardId);
    actor.authorizeRead?.(boardId);
    const source = application.getConvertedEmbedSource(actor, {
      boardId,
      objectId: requireId(request.objectId),
      conversionRevision: request.conversionRevision,
    });

    if (!source) {
      throw new HttpRequestError(404, 'Converted HTML source not found');
    }

    const { objectId, conversionRevision, payloadVersion, sourceRevision, embed } = source;

    return {
      objectId,
      conversionRevision,
      payloadVersion,
      sourceRevision,
      embed: fromJson(EmbedPayloadSchema, embed),
    };
  });
}
