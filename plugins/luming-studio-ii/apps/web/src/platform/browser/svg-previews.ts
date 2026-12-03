import { pngDimensions } from './board-image.js';

export async function prepareSvgPreview(bytes: Uint8Array, signal: AbortSignal) {
  signal.throwIfAborted();
  const dimensions = pngDimensions(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  const longest = dimensions && Math.max(dimensions.width, dimensions.height);
  if (!longest || longest > 1024) {
    throw new Error('SVG 预览尺寸无效。');
  }

  const { buffer, byteOffset, byteLength } = bytes;
  const transferable =
    buffer instanceof ArrayBuffer
      ? new Uint8Array(buffer, byteOffset, byteLength)
      : new Uint8Array(bytes);
  const image = new Image();
  const url = URL.createObjectURL(new Blob([transferable], { type: 'image/png' }));
  const release = () => {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    image.src = url;
    await image.decode();
    signal.throwIfAborted();

    return { url, width: image.naturalWidth, height: image.naturalHeight, release };
  } catch (error) {
    release();
    throw error;
  } finally {
    signal.removeEventListener('abort', release);
  }
}
