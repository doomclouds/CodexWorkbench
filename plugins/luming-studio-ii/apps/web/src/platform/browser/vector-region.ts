import { captureScriptedRaster } from './vector-scripted-capture.js';
import { freezeVideoFrame } from './vector-video.js';

const regionPolicy =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; base-uri 'none'; form-action 'none'\">";
const removeElements = [
  'script',
  'style',
  'link',
  'meta',
  'base',
  'iframe',
  'object',
  'embed',
  'applet',
  'animate',
  'animateColor',
  'animateMotion',
  'animateTransform',
  'set',
  'discard',
].join(', ');
const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const paintMarker = 'data-studio-export-pseudo';
const styleUrl = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/giu;
const maxRegionNodes = 5_000;
const activeAttributes = new Set([
  'action',
  'autofocus',
  'background',
  'data',
  'formaction',
  'href',
  'ping',
  'poster',
  'src',
  'srcdoc',
  'srcset',
  'target',
  'xlink:href',
  'xml:base',
]);

export function loadRenderResource(
  element: HTMLIFrameElement | HTMLImageElement,
  start: () => void,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    function cleanup() {
      element.removeEventListener('load', loaded);
      element.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
    }

    function loaded() {
      cleanup();
      resolve();
    }

    function failed() {
      cleanup();
      reject(new Error('浏览器无法完成图片排版。'));
    }

    function aborted() {
      cleanup();
      reject(signal.reason);
    }

    element.addEventListener('load', loaded);
    element.addEventListener('error', failed);
    signal.addEventListener('abort', aborted, { once: true });
    try {
      start();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

function keepInlineResource(value: string): boolean {
  const reference = value.trim();

  return reference.startsWith('#') || /^data:image\//iu.test(reference);
}

function hasSafeImageReference(element: Element, name: string, value: string): boolean {
  const tag = element.localName;
  if (tag === 'img' && name === 'src') {
    return /^data:image\//iu.test(value.trim());
  }

  if (name === 'href' || name === 'xlink:href') {
    if (tag === 'image' || tag === 'feImage') {
      return keepInlineResource(value);
    }

    return tag === 'use' && value.trim().startsWith('#');
  }

  return false;
}

function hasExternalResource(value: string): boolean {
  for (const [, doubleQuoted, singleQuoted, bare] of value.matchAll(styleUrl)) {
    if (!keepInlineResource(doubleQuoted ?? singleQuoted ?? bare ?? '')) {
      return true;
    }
  }

  return false;
}

function frozenStyle(style: CSSStyleDeclaration) {
  const rules: string[] = [];
  for (const property of style) {
    const value = style.getPropertyValue(property);
    if (!property.startsWith('--') && !hasExternalResource(value)) {
      rules.push(property + ':' + value);
    }
  }
  rules.push('animation:none', 'transition:none');

  return rules.join(';');
}

function freezeStyle(view: Window, original: Element, copy: Element) {
  copy.setAttribute('style', frozenStyle(view.getComputedStyle(original)));
  copy.removeAttribute(paintMarker);

  for (const { name, value } of [...copy.attributes]) {
    const active = activeAttributes.has(name.toLowerCase());
    const unsafeReference = active && !hasSafeImageReference(copy, name, value);
    if (/^on/iu.test(name) || unsafeReference || hasExternalResource(value)) {
      copy.removeAttribute(name);
    }
  }
}

function freezePseudo(view: Window, original: Element, copy: Element, marker: string) {
  const rules: string[] = [];
  for (const pseudo of ['::before', '::after']) {
    const style = view.getComputedStyle(original, pseudo);
    if (style.display === 'none' || style.content === 'none' || style.content === 'normal') {
      continue;
    }

    copy.setAttribute(paintMarker, marker);
    rules.push(`[${paintMarker}="${marker}"]${pseudo}{${frozenStyle(style)}}`);
  }

  return rules;
}

function serializeRegion(body: HTMLElement, view: Window, region: BrowserVectorRegion) {
  const elements = body.querySelectorAll('*');
  if (elements.length > maxRegionNodes) {
    throw new Error('HTML 区域内容过多，无法导出为图片。请缩小导出范围或导出 HTML。');
  }

  const clone = body.cloneNode(true) as HTMLElement;
  const originalRoot = body.ownerDocument.documentElement;
  const root = originalRoot.cloneNode(false) as HTMLElement;
  const copies = clone.querySelectorAll('*');
  const rules: string[] = [];
  function freeze(original: Element, copy: Element, suffix: string | number) {
    freezeStyle(view, original, copy);
    rules.push(...freezePseudo(view, original, copy, `${region.index}-${suffix}`));
  }

  elements.forEach((element, index) => {
    const copy = copies[index];
    if (copy) {
      freeze(element, copy, index);
    }
  });
  freeze(body, clone, 'body');
  freeze(originalRoot, root, 'root');
  clone.querySelectorAll(removeElements).forEach((element) => element.remove());
  root.setAttribute('xmlns', htmlNamespace);
  root.setAttribute('inert', '');
  root.style.minWidth = region.width + 'px';
  root.style.minHeight = region.height + 'px';
  if (root.style.display === 'block') {
    root.style.display = 'flow-root';
  }
  if (rules.length) {
    const style = body.ownerDocument.createElement('style');
    style.textContent = rules.join('\n');
    root.append(style);
  }
  root.append(clone);

  return new XMLSerializer().serializeToString(root);
}

interface BrowserVectorRegion {
  readonly index: number;
  readonly html: string;
  readonly width: number;
  readonly height: number;
  readonly scripted?: boolean;
}

export async function captureVectorRegion(
  region: BrowserVectorRegion,
  signal: AbortSignal,
): Promise<string> {
  const { html, width, height } = region;
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', region.scripted ? 'allow-scripts' : 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.inert = true;
  frame.style.cssText = [
    'position:fixed',
    'left:-100000px',
    'top:0',
    'border:0',
    'pointer-events:none',
    'opacity:0',
    'width:' + width + 'px',
    'height:' + height + 'px',
  ].join(';');

  try {
    if (region.scripted) {
      const raster = await captureScriptedRaster(frame, region, signal);
      const image = new Image();
      await loadRenderResource(
        image,
        () => {
          image.src = raster;
        },
        signal,
      );

      return `<image width="${width}" height="${height}" preserveAspectRatio="none" href="${raster}"/>`;
    }

    frame.srcdoc = '<!doctype html>' + regionPolicy + html.replace(/^\s*<!doctype[^>]*>/iu, '');
    await loadRenderResource(frame, () => document.body.append(frame), signal);
    const body = frame.contentDocument?.body;
    const view = frame.contentWindow;
    if (!body || !view) {
      throw new Error('浏览器无法读取隔离的 HTML 排版。请导出 HTML。');
    }

    for (const video of body.querySelectorAll<HTMLVideoElement>(
      'video[data-studio-export-video]',
    )) {
      await freezeVideoFrame(video, region, signal);
    }
    signal.throwIfAborted();

    return serializeRegion(body, view, region);
  } finally {
    frame.remove();
  }
}
