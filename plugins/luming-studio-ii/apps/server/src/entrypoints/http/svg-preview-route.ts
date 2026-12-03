import {
  WhiteboardService,
  type SvgPreviewTarget as WireSvgPreviewTarget,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import {
  isSvgPreviewEdge,
  type SvgPreviewTarget,
  type WhiteboardApplication,
} from '../../modules/whiteboard/application/index.js';
import { HttpRequestError, requireId } from './request.js';
import { asyncUnaryRoute } from './unary-route.js';

const maxTargets = 96;

function readTargets(wire: readonly WireSvgPreviewTarget[]): SvgPreviewTarget[] {
  if (wire.length > maxTargets) {
    throw new HttpRequestError(400, 'Too many SVG preview targets requested');
  }

  const seen = new Set<string>();

  return wire.map(({ objectId, payloadVersion, edge }) => {
    requireId(objectId);
    if (payloadVersion === undefined || !isSvgPreviewEdge(edge)) {
      throw new HttpRequestError(
        400,
        'SVG preview targets require a payload version and valid edge',
      );
    }

    const key = edge + ':' + objectId;
    if (seen.has(key)) {
      throw new HttpRequestError(400, 'Duplicate SVG preview target');
    }

    seen.add(key);

    return { objectId, payloadVersion, edge };
  });
}

export function createSvgPreviewRoute(application: WhiteboardApplication) {
  return asyncUnaryRoute(WhiteboardService.method.getSvgPreviews, async (actor, request) => {
    const boardId = requireId(request.boardId);
    const targets = readTargets(request.targets);
    if (!application.getSvgPreviews) {
      application.getObjectPayloads(actor, boardId, []);

      return { boardId, processedCount: targets.length };
    }

    const { previews, processedCount } = await application.getSvgPreviews(actor, boardId, targets);
    actor.authorizeRead?.(boardId);

    return { boardId, previews: [...previews], processedCount };
  });
}
