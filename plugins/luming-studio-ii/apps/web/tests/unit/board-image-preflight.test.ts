import { expect, it, vi } from 'vitest';

import {
  prepareBoardImage,
  prepareSvgPreview,
  readDocumentImageFile,
} from '../../src/platform/browser/index.js';

function pngHeader(width: number, height: number, chunk: number): File {
  const bytes = new Uint8Array(45);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(12, 0x49484452);
  view.setUint32(16, width);
  view.setUint32(20, height);
  view.setUint32(37, chunk);

  return new File([bytes], 'image.png', { type: 'image/png' });
}

it('clears the detached preview decoder before revoking its URL without removing the src attribute', async () => {
  const decoder = new Image();
  Object.defineProperties(decoder, {
    decode: { value: async () => undefined },
    naturalWidth: { value: 32 },
    naturalHeight: { value: 20 },
  });
  const source = 'blob:https://studio.test/preview';
  const revoked = vi.fn((url: string) => ({ url, src: decoder.getAttribute('src') }));
  function createDecoder() {
    return decoder;
  }

  vi.stubGlobal('Image', createDecoder);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return source;
      }
      static revokeObjectURL(url: string) {
        revoked(url);
      }
    },
  );

  try {
    const bytes = new Uint8Array(await pngHeader(32, 20, 0x49444154).arrayBuffer());
    const asset = await prepareSvgPreview(bytes, new AbortController().signal);
    expect(decoder.src).toBe(source);
    expect(asset).toMatchObject({ url: source, width: 32, height: 20 });
    asset.release();
    expect(revoked).toHaveReturnedWith({ url: source, src: '' });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('rejects an oversized selected file before reading its image data', async () => {
  const content = new Uint8Array(20 * 1024 * 1024 + 1);
  const file = new File([content], 'large.png', { type: 'image/png' });

  await expect(prepareBoardImage(file)).rejects.toThrow('20 MiB');
  await expect(readDocumentImageFile(file)).rejects.toThrow('20 MiB');
});

it('prepares a vector at the full 20 MiB image limit', async () => {
  const start = '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="21"><desc>';
  const end = '</desc></svg>';
  const size = 20 * 1024 * 1024;
  const file = new File([start, 'x'.repeat(size - start.length - end.length), end], 'large.svg');

  const image = await prepareBoardImage(file);
  expect(image).toMatchObject({ width: 34, height: 21, displayName: 'large.svg' });
  expect(image.content.byteLength).toBe(size);
  expect((await readDocumentImageFile(file)).byteLength).toBe(size);
});

it('prepares the SVG bytes without a browser preview regardless of the supplied MIME', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 21"/>';
  const file = new File([svg], 'diagram.png', {
    type: 'image/png',
  });

  const image = await prepareBoardImage(file);
  expect(image).toMatchObject({ width: 34, height: 21, displayName: 'diagram.png' });
  expect(new TextDecoder().decode(image.content)).toBe(svg);
  expect(image.previewUrl).toBeUndefined();
  image.dispose();
});

it('rejects excessive encoded dimensions before decoding the file', async () => {
  const imageData = 0x49444154;
  await expect(prepareBoardImage(pngHeader(10_000, 5_000, imageData))).rejects.toThrow(
    '图片尺寸过大',
  );
});

it('rejects animated PNG before creating a preview', async () => {
  const animationControl = 0x6163544c;
  await expect(prepareBoardImage(pngHeader(80, 40, animationControl))).rejects.toThrow(
    '请选择有效的 PNG',
  );
});

it('honors an already canceled file request', async () => {
  const controller = new AbortController();
  controller.abort();
  const image = new File(['content'], 'image.png', { type: 'image/png' });

  await expect(prepareBoardImage(image, controller.signal)).rejects.toMatchObject({
    name: 'AbortError',
  });
});
