import type { BoardEditRejected } from './board-edits.js';
import {
  mediaChanges,
  validMediaPlacement,
  type ImageOperation,
  type MediaChanges,
} from './image-edits.js';
import { inspectIsoVideo } from './video-iso.js';
import { isWebmVideo } from './video-webm.js';

export interface VideoOperation extends ImageOperation {
  readonly mediaType: string;
}

const maximumVideoBytes = 20 * 1024 * 1024;
const webmSignature = 0x1a45dfa3;

export function inspectVideo(content: Uint8Array) {
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  if (view.byteLength >= 4 && view.getUint32(0) === webmSignature) {
    return isWebmVideo(content) ? 'video/webm' : undefined;
  }

  return inspectIsoVideo(view);
}

export function planVideoChanges(
  boardId: string,
  operation: VideoOperation,
): MediaChanges | BoardEditRejected {
  const { objectId, content, mediaType } = operation;
  const assetId = 'video-' + objectId;
  if (content.byteLength > maximumVideoBytes) {
    return { kind: 'rejected', reason: 'tooLarge' };
  }
  if (!validMediaPlacement(boardId, assetId, operation)) {
    return { kind: 'rejected', reason: 'invalidEdit' };
  }

  const detected = inspectVideo(content);
  if (!detected || detected !== mediaType) {
    return { kind: 'rejected', reason: 'invalidVideo' };
  }

  return mediaChanges(boardId, operation, { assetId, mimeType: detected, bytes: content });
}
