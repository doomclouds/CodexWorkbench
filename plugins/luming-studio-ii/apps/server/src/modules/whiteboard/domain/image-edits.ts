import {
  fourCc,
  inspectRasterImage,
  validDimensions,
  type ImageDimensions,
} from '@codexworkbench/luming-studio-ii-contracts/raster-image';
import type { BoardChanges, BoardEditAsset, BoardEditRejected } from './board-edits.js';
import { readGifSize } from './gif-image.js';
import { geometryInWorld } from './geometry-edits.js';
import type { Geometry, JsonObject } from './model.js';
import { encodeSafeSvgImage, type SafeSvgImage } from './svg-image.js';

export interface ImageOperation {
  readonly objectId: string;
  readonly displayName: string;
  readonly geometry: Geometry;
  readonly content: Uint8Array;
}

export interface MediaChanges extends BoardChanges {
  readonly assets: readonly [BoardEditAsset];
}

const assetIdPrefix = 'image-';
const archiveAssetPath = '/studio-archive-assets/';
const pathSegment = /^[A-Za-z0-9_-]{1,128}$/u;
const unsafeName = /[/\\]|\p{Cc}|^[A-Za-z]:/u;
const maximumDisplayName = 160;
export const maximumBoardImageBytes = 20 * 1024 * 1024;
const riffHeaderSize = 12;
const riffChunkHeaderSize = 8;
const vp8DimensionMask = 0x3fff;
const vp8StartCode = 0x9d01_2a;
const vp8HeaderSize = 10;

function uint24le(view: DataView, offset: number): number {
  return view.getUint16(offset, true) + view.getUint8(offset + 2) * 65536;
}

function readWebpCanvas(
  view: DataView,
  offset: number,
  length: number,
): ImageDimensions | undefined {
  if (length !== 10 || (view.getUint32(offset, true) & 0xffff_ffc3) !== 0) {
    return undefined;
  }

  const width = uint24le(view, offset + 4) + 1;
  const height = uint24le(view, offset + 7) + 1;
  const size = { width, height };

  return validDimensions(size) ? size : undefined;
}

function readVp8Size(view: DataView, offset: number, length: number): ImageDimensions | undefined {
  if (length <= vp8HeaderSize) {
    return undefined;
  }

  const frameTag = uint24le(view, offset);
  const partitionSize = frameTag >>> 5;
  const startCode = view.getUint32(offset + 2) & 0x00ff_ffff;
  const invalidPartition = partitionSize === 0 || partitionSize > length - vp8HeaderSize;
  if ((frameTag & 1) !== 0 || invalidPartition || startCode !== vp8StartCode) {
    return undefined;
  }

  return {
    width: view.getUint16(offset + 6, true) & vp8DimensionMask,
    height: view.getUint16(offset + 8, true) & vp8DimensionMask,
  };
}

function readVp8LosslessSize(
  view: DataView,
  offset: number,
  length: number,
): ImageDimensions | undefined {
  if (length <= 5 || view.getUint8(offset) !== 0x2f) {
    return undefined;
  }

  const header = view.getUint32(offset + 1, true);
  if (header >>> 29 !== 0) {
    return undefined;
  }

  return {
    width: (header & vp8DimensionMask) + 1,
    height: ((header >>> 14) & vp8DimensionMask) + 1,
  };
}

function matchingSize(left: ImageDimensions, right: ImageDimensions): boolean {
  return left.width === right.width && left.height === right.height;
}

function hasWebpSignature(view: DataView): boolean {
  return (
    view.byteLength >= riffHeaderSize && fourCc(view, 0) === 'RIFF' && fourCc(view, 8) === 'WEBP'
  );
}

function readWebpChunk(view: DataView, offset: number) {
  const type = fourCc(view, offset);
  const length = view.getUint32(offset + 4, true);
  const start = offset + riffChunkHeaderSize;
  const end = start + length + (length % 2);
  const animation = type === 'ANIM' || type === 'ANMF';
  if (end > view.byteLength || animation) {
    return undefined;
  }
  if (length % 2 === 1 && view.getUint8(end - 1) !== 0) {
    return undefined;
  }

  return { type, length, start, end };
}

