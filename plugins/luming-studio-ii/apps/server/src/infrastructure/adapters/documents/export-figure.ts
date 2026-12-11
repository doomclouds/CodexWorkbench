import type { DocumentBlock } from '@codexworkbench/luming-studio-ii-contracts/documents/model';
import { readSafeSvgImage } from '@codexworkbench/luming-studio-ii-contracts/svg-image';

type Figure = Extract<DocumentBlock, { kind: 'figure' }>;

const encoder = new TextEncoder();

export function documentFigure(figure: Figure) {
  const safe = readSafeSvgImage(encoder.encode(figure.svg));
  if (!safe) {
    throw new Error('无法导出插图「' + figure.caption + '」。保存的 SVG 无效。');
  }

  return safe;
}
