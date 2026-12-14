import { buildHtmlDownload } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';
import { htmlResourceSpans } from './html-resource-spans.js';
import type { HtmlPageSnapshot } from './contracts.js';

interface HtmlPageAsset {
  readonly mimeType: string;
  readonly content: Uint8Array;
}

export type ReadHtmlPageAsset = (
  boardId: string,
  source: string,
  signal?: AbortSignal,
) => Promise<HtmlPageAsset | undefined>;

const managedAsset =
  /^(?:\/|(?:\.{1,2}\/)*)(studio-archive-assets\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{1,128})$/u;
const mediaType = /^(?:image|video|audio)\/[a-z0-9.+-]+$/iu;
const maximumEncodedCharacters = 64 * 1024 * 1024;

function assertPackageSize(characters: number) {
  if (characters > maximumEncodedCharacters) {
    throw new Error('页面及其素材过大。请缩小素材后重新下载。');
  }
}

export function encodeAsset(bytes: Uint8Array) {
  const native = bytes as Uint8Array & { toBase64?: () => string };
  if (native.toBase64) {
    return native.toBase64();
  }

  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }

  return btoa(binary);
}

export async function createHtmlPageDownload(
  page: HtmlPageSnapshot,
  readAsset?: ReadHtmlPageAsset,
  signal?: AbortSignal,
) {
  const chunks: string[] = [];
  const assets = new Map<string, string>();
  let length = page.source.length;
  let offset = 0;
  for (const span of htmlResourceSpans(page.source)) {
    signal?.throwIfAborted();
    const url = span.source.trim();
    if (url.startsWith('#') || url.toLowerCase().startsWith('data:')) {
      continue;
    }

    const [, path, boardId] = managedAsset.exec(url) ?? [];
    if (!path || !boardId) {
      throw new Error('无法随页面离线导出资源「' + url.slice(0, 120) + '」。请将它嵌入页面。');
    }

    const source = '/' + path;
    let embedded = assets.get(source);
    if (!embedded) {
      const asset = await readAsset?.(boardId, source, signal);
      if (!asset?.content.length || !mediaType.test(asset.mimeType)) {
        throw new Error('无法读取 Studio 素材「' + source + '」。请检查素材是否仍可访问。');
      }

      assertPackageSize(length + Math.ceil(asset.content.length / 3) * 4);
      embedded = 'data:' + asset.mimeType + ';base64,' + encodeAsset(asset.content);
      assets.set(source, embedded);
    }

    length += embedded.length - span.source.length;
    assertPackageSize(length);
    chunks.push(page.source.slice(offset, span.start), embedded);
    offset = span.end;
  }

  signal?.throwIfAborted();
  const source = chunks.join('') + page.source.slice(offset);
  const title = page.entry.title
    .replace(/[^\p{L}\p{N} _.()-]/gu, '-')
    .replace(/^[ .]+|[ .]+$/gu, '');

  return {
    filename: (title || 'HTML 页面') + '-r' + String(page.revision) + '.html',
    mimeType: 'text/html',
    content: new TextEncoder().encode(buildHtmlDownload(source)),
  };
}