function readWebpSize(view: DataView): ImageDimensions | undefined {
  if (view.getUint32(4, true) !== view.byteLength - 8) {
    return undefined;
  }

  let canvas: ImageDimensions | undefined;
  let size: ImageDimensions | undefined;
  let offset = riffHeaderSize;

  while (offset + riffChunkHeaderSize <= view.byteLength) {
    const chunk = readWebpChunk(view, offset);
    if (!chunk) {
      return undefined;
    }

    const { type, length, start, end } = chunk;
    if (type === 'VP8X') {
      canvas = readWebpCanvas(view, start, length);
      if (offset !== riffHeaderSize || !canvas) {
        return undefined;
      }
    } else if (type === 'VP8 ' || type === 'VP8L') {
      if (size) {
        return undefined;
      }

      size =
        type === 'VP8 '
          ? readVp8Size(view, start, length)
          : readVp8LosslessSize(view, start, length);

      if (!size || !validDimensions(size)) {
        return undefined;
      }
    } else if (!canvas) {
      return undefined;
    }

    offset = end;
  }

  if (offset !== view.byteLength || !size) {
    return undefined;
  }

  return !canvas || matchingSize(canvas, size) ? size : undefined;
}

function inspectImage(content: Uint8Array) {
  const raster = inspectRasterImage(content);
  if (raster) {
    return raster;
  }

  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  if (hasWebpSignature(view)) {
    return { mimeType: 'image/webp', size: readWebpSize(view) };
  }

  return undefined;
}

function inspectCanvasImage(content: Uint8Array) {
  const raster = inspectImage(content);
  if (raster) {
    return raster;
  }

  const size = readGifSize(content);

  return size && validDimensions(size) ? { mimeType: 'image/gif', size } : undefined;
}

export function validMediaPlacement(
  boardId: string,
  assetId: string,
  operation: ImageOperation,
): boolean {
  const { objectId, displayName, geometry } = operation;
  const idsFitPath = [boardId, objectId, assetId].every((id) => pathSegment.test(id));
  const validName = displayName.length <= maximumDisplayName && !unsafeName.test(displayName);
  const positiveSize = geometry.width > 0 && geometry.height > 0;

  return idsFitPath && validName && positiveSize && geometryInWorld(geometry);
}

export function archiveMediaSource(boardId: string, assetId: string): string {
  return archiveAssetPath + boardId + '/' + assetId;
}

function inspectImageAsset(content: Uint8Array, vector?: SafeSvgImage) {
  const bytes = vector ? encodeSafeSvgImage(vector, maximumBoardImageBytes) : content;
  if (content.byteLength > maximumBoardImageBytes || bytes.byteLength > maximumBoardImageBytes) {
    return { kind: 'rejected', reason: 'tooLarge' } as const;
  }

  const image = vector
    ? { mimeType: 'image/svg+xml', size: vector.size }
    : inspectCanvasImage(content);

  if (!image?.size) {
    return { kind: 'rejected', reason: 'invalidImage' } as const;
  }

  return { kind: 'image', mimeType: image.mimeType, size: image.size, bytes } as const;
}

export function planDocumentImageAsset(
  boardId: string,
  assetId: string,
  content: Uint8Array,
  vector?: SafeSvgImage,
): MediaChanges | BoardEditRejected {
  if (!pathSegment.test(boardId) || !pathSegment.test(assetId)) {
    return { kind: 'rejected', reason: 'invalidEdit' };
  }

  const image = inspectImageAsset(content, vector);
  if (image.kind === 'rejected') {
    return image;
  }

  return { kind: 'changes', assets: [{ assetId, mimeType: image.mimeType, bytes: image.bytes }] };
}

export function planImageChanges(
  boardId: string,
  operation: ImageOperation,
  vector?: SafeSvgImage,
): MediaChanges | BoardEditRejected {
  const { objectId, content } = operation;
  const assetId = assetIdPrefix + objectId;
  if (!validMediaPlacement(boardId, assetId, operation)) {
    return { kind: 'rejected', reason: 'invalidEdit' };
  }

  const image = inspectImageAsset(content, vector);
  if (image.kind === 'rejected') {
    return image;
  }

  const asset = { assetId, mimeType: image.mimeType, bytes: image.bytes };
  return mediaChanges(boardId, operation, asset, image.size);
}

export function mediaChanges(
  boardId: string,
  { objectId, displayName, geometry }: ImageOperation,
  asset: BoardEditAsset,
  size?: ImageDimensions,
): MediaChanges {
  const kind = size ? 'image' : 'video';
  const label = displayName.trim() || (size ? '图片' : '视频');
  const src = archiveMediaSource(boardId, asset.assetId);
  const data: JsonObject = size ? { src, naturalSize: { ...size } } : { src };

  return {
    kind: 'changes',
    objects: [
      { objectId, kind, label, geometry, geometryVersion: 0n, payloadVersion: 0n, locked: false },
    ],
    payloads: [{ objectId, bodyKind: kind, payloadVersion: 0n, data }],
    assets: [asset],
  };
}
