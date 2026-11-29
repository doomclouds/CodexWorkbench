import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { readStaticStylesheet, staticAttribute, staticElementStyle } from './export-static-css.js';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Styles = NonNullable<ReturnType<typeof staticElementStyle>>;
type Rules = NonNullable<ReturnType<typeof readStaticStylesheet>>;

interface Font {
  readonly size: number;
  readonly family: string;
  readonly weight: string;
  readonly color: string;
  readonly alignment: string;
  readonly lineHeight: number;
}

interface Spacing {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

interface Box {
  readonly markup: string;
  readonly height: number;
  readonly margin: Spacing;
}

interface RenderContext {
  readonly rules: Rules;
  readonly prefix: string;
  remaining: number;
}

const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const svgNamespace = 'http://www.w3.org/2000/svg';
const htmlBlocks = new Set(
  'body main article section header footer div p h1 h2 h3 h4 h5 h6'.split(' '),
);
const htmlAttributes = new Set('class id style lang title role xmlns'.split(' '));
const headingScale = [2, 1.5, 1.17, 1, 0.83, 0.67];
const headingMargins = [0.67, 0.83, 1, 1.33, 1.67, 2.33];
const alignmentOffsets: Readonly<Record<string, number>> = { center: 0.5, right: 1 };
const svgTags = new Set(
  'svg rect circle ellipse line path polyline polygon g title desc text tspan defs clipPath marker pattern linearGradient radialGradient stop use'.split(
    ' ',
  ),
);
const svgAttributes = new Set(
  'x y x1 x2 y1 y2 cx cy rx ry r fx fy width height viewBox preserveAspectRatio fill fill-opacity fill-rule d points stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset stroke-miterlimit stroke-linecap stroke-linejoin opacity transform font-family font-size font-weight text-anchor dominant-baseline dx dy clip-path marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY orient gradientUnits gradientTransform patternUnits patternContentUnits patternTransform offset stop-color stop-opacity'.split(
    ' ',
  ),
);
const svgReference = /^url\(\s*#([\w:-]{1,128})\s*\)$/u;
const validId = /^[\w:-]{1,128}$/u;
const svgValue = /^[\w .,#+%()-]{1,4096}$/u;
const values = { top: 0, right: 0, bottom: 0, left: 0 };
const defaultFont = {
  size: 16,
  family: 'Arial, sans-serif',
  weight: 'normal',
  color: '#2d3142',
  lineHeight: 1.2,
  alignment: 'left',
};

function escapeXml(text: string) {
  return text
    .replace(/[\p{Cc}\p{Cs}\ufffe\uffff]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function isElement(node: Node): node is Element {
  return 'tagName' in node;
}

function nodesOf(element: Element) {
  return element.childNodes.filter(
    (node) => isElement(node) || ('value' in node && node.value.trim()),
  );
}

function childOf(nodes: readonly Node[], name: string) {
  return nodes.find((node): node is Element => isElement(node) && node.tagName === name);
}

function textOf(nodes: readonly Node[]) {
  return nodes.map((node) => ('value' in node ? node.value : '')).join('');
}

function htmlAttributeAllowed({ name, value }: Element['attrs'][number]) {
  if (name === 'xmlns') {
    return value === htmlNamespace;
  }

  return htmlAttributes.has(name) || name.startsWith('aria-') || name.startsWith('data-');
}

function length(value: string | undefined, fallback = 0) {
  return value === undefined ? fallback : Number.parseFloat(value);
}

function widthOf(value: string | undefined, basis: number) {
  return value?.endsWith('%') ? (length(value) * basis) / 100 : length(value, basis);
}

function spacing(style: Styles, property: 'margin' | 'padding', vertical = 0): Spacing {
  return {
    top: length(style.get(property + '-top'), vertical),
    right: length(style.get(property + '-right')),
    bottom: length(style.get(property + '-bottom'), vertical),
    left: length(style.get(property + '-left')),
  };
}

function styledFont(inherited: Font, style: Styles, heading: number): Font {
  const size = length(style.get('font-size'), inherited.size * (headingScale[heading] ?? 1));
  const chosenLineHeight = style.get('line-height');
  const lineHeight = chosenLineHeight?.endsWith('px')
    ? length(chosenLineHeight) / size
    : length(chosenLineHeight === 'normal' ? undefined : chosenLineHeight, inherited.lineHeight);

  return {
    size,
    color: style.get('color') ?? inherited.color,
    family: style.get('font-family') ?? inherited.family,
    weight: style.get('font-weight') ?? (heading >= 0 ? 'bold' : inherited.weight),
    alignment: style.get('text-align') ?? inherited.alignment,
    lineHeight,
  };
}

function rect(width: number, height: number, fill: string | undefined) {
  return fill && fill !== 'transparent'
    ? `<rect width="${width}" height="${height}" fill="${fill}"/>`
    : '';
}

function reposition(markup: string, x: number, y: number) {
  return x || y ? `<g transform="translate(${x} ${y})">${markup}</g>` : markup;
}

function paintText(value: string, font: Font, x: number, y: number) {
  return `<text x="${x}" y="${y}" fill="${font.color}" font-size="${font.size}" font-family="${escapeXml(font.family)}" font-weight="${font.weight}" xml:space="preserve">${escapeXml(value)}</text>`;
}

function textWidth(text: string, size: number) {
  return Array.from(text).reduce(
    (width, char) => width + (char.codePointAt(0)! > 255 ? size : size * 0.65),
    0,
  );
}

function decoration(
  element: Element,
  side: 'before' | 'after',
  font: Font,
  context: RenderContext,
) {
  const style = staticElementStyle(element, context.rules, side)!;
  const content = style.get('content');
  if (!content || content === 'none' || style.get('display') === 'none') {
    return { width: 0, height: 0, markup: '' };
  }
  if (
    style.get('display') !== 'inline-block' ||
    [...style.values()].some((value) => value.endsWith('%'))
  ) {
    return undefined;
  }

  const localFont = styledFont(font, style, -1);
  const text = content.slice(1, -1);
  const width = length(style.get('width'), textWidth(text, localFont.size));
  const height = length(style.get('height'), localFont.size * localFont.lineHeight);
  const pad = spacing(style, 'padding');
  const margin = spacing(style, 'margin');
  const outerWidth = width + pad.left + pad.right;
  const outerHeight = height + pad.top + pad.bottom;
  const letters = text ? paintText(text, localFont, pad.left, pad.top + localFont.size) : '';
  const markup = rect(outerWidth, outerHeight, style.get('background-color')) + letters;

  return {
    width: outerWidth + margin.left + margin.right,
    height: outerHeight + margin.top + margin.bottom,
    markup: reposition(markup, margin.left, margin.top),
  };
}

function line(element: Element, text: string, width: number, font: Font, context: RenderContext) {
  const before = decoration(element, 'before', font, context);
  const after = decoration(element, 'after', font, context);
  if (!before || !after) {
    return undefined;
  }

  const textExtent = textWidth(text, font.size);
  const extent = textExtent + before.width + after.width;
  if (extent > width || !Number.isFinite(font.lineHeight) || font.size > 96) {
    return undefined;
  }

  const lineHeight = text ? font.size * font.lineHeight : 0;
  const height = Math.max(lineHeight, before.height, after.height);
  const baseline = Math.max((height + font.size) / 2 - 2, before.height, after.height);
  const x = (width - extent) * (alignmentOffsets[font.alignment] ?? 0);
  const letters = text ? paintText(text, font, x + before.width, baseline) : '';
  const marker = reposition(before.markup, x, Math.max(0, baseline - before.height));
  const tail = reposition(
    after.markup,
    x + before.width + textExtent,
    Math.max(0, baseline - after.height),
  );

  return { height, markup: marker + letters + tail };
}

function hasGeneratedContent(element: Element, rules: Rules) {
  return (['before', 'after'] as const).some((side) => {
    const style = staticElementStyle(element, rules, side);
    const content = style?.get('content');

    return content && content !== 'none' && style?.get('display') !== 'none';
  });
}

function stack(
  elements: readonly Element[],
  width: number,
  font: Font,
  context: RenderContext,
  depth: number,
) {
  const layers: string[] = [];
  let y = 0;
  let previous = 0;
  for (const element of elements) {
    const child = block(element, width, font, context, depth + 1);
    if (!child) {
      return undefined;
    }

    y += Math.max(previous, child.margin.top);
    if (child.markup) {
      layers.push(reposition(child.markup, child.margin.left, y));
    }
    y += child.height;
    previous = child.margin.bottom;
  }

  return { height: y + previous, markup: layers.join('') };
}

function svgAttribute({ name, value }: Element['attrs'][number], prefix: string) {
  if (name === 'id' && validId.test(value)) {
    return ` id="${prefix}${value}"`;
  }
  if (name === 'href' && value.startsWith('#') && validId.test(value.slice(1))) {
    return ` href="#${prefix}${value.slice(1)}"`;
  }
  if (name === 'xmlns' && value === svgNamespace) {
    return '';
  }
  if (name.startsWith('aria-') || name.startsWith('data-') || name === 'role') {
    return '';
  }
  if (!svgAttributes.has(name)) {
    return undefined;
  }

  const reference = svgReference.exec(value)?.[1];
  if (reference) {
    return ` ${name}="url(#${prefix}${reference})"`;
  }

  return svgValue.test(value) && !/url\s*\(/iu.test(value)
    ? ` ${name}="${escapeXml(value)}"`
    : undefined;
}

function embeddedHtmlSvg(element: Element, font: Font, context: RenderContext, depth: number) {
  const {
    x = '0',
    y = '0',
    width = '',
    height = '',
  } = Object.fromEntries(element.attrs.map(({ name, value }) => [name, value]));

  if (element.attrs.some(({ name }) => !['x', 'y', 'width', 'height'].includes(name))) {
    return undefined;
  }
  if (![x, y, width, height].every((number) => /^\d+(?:\.\d+)?$/u.test(number))) {
    return undefined;
  }

  const children = nodesOf(element);
  const placed = children.every(isElement) && stack(children, Number(width), font, context, depth);

  return placed
    ? `<svg x="${x}" y="${y}" width="${width}" height="${height}" overflow="hidden">${placed.markup}</svg>`
    : undefined;
}

function staticSvg(
  element: Element,
  font: Font,
  context: RenderContext,
  depth: number,
  size?: { width: number; height: number },
): string | undefined {
  if (depth > 16 || context.remaining-- <= 0) {
    return undefined;
  }
  if (element.tagName === 'foreignObject') {
    return embeddedHtmlSvg(element, font, context, depth);
  }
  if (!svgTags.has(element.tagName) || element.namespaceURI !== svgNamespace) {
    return undefined;
  }

  const attrs = size
    ? element.attrs.filter(({ name }) => !['width', 'height', 'style'].includes(name))
    : element.attrs;
  const attributes = attrs.map((attribute) => svgAttribute(attribute, context.prefix));
  if (attributes.includes(undefined)) {
    return undefined;
  }

  const nodes = nodesOf(element);
  const layers = nodes.map((node) =>
    isElement(node) ? staticSvg(node, font, context, depth + 1) : escapeXml(textOf([node])),
  );

  if (layers.includes(undefined)) {
    return undefined;
  }

  const { tagName } = element;
  const extents = size ? ` width="${size.width}" height="${size.height}"` : '';

  return `<${tagName}${extents}${attributes.join('')}>${layers.join('')}</${tagName}>`;
}

function svgBox(
  element: Element,
  available: number,
  font: Font,
  context: RenderContext,
  depth: number,
): Box | undefined {
  const style = staticElementStyle(element, context.rules);
  if (
    !style ||
    [...style.keys()].some(
      (name) => !/^(?:width|height|display|margin-(?:top|right|bottom|left))$/u.test(name),
    )
  ) {
    return undefined;
  }
  if (style.get('display') === 'none') {
    return { markup: '', height: 0, margin: values };
  }

  const margin = spacing(style, 'margin');
  const basis = available - margin.left - margin.right;
  const declaredWidth = style.get('width') ?? staticAttribute(element, 'width');
  const declaredHeight = style.get('height') ?? staticAttribute(element, 'height');
  if (!declaredWidth || !declaredHeight || declaredHeight.endsWith('%')) {
    return undefined;
  }

  const width = widthOf(declaredWidth, basis);
  const height = length(declaredHeight, NaN);
  const validWidth = width > 0 && width <= 4096;
  const validHeight = height > 0 && height <= 4096;
  if (!validWidth || !validHeight) {
    return undefined;
  }

  const markup = staticSvg(element, font, context, depth, { width, height });

  return markup === undefined ? undefined : { markup, height, margin };
}

function htmlContent(
  element: Element,
  width: number,
  font: Font,
  context: RenderContext,
  depth: number,
) {
  const children = nodesOf(element).filter(
    (node) => !isElement(node) || element.tagName !== 'body' || node.tagName !== 'style',
  );

  if (children.every(isElement) && children.length) {
    return hasGeneratedContent(element, context.rules)
      ? undefined
      : stack(children, width, font, context, depth);
  }
  if (children.some(isElement)) {
    return undefined;
  }

  return line(element, textOf(children).replace(/\s+/gu, ' ').trim(), width, font, context);
}

function bodyWidth(style: Styles, available: number, margin: Spacing, padding: Spacing) {
  const horizontalPadding = padding.left + padding.right;
  const basis = available - margin.left - margin.right;
  const declaredWidth = style.get('width');
  const width = widthOf(declaredWidth, basis);
  const borderBox = style.get('box-sizing') !== 'content-box' || declaredWidth === undefined;

  return borderBox ? width - horizontalPadding : width;
}

function bodyHeight(style: Styles, padding: Spacing, contentHeight: number) {
  const verticalPadding = padding.top + padding.bottom;
  const specifiedHeight = style.get('height');
  const minHeight = style.get('min-height');
  if (specifiedHeight?.endsWith('%') || minHeight?.endsWith('%')) {
    return undefined;
  }

  const verticalAdjustment = style.get('box-sizing') === 'content-box' ? verticalPadding : 0;
  const fixedHeight = specifiedHeight
    ? length(specifiedHeight) + verticalAdjustment
    : contentHeight + verticalPadding;
  const minimum = minHeight ? length(minHeight) + verticalAdjustment : 0;

  return Math.max(fixedHeight, minimum);
}

function block(
  element: Element,
  available: number,
  inherited: Font,
  context: RenderContext,
  depth: number,
): Box | undefined {
  if (depth > 16 || context.remaining-- <= 0) {
    return undefined;
  }
  if (element.tagName === 'svg' && element.namespaceURI === svgNamespace) {
    return svgBox(element, available, inherited, context, depth);
  }
  if (!htmlBlocks.has(element.tagName) || !element.attrs.every(htmlAttributeAllowed)) {
    return undefined;
  }

  const style = staticElementStyle(element, context.rules);
  if (!style || style.get('display') === 'inline-block' || style.has('content')) {
    return undefined;
  }
  if (style.get('display') === 'none') {
    return { markup: '', height: 0, margin: values };
  }

  const heading = /^h[1-6]$/u.test(element.tagName) ? Number(element.tagName[1]) - 1 : -1;
  const font = styledFont(inherited, style, heading);
  const uaMargin = element.tagName === 'p' ? font.size : (headingMargins[heading] ?? 0) * font.size;
  const margin = spacing(style, 'margin', uaMargin);
  const padding = spacing(style, 'padding');
  const innerWidth = bodyWidth(style, available, margin, padding);
  if (innerWidth <= 0) {
    return undefined;
  }

  const content = htmlContent(element, innerWidth, font, context, depth);
  if (!content) {
    return undefined;
  }

  const height = bodyHeight(style, padding, content.height);
  if (height === undefined) {
    return undefined;
  }

  const boxWidth = innerWidth + padding.left + padding.right;
  const paper = rect(boxWidth, height, style.get('background-color'));

  return { markup: paper + reposition(content.markup, padding.left, padding.top), height, margin };
}

function documentRules(head: Element | undefined, body: Element) {
  const nodes = [
    ...(head ? nodesOf(head) : []),
    ...nodesOf(body).filter((node) => isElement(node) && node.tagName === 'style'),
  ];
  const rules: Rules[number][] = [];
  for (const node of nodes) {
    if (!isElement(node)) {
      return undefined;
    }
    if (
      node.tagName === 'title' ||
      (node.tagName === 'meta' && staticAttribute(node, 'http-equiv') === undefined)
    ) {
      continue;
    }

    const parsed = node.tagName === 'style' && readStaticStylesheet(textOf(node.childNodes));
    if (!parsed) {
      return undefined;
    }

    rules.push(...parsed);
  }

  return rules.length <= 48 ? rules : undefined;
}

export function staticEmbedVector(source: string, width: number, height: number, index: number) {
  const validSize = width > 0 && height > 0 && Math.max(width, height) <= 4096;
  if (!validSize || !source.length || source.length > 48_000) {
    return undefined;
  }
  if (/<script(?:\s|[/>])/iu.test(source)) {
    return undefined;
  }

  const document = parse(source);
  const html = childOf(document.childNodes, 'html');
  const head = html && childOf(html.childNodes, 'head');
  const body = html && childOf(html.childNodes, 'body');
  if (!html || !body || !html.attrs.every(htmlAttributeAllowed)) {
    return undefined;
  }

  const rules = documentRules(head, body);
  const style = rules && staticElementStyle(html, rules);
  if (
    !rules ||
    !style ||
    [...style.keys()].some(
      (name) =>
        !/^(?:background-color|color|font-size|font-family|font-weight|line-height|text-align)$/u.test(
          name,
        ),
    )
  ) {
    return undefined;
  }
  if (hasGeneratedContent(html, rules)) {
    return undefined;
  }

  const context = { rules, prefix: `export-html-${index}-`, remaining: 250 };
  const content = block(body, width, styledFont(defaultFont, style, -1), context, 0);
  if (!content) {
    return undefined;
  }

  const background = rect(width, height, style.get('background-color') ?? '#f5f5f5');

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" overflow="hidden">${background}${reposition(content.markup, content.margin.left, content.margin.top)}</svg>`;
}
