import type { GetSvgPreviewsResponse } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import type { SvgPreviewPage, SvgPreviewTarget } from '../contracts.js';

const pngHeader = [137, 80, 78, 71, 13, 10, 26, 10];
const maxPngBytes = 512 * 1024;

export function readSvgPreviewPage(
  { processedCount, previews }: GetSvgPreviewsResponse,
  targets: readonly SvgPreviewTarget[],
): SvgPreviewPage {
  if (!processedCount || processedCount > targets.length) {
    throw new Error('服务返回的 SVG 预览分页范围无效。');
  }

  const prefix = targets.slice(0, processedCount);
  const seen = new Set<SvgPreviewTarget>();
  let bytes = 0;
  const loaded = previews.map(({ objectId, payloadVersion, edge, png }) => {
    const target = prefix.find(
      (candidate) =>
        candidate.objectId === objectId &&
        candidate.payloadVersion === payloadVersion &&
        candidate.edge === edge,
    );
    bytes += png.byteLength;
    const validPng =
      bytes <= maxPngBytes && pngHeader.every((value, index) => png[index] === value);

    if (!target || seen.has(target) || !validPng) {
      throw new Error('服务返回的 SVG 预览与请求不符。');
    }

    seen.add(target);
    return { ...target, png };
  });

  return { processedCount, previews: loaded };
}
