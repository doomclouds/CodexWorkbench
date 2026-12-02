import { legacyResourceSpans } from './legacy-resource-spans.js';

const maximumSourceBytes = 900 * 1024;
const chunkSize = 24 * 1024;
const encoder = new TextEncoder();
const mediaType = /^(?:audio|image|video)\/[a-z0-9][a-z0-9+.-]*$/iu;
const oversizedSource =
  '复制素材会让 HTML 页面超过 900 KiB。请减小源文件或素材体积后重试，原白板内容已保留。';
const unavailableAsset = '无法读取旧白板素材。请确认素材仍可访问后重试，原白板内容已保留。';

interface LegacyHtmlAsset {
  readonly mimeType: string;
  readonly content: Uint8Array;
}

export type ReadLegacyHtmlAsset = (
  boardId: string,
  source: string,
) => Promise<LegacyHtmlAsset | undefined>;

interface LegacyCopyInput {
  readonly boardId: string;
  readonly source: string;
  readonly readAsset?: ReadLegacyHtmlAsset;
}

function inlineMedia({ mimeType, content }: LegacyHtmlAsset) {
  let binary = '';
  for (let offset = 0; offset < content.length; offset += chunkSize) {
    binary += String.fromCharCode(...content.subarray(offset, offset + chunkSize));
  }

  return 'data:' + mimeType + ';base64,' + btoa(binary).replace(/=+$/u, '');
}

async function prepareAsset(read: ReadLegacyHtmlAsset, boardId: string, source: string) {
  const asset = await read(boardId, source).catch((cause: unknown) => {
    throw new Error(unavailableAsset, { cause });
  });

  if (!asset?.content.length || !mediaType.test(asset.mimeType)) {
    throw new Error(unavailableAsset);
  }
  if (asset.content.length > maximumSourceBytes) {
    throw new Error(oversizedSource);
  }

  return inlineMedia(asset);
}

export async function copyLegacyHtmlSource({ boardId, source, readAsset }: LegacyCopyInput) {
  let byteLength = encoder.encode(source).byteLength;
  if (byteLength > maximumSourceBytes) {
    throw new Error(oversizedSource);
  }

  const references = legacyResourceSpans(source, boardId);
  if (!references.length) {
    return source;
  }
  if (!readAsset) {
    throw new Error(unavailableAsset);
  }

  const inlined = new Map<string, string>();
  const output: string[] = [];
  let offset = 0;
  for (const reference of references) {
    const { start, end, source: asset } = reference;
    const encoded = inlined.get(asset) ?? (await prepareAsset(readAsset, boardId, asset));
    inlined.set(asset, encoded);
    byteLength += encoded.length - (end - start);
    if (byteLength > maximumSourceBytes) {
      throw new Error(oversizedSource);
    }

    output.push(source.slice(offset, start), encoded);
    offset = end;
  }

  output.push(source.slice(offset));
  return output.join('');
}
