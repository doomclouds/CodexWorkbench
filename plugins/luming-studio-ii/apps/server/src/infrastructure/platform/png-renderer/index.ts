import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const maxSide = 16_384;
const maxPixels = 32_000_000;
const maxStaticMarkup = 32 * 1024 * 1024;
const svgSourceImage = /href="data:image\/svg\+xml;charset=utf-8,([^"]+)"/gu;

let renderer: Promise<void> | undefined;
let fonts: ReturnType<typeof readFonts> | undefined;

function fileMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

async function readOptional(path: string | URL) {
  try {
    return await readFile(path);
  } catch (error) {
    if (!fileMissing(error)) {
      throw error;
    }

    return undefined;
  }
}

async function initialize() {
  const bundled = await readOptional(new URL('./resvg.wasm', import.meta.url));
  const source =
    bundled ?? (await readFile(new URL(import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm'))));
  await initWasm(source);
}

function fontConfiguration() {
  if (process.platform === 'win32') {
    const directory = join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
    const paths = ['msyh.ttc', 'segoeui.ttf', 'consola.ttf'].map((name) => join(directory, name));

    return { paths, defaultFontFamily: 'Microsoft YaHei' };
  }
  if (process.platform === 'darwin') {
    const paths = [
      '/System/Library/Fonts/PingFang.ttc',
      '/System/Library/Fonts/Supplemental/Arial.ttf',
    ];

    return {
      paths,
      defaultFontFamily: 'PingFang SC',
      fallback: { path: '/System/Library/Fonts/Hiragino Sans GB.ttc', family: 'Hiragino Sans GB' },
    };
  }

  const paths = [
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  ];

  return { paths, defaultFontFamily: 'DejaVu Sans' };
}

async function readFonts() {
  const { paths, defaultFontFamily, fallback } = fontConfiguration();
  const [primary, ...additional] = await Promise.all(paths.map(readOptional));
  const replacement = !primary && fallback ? await readOptional(fallback.path) : undefined;

  return {
    defaultFontFamily: replacement && fallback ? fallback.family : defaultFontFamily,
    fontBuffers: [primary ?? replacement, ...additional].flatMap((bytes) => (bytes ? [bytes] : [])),
  };
}

function validImageSize(width: number, height: number) {
  const validWidth = width > 0 && width <= maxSide;
  const validHeight = height > 0 && height <= maxSide;

  return validWidth && validHeight && width * height <= maxPixels;
}

function canvasSize(svg: string) {
  const dimensions = /^<svg [^>]*\bwidth="([^"]+)" height="([^"]+)"/u.exec(svg);
  const width = Number(dimensions?.[1]);
  const height = Number(dimensions?.[2]);

  return validImageSize(Math.ceil(width), Math.ceil(height)) ? { width, height } : undefined;
}

async function openSvg(svg: string, requireFont: boolean, edge?: number) {
  const size = canvasSize(svg);
  if (!size) {
    return undefined;
  }

  renderer ??= initialize();
  fonts ??= readFonts();
  const [{ fontBuffers, defaultFontFamily }] = await Promise.all([fonts, renderer]);
  if (requireFont && fontBuffers.length === 0 && /<text\b/u.test(svg)) {
    throw new Error('PNG export requires a readable system font for its text.');
  }

  const needsFonts = edge === undefined || /<(?:text|tspan|textPath|use|image)\b/u.test(svg);

  return new Resvg(svg, {
    font: { fontBuffers: needsFonts ? fontBuffers : [], defaultFontFamily },
    fitTo:
      edge === undefined
        ? undefined
        : { mode: size.width >= size.height ? 'width' : 'height', value: edge },
  });
}

function renderPngBytes(resvg: InstanceType<typeof Resvg>): Uint8Array | undefined {
  try {
    if (!validImageSize(resvg.width, resvg.height)) {
      return undefined;
    }

    const image = resvg.render();
    try {
      return Uint8Array.from(image.asPng());
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}

async function outlineEmbeddedSvgText(svg: string): Promise<string | undefined> {
  const replacements = new Map<string, string>();
  let size = svg.length;
  for (const [, encoded] of svg.matchAll(svgSourceImage)) {
    if (!encoded) {
      continue;
    }

    let replacement = replacements.get(encoded);
    if (replacement === undefined) {
      const source = decodeURIComponent(encoded);
      if (!/<text\b/u.test(source)) {
        continue;
      }

      const renderer = await openSvg(source, true);
      if (!renderer) {
        return undefined;
      }

      try {
        replacement = encodeURIComponent(renderer.toString());
        replacements.set(encoded, replacement);
      } finally {
        renderer.free();
      }
    }

    size += replacement.length - encoded.length;
    if (size > maxStaticMarkup) {
      return undefined;
    }
  }

  return replacements.size
    ? svg.replaceAll(
        svgSourceImage,
        (_marker, encoded: string) =>
          'href="data:image/svg+xml;charset=utf-8,' + (replacements.get(encoded) ?? encoded) + '"',
      )
    : svg;
}

export async function renderSvgPng(svg: string): Promise<Uint8Array | undefined> {
  const renderable = await outlineEmbeddedSvgText(svg);
  const resvg = renderable ? await openSvg(renderable, true) : undefined;
  if (!resvg) {
    return undefined;
  }

  return renderPngBytes(resvg);
}

export async function renderSvgPreviewPng(svg: string, edge: number) {
  const resvg = await openSvg(svg, true, edge);

  return resvg && renderPngBytes(resvg);
}

export async function validateSvgUpload(svg: string): Promise<boolean> {
  try {
    const resvg = await openSvg(svg, false);
    if (!resvg) {
      return false;
    }

    try {
      return validImageSize(resvg.width, resvg.height);
    } finally {
      resvg.free();
    }
  } catch (error) {
    if (!(error instanceof Error && error.message.startsWith('SVG data parsing failed'))) {
      throw error;
    }

    return false;
  }
}
