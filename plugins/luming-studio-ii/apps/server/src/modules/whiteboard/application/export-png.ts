import {
  maxExportFileBytes,
  type BoardExportPngRegion,
  type ExportBoardResult,
} from '../domain/index.js';

export type SvgPngRenderer = (
  svg: string,
  regions?: readonly BoardExportPngRegion[],
) => Promise<Uint8Array | undefined>;

export async function renderExportPng(
  source: ExportBoardResult,
  render: SvgPngRenderer | undefined,
  assertAccess: () => void,
): Promise<ExportBoardResult> {
  if (source.kind === 'browserPng') {
    if (!render || source.regions.some((region) => !region.staticSource || region.scripted)) {
      return source;
    }

    const content = await render(source.svgTemplate, source.regions);
    assertAccess();
    if (!content?.byteLength || content.byteLength > maxExportFileBytes) {
      return source;
    }

    return {
      kind: 'file',
      filename: source.filename,
      revision: source.revision,
      mimeType: 'image/png',
      content,
    };
  }
  if (source.kind !== 'file') {
    return source;
  }
  if (!render) {
    return { kind: 'rejected', reason: 'unsupported' };
  }

  const content = await render(new TextDecoder().decode(source.content));
  if (!content || !content.byteLength || content.byteLength > maxExportFileBytes) {
    return { kind: 'rejected', reason: 'tooLarge' };
  }

  assertAccess();

  return {
    ...source,
    filename: source.filename.slice(0, -4) + '.png',
    mimeType: 'image/png',
    content,
  };
}
