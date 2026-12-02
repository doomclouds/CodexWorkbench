import { renderStandaloneSvg } from './standalone-svg-preview.js';

export interface EmbedOverviewSize {
  readonly width: number;
  readonly height: number;
}

export interface EmbedPreview {
  readonly src: string;
  readonly rasterSize?: EmbedOverviewSize;
}

interface StaticPreview {
  readonly result: EmbedPreview;
  readonly standaloneSvg: boolean;
}

const maxSource = 48_000;
const maxDimension = 4_096;
const maxCachedPreviews = 128;
const maxCachedBytes = 8 * 1024 * 1024;
const cache = new Map<string, { readonly preview?: StaticPreview; readonly bytes: number }>();
let cachedBytes = 0;
const svgNamespace = 'http://www.w3.org/2000/svg';
const allowedTags = new Set(
  'a abbr article aside b bdi bdo blockquote br caption cite code col colgroup dd del dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i img ins kbd li main mark nav ol p pre q rp rt ruby s samp section small span strong style sub sup table tbody td tfoot th thead time title tr u ul var wbr'.split(
    ' ',
  ),
);
const allowedAttributes = new Set(
  'alt class colspan datetime dir height id lang rowspan scope span start style title type value width'.split(
    ' ',
  ),
);
const allowedSvgTags = new Set(
  'circle clipPath defs desc ellipse g line linearGradient marker mask path pattern polygon polyline radialGradient rect stop style svg text title tspan'.split(
    ' ',
  ),
);
const allowedSvgAttributes = new Set(
  'alignment-baseline class clip-path clip-rule clipPathUnits color cx cy d dominant-baseline dx dy fill fill-opacity fill-rule font-family font-size font-style font-weight fx fy gradientTransform gradientUnits height id marker-end marker-mid marker-start markerHeight markerUnits markerWidth mask maskContentUnits maskUnits offset opacity orient paint-order pathLength patternContentUnits patternTransform patternUnits points preserveAspectRatio r refX refY role rx ry stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width style text-anchor textLength lengthAdjust transform vector-effect viewBox width x x1 x2 xmlns y y1 y2'.split(
    ' ',
  ),
);
const defaultStyle =
  'html{color-scheme:light;background:#f5f5f5;color:#2d3142}body{margin:0;font-family:Arial,"Microsoft YaHei",sans-serif}*{box-sizing:border-box}svg{max-width:100%}';
