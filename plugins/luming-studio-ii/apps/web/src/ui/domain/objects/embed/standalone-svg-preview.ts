const svgNamespace = 'http://www.w3.org/2000/svg';
const drawingSelector = /^(?:text|\.[A-Za-z_-][\w-]*)$/u;
const svgNumber = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
const solidColor = /^#(?:[\da-f]{3}|[\da-f]{6})$/iu;
const drawingProperties = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'opacity',
  'stroke',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'stroke-width',
  'text-anchor',
]);

function supportedWrapperValue(property: string, value: string) {
  switch (property) {
    case 'width':
    case 'height':
      return value === '100%';
    case 'margin':
      return value === '0' || value === '0px';
    case 'display':
      return value === 'block';
    case 'overflow':
      return value === 'hidden';
    case 'background':
    case 'background-color':
    case 'color':
      return solidColor.test(value);
    default:
      return false;
  }
}

function readDeclarations(source: string) {
  const declarations: [string, string][] = [];
  for (const declaration of source.split(';')) {
    if (!declaration.trim()) {
      continue;
    }

    const pair = /^\s*([a-z-]+)\s*:\s*([^:!]+?)\s*$/u.exec(declaration);
    if (!pair) {
      return undefined;
    }

    declarations.push([pair[1]!, pair[2]!]);
  }

  return declarations;
}

function applyStyleRule(
  [rule, selector, declaration]: RegExpMatchArray,
  shell: Map<string, Map<string, string>>,
  drawing: string[],
) {
  const selectors = selector!.split(',').map((part) => part.trim());
  const declarations = readDeclarations(declaration!);
  if (!declarations) {
    return false;
  }

  if (selectors.every((part) => shell.has(part))) {
    if (!declarations.every(([property, value]) => supportedWrapperValue(property, value))) {
      return false;
    }

    for (const part of selectors) {
      const properties = shell.get(part)!;
      for (const [property, value] of declarations) {
        properties.set(property === 'background' ? 'background-color' : property, value);
      }
    }

    return true;
  }

  const drawingSelectors = selectors.every((part) => drawingSelector.test(part));
  const drawingDeclarations = declarations.every(([property]) => drawingProperties.has(property));
  if (!drawingSelectors || !drawingDeclarations) {
    return false;
  }

  drawing.push(rule.trim());

  return true;
}

function readStyles(parsed: Document, shellNames: readonly string[]) {
  const shell = new Map(shellNames.map((name) => [name, new Map<string, string>()]));
  const drawing: string[] = [];
  for (const style of parsed.querySelectorAll('style')) {
    if (style.parentElement !== parsed.head || style.attributes.length) {
      return undefined;
    }

    const css = (style.textContent ?? '').replace(/\/\*[\s\S]*?\*\//gu, ' ').trim();
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)];
    if (rules.map(([rule]) => rule).join('') !== css) {
      return undefined;
    }

    for (const rule of rules) {
      if (!applyStyleRule(rule, shell, drawing)) {
        return undefined;
      }
    }
  }

  const fillsViewport = [...shell.values()].every(
    (declarations) => declarations.get('width') === '100%' && declarations.get('height') === '100%',
  );

  if (!fillsViewport || shell.get('svg')?.get('display') !== 'block') {
    return undefined;
  }

  const valueOf = (property: string) =>
    [...shell.values()]
      .reverse()
      .find((declarations) => declarations.has(property))
      ?.get(property);

  return { drawing, paper: valueOf('background-color'), ink: valueOf('color') };
}

function hasSupportedViewport(svg: Element) {
  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/\s*,\s*|\s+/u);
  const isRectangle =
    viewBox?.length === 4 &&
    viewBox.every((part) => svgNumber.test(part) && Number.isFinite(Number(part)));

  if (!isRectangle || Number(viewBox[2]) <= 0 || Number(viewBox[3]) <= 0) {
    return false;
  }

  const aspect = svg.getAttribute('preserveAspectRatio')?.trim();
  return !aspect || /^xMidYMid(?:\s+meet)?$/u.test(aspect);
}

export function renderStandaloneSvg(parsed: Document, svg: Element, width: number, height: number) {
  const main = svg.parentElement?.localName === 'main' ? svg.parentElement : undefined;
  const namespace = svg.getAttribute('xmlns');
  const plainShell =
    !main?.attributes.length &&
    [parsed.documentElement, parsed.body].every((element) => !element.hasAttribute('dir'));
  const svgRoot = namespace === null || namespace === svgNamespace;
  const plainSvg =
    svgRoot &&
    ['class', 'style', 'x', 'y', 'transform'].every((name) => !svg.hasAttribute(name)) &&
    !svg.querySelector('svg');

  if (!plainShell || !plainSvg || !hasSupportedViewport(svg)) {
    return undefined;
  }

  const shellNames = main ? ['html', 'body', 'main', 'svg'] : ['html', 'body', 'svg'];
  const styles = readStyles(parsed, shellNames);
  if (!styles) {
    return undefined;
  }

  const output = parsed.createElementNS(svgNamespace, 'svg');
  output.setAttribute('width', String(width));
  output.setAttribute('height', String(height));
  output.setAttribute('viewBox', `0 0 ${width} ${height}`);
  output.setAttribute(
    'style',
    `color-scheme:light;font-family:Arial,"Microsoft YaHei",sans-serif;color:${styles.ink ?? '#2d3142'}`,
  );
  const language = parsed.body.getAttribute('lang') ?? parsed.documentElement.getAttribute('lang');
  if (language) {
    output.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:lang', language);
  }
  const paper = parsed.createElementNS(svgNamespace, 'rect');
  paper.setAttribute('width', '100%');
  paper.setAttribute('height', '100%');
  paper.setAttribute('fill', styles.paper ?? '#f5f5f5');
  output.append(paper);

  const content = svg.cloneNode(true) as Element;
  content.setAttribute('width', String(width));
  content.setAttribute('height', String(height));
  if (styles.drawing.length) {
    const style = parsed.createElementNS(svgNamespace, 'style');
    style.textContent = styles.drawing.join('\n');
    content.prepend(style);
  }
  output.append(content);

  return new XMLSerializer().serializeToString(output);
}
