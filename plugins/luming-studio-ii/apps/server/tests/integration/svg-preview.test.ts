import { expect, test } from 'vitest';
import { createPreviewBatch, previewAtNativeSize } from '../support/svg-preview.js';

const text = '<text x="6" y="60">白板<tspan dx="4">A</tspan></text>';

test('renders pure shapes and referenced text byte-for-byte at native size', async () => {
  for (const content of [
    '<circle cx="3em" cy="2em" r="1em"/>',
    text,
    '<defs><g id="label">' + text + '</g></defs><use href="#label"/>',
    '<svg width="170" height="90">' + text + '</svg>',
  ]) {
    const { preview, original } = await previewAtNativeSize(content);
    expect(original?.length).toBeGreaterThan(0);
    expect(preview).toEqual(original);
  }
});

test('shares rendering within a batch but checks every destination version', async () => {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="90" height="30" fill="red"/></svg>';
  const batch = await createPreviewBatch(
    new Map([
      ['first', source],
      ['copy', source],
      ['outdated', source],
      ['other', source.replace('red', 'blue')],
    ]),
  );
  let replies = 0;
  process.once('worker', (worker) => {
    worker.on('message', () => {
      replies++;
    });
  });

  try {
    batch.enqueue();
    await expect.poll(() => batch.read('other', 1024), { timeout: 4_000 }).toBeDefined();
    for (const edge of [256, 640, 1024]) {
      const first = await batch.read('first', edge);
      expect(first).toBeDefined();
      expect(await batch.read('copy', edge)).toEqual(first);
      expect(await batch.read('outdated', edge)).toBeUndefined();
      expect(await batch.read('other', edge)).not.toEqual(first);
    }
    expect(replies).toBe(2);
  } finally {
    await batch.close();
  }
  expect(batch.errors).toEqual([]);
});