const unsupportedCss =
  /[@\\]|\b(?:url|image-set|element|paint|expression)\s*\(|\banimation(?:-[a-z-]+)?\s*:|(?:\d|\.)\s*[dsl]?v(?:w|h|i|b|min|max)\b/iu;
const localPaint = /\burl\s*\(\s*(["']?)#[A-Za-z\d_.:-]+\1\s*\)/giu;
const htmlRootSelector = /(^|\})(\s*):root(?=\s*\{)/giu;
const inlineImage = /^data:image\/(?:png|jpeg|webp|avif|bmp);base64,[A-Za-z\d+/]+={0,2}$/u;
const unstableDocument =
  /<(?:base|iframe|frame|frameset|object|embed|applet|portal|link|script|noscript|template|form|audio|video|source|picture|input|textarea|select|button)(?=[\s/>])/iu;

function supportedStyle(value: string) {
  return !unsupportedCss.test(value.replace(localPaint, ''));
}

function supportedAttributes(element: Element) {
  const svg = element.namespaceURI === svgNamespace;
  const supported = svg ? allowedSvgAttributes : allowedAttributes;
  for (const { name, value } of element.attributes) {
    const htmlImageSource = !svg && name === 'src' && element.localName === 'img';
    if (htmlImageSource && inlineImage.test(value)) {
      continue;
    }
    if ((svg || name === 'style') && !supportedStyle(value)) {
      return false;
    }
    if (!supported.has(name) && !name.startsWith('data-') && !name.startsWith('aria-')) {
      return false;
    }
  }

  return true;
}

function supportedMetadata(element: Element) {
  if (element.hasAttribute('charset')) {
    return element.attributes.length === 1;
  }

  return (
    element.attributes.length === 2 &&
    element.getAttribute('name')?.toLowerCase() === 'viewport' &&
    element.hasAttribute('content')
  );
}

function supportedTree(elements: NodeListOf<Element>) {
  if (elements.length > 300) {
    return false;
  }

  for (const element of elements) {
    if (element.localName === 'meta') {
      if (!supportedMetadata(element)) {
        return false;
      }

      continue;
    }
    if (element.localName === 'style' && !supportedStyle(element.textContent ?? '')) {
      return false;
    }

    const tags = element.namespaceURI === svgNamespace ? allowedSvgTags : allowedTags;
    if (!tags.has(element.localName) || !supportedAttributes(element)) {
      return false;
    }
  }

  return true;
}

function parseStaticDocument(source: string) {
  const template = document.createElement('template');
  template.innerHTML = source;
  if (!supportedTree(template.content.querySelectorAll('*'))) {
    return undefined;
  }

  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const shell = [parsed.documentElement, parsed.head, parsed.body];
  if (
    shell.some((element) =>
      [...element.attributes].some(({ name }) => name !== 'lang' && name !== 'dir'),
    )
  ) {
    return undefined;
  }
  if (!supportedTree(parsed.querySelectorAll('head *, body *'))) {
    return undefined;
  }

  return parsed;
}

function onlyContentElement(container: Element) {
  const element = container.firstElementChild;
  if (!element || element.nextElementSibling) {
    return undefined;
  }

  const hasText = [...container.childNodes].some(
    (node) => node.nodeType === node.TEXT_NODE && node.textContent?.trim(),
  );

  return hasText ? undefined : element;
}

function findStandaloneSvg(parsed: Document) {
  const element = onlyContentElement(parsed.body);
  const svg = element?.localName === 'main' ? onlyContentElement(element) : element;

  return svg?.namespaceURI === svgNamespace && svg.localName === 'svg' ? svg : undefined;
}

function imageUrl(image: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(image);
}

function renderPreview(parsed: Document, width: number, height: number) {
  parsed.querySelectorAll('meta').forEach((element) => element.remove());
  for (const style of parsed.querySelectorAll('style')) {
    style.textContent = (style.textContent ?? '').replace(htmlRootSelector, '$1$2html');
  }

  const baseStyle = parsed.createElement('style');
  baseStyle.textContent = defaultStyle + `html{min-height:${height}px}`;
  parsed.head.prepend(baseStyle);
  const xml = new XMLSerializer().serializeToString(parsed.documentElement);
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f5f5f5"/><foreignObject width="${width}" height="${height}">${xml}</foreignObject></svg>`;

  return imageUrl(image);
}

function cachePreview(key: string, preview: StaticPreview | undefined) {
  const bytes = 2 * (key.length + (preview?.result.src.length ?? 0));
  if (bytes > maxCachedBytes) {
    return;
  }

  while (cache.size >= maxCachedPreviews || cachedBytes + bytes > maxCachedBytes) {
    const oldest = cache.entries().next().value;
    if (!oldest) {
      break;
    }

    cache.delete(oldest[0]);
    cachedBytes -= oldest[1].bytes;
  }
  cache.set(key, { preview, bytes });
  cachedBytes += bytes;
}

function previewForDocument(
  parsed: Document,
  width: number,
  height: number,
  standaloneSvgOnly: boolean,
): StaticPreview | undefined {
  const svg = findStandaloneSvg(parsed);
  const rasterSource = svg && renderStandaloneSvg(parsed, svg, width, height);
  const standaloneSvg = Boolean(svg && (rasterSource || !parsed.querySelector('style')));
  if (standaloneSvgOnly && !standaloneSvg) {
    return undefined;
  }

  return {
    result: rasterSource
      ? { src: imageUrl(rasterSource), rasterSize: { width, height } }
      : { src: renderPreview(parsed, width, height) },
    standaloneSvg,
  };
}

function readStaticPreview(
  source: string | undefined,
  size: EmbedOverviewSize,
  standaloneSvgOnly: boolean,
) {
  const width = Math.round(size.width) - 2;
  const height = Math.round(size.height) - 2;
  if (!source || source.length > maxSource || typeof document === 'undefined') {
    return undefined;
  }

  const validWidth = width > 0 && width <= maxDimension;
  const validHeight = height > 0 && height <= maxDimension;
  if (!validWidth || !validHeight) {
    return undefined;
  }
  if (unstableDocument.test(source)) {
    return undefined;
  }

  const key = `${width}:${height}:${source}`;
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return cached.preview;
  }

  const parsed = parseStaticDocument(source);
  const preview = parsed && previewForDocument(parsed, width, height, standaloneSvgOnly);
  if (parsed && standaloneSvgOnly && !preview) {
    return undefined;
  }

  cachePreview(key, preview);

  return preview;
}

export function embedOverviewPreview(
  source: string | undefined,
  size: EmbedOverviewSize,
  mode: 'overview' | 'standalone-svg' = 'overview',
): EmbedPreview | undefined {
  const standaloneSvgOnly = mode === 'standalone-svg';
  if (standaloneSvgOnly && (!source || !/<svg(?=[\s/>])/iu.test(source))) {
    return undefined;
  }

  const preview = readStaticPreview(source, size, standaloneSvgOnly);

  return standaloneSvgOnly && !preview?.standaloneSvg ? undefined : preview?.result;
}
