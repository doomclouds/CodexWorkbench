import { parentPort } from 'node:worker_threads';
import { renderSvgPreviewPng } from '../infrastructure/platform/index.js';
import {
  readWhiteboardSvgImage,
  svgPreviewEdges,
} from '../modules/whiteboard/application/index.js';

async function render(source: string) {
  const svg = readWhiteboardSvgImage(source);
  if (!svg) {
    return [];
  }

  const images = [];
  for (const edge of svgPreviewEdges) {
    const png = await renderSvgPreviewPng(svg.markup, edge);
    if (png) {
      images.push({ edge, png });
    }
  }

  return images;
}

const channel = parentPort;
if (!channel) {
  throw new Error('The SVG preview renderer requires a worker channel.');
}

channel.on('message', (source: string) => {
  render(source)
    .then((images) => channel.postMessage({ images }))
    .catch((error: unknown) =>
      channel.postMessage({ error: error instanceof Error ? error.name : 'UnknownError' }),
    );
});
