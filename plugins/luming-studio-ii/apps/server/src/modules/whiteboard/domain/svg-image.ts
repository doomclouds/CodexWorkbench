import {
  encodeSafeSvgImage as encodeSvg,
  looksLikeSvgImage as looksLikeSvg,
  readSafeSvgImage as readSvg,
  type SafeSvgImage as SharedSvgImage,
} from '@codexworkbench/luming-studio-ii-contracts/svg-image';

export type SafeSvgImage = SharedSvgImage;

export function encodeSafeSvgImage(image: SafeSvgImage, maximumBytes: number) {
  return encodeSvg(image, maximumBytes);
}

export function looksLikeSvgImage(bytes: Uint8Array) {
  return looksLikeSvg(bytes);
}

export function readSafeSvgImage(bytes: Uint8Array) {
  return readSvg(bytes);
}
