import type { Actor, BoardObject } from '../domain/index.js';
import type { WhiteboardRepository } from '../ports/index.js';
import { requireBoardContentAccess } from './board-read.js';

export const svgPreviewEdges = [256, 640, 1024] as const;

export type SvgPreviewEdge = (typeof svgPreviewEdges)[number];

export interface SvgPreviewTarget {
  readonly objectId: string;
  readonly payloadVersion: bigint;
  readonly edge: number;
}

export interface SvgPreview extends SvgPreviewTarget {
  readonly png: Uint8Array;
}

export interface SvgPreviewPage {
  readonly previews: readonly SvgPreview[];
  readonly processedCount: number;
}

export interface SvgPreviewCache {
  read(boardId: string, target: SvgPreviewTarget): Promise<Uint8Array | undefined>;
  enqueue(boardId: string, objectId: string, payloadVersion: bigint): void;
}

const maximumBytes = 512 * 1024;
const maximumTargets = 96;

export function isSvgPreviewEdge(edge: number): edge is SvgPreviewEdge {
  return svgPreviewEdges.some((value) => value === edge);
}

function currentSvg(object: BoardObject | undefined, target: SvgPreviewTarget) {
  return object?.kind === 'svg' && object.payloadVersion === target.payloadVersion;
}

type SvgPreviewReader = (
  actor: Actor,
  boardId: string,
  targets: readonly SvgPreviewTarget[],
) => Promise<SvgPreviewPage>;

export function createSvgPreviewReader(
  repository: WhiteboardRepository,
  cache: SvgPreviewCache,
): SvgPreviewReader {
  function allowedObjects(actor: Actor, boardId: string, targets: readonly SvgPreviewTarget[]) {
    return repository.read((reader) => {
      requireBoardContentAccess(reader, actor, boardId, false);
      const objects = reader.getObjects(
        boardId,
        targets.map(({ objectId }) => objectId),
      );

      return new Map(objects.map((object) => [object.objectId, object]));
    });
  }

  return async (actor, boardId, requested) => {
    const targets = requested.slice(0, maximumTargets);
    const objects = allowedObjects(actor, boardId, targets);
    const previews: SvgPreview[] = [];
    let bytes = 0;
    let processedCount = 0;
    for (const target of targets) {
      const { objectId, payloadVersion, edge } = target;
      if (!isSvgPreviewEdge(edge) || !currentSvg(objects.get(objectId), target)) {
        processedCount += 1;
        continue;
      }

      const png = await cache.read(boardId, target);
      if (!png) {
        cache.enqueue(boardId, objectId, payloadVersion);
        processedCount += 1;
        continue;
      }

      const size = png.byteLength + objectId.length * 4 + 48;
      if (size <= maximumBytes) {
        if (bytes + size > maximumBytes) {
          break;
        }

        previews.push({ ...target, png });
        bytes += size;
      }
      processedCount += 1;
    }

    const current = allowedObjects(actor, boardId, previews);
    return {
      processedCount,
      previews: previews.filter((preview) => currentSvg(current.get(preview.objectId), preview)),
    };
  };
}
