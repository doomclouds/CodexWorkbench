import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createSvgPreviewCache,
  renderSvgPng,
  renderSvgPreviewPng,
} from '../../src/infrastructure/platform/index.js';

export async function previewAtNativeSize(content: string) {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="128">' + content + '</svg>';

  return { preview: await renderSvgPreviewPng(source, 256), original: await renderSvgPng(source) };
}

export async function createPreviewBatch(sources: ReadonlyMap<string, string>) {
  const directory = await mkdtemp(join(tmpdir(), 'studio-svg-preview-'));
  const errors: unknown[] = [];
  const cache = createSvgPreviewCache({
    directory,
    worker: new URL('../../../../runtime/svg-preview-worker.mjs', import.meta.url),
    edges: [256, 640, 1024],
    source: ({ objectId }) => sources.get(objectId),
    current: ({ objectId }) => objectId !== 'outdated',
    list: () => [],
    onError: (error) => errors.push(error),
  });

  return {
    errors,
    enqueue() {
      for (const id of sources.keys()) {
        cache.enqueue('board', id, 1n);
      }
    },
    read: (objectId: string, edge: number) =>
      cache.read('board', { objectId, payloadVersion: 1n, edge }),
    async close() {
      await cache.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
