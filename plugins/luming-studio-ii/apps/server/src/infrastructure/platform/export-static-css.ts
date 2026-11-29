interface Element {
  readonly tagName: string;
  readonly attrs: readonly { readonly name: string; readonly value: string }[];
}
type Styles = Map<string, string>;
type Pseudo = 'before' | 'after';

interface Selector {
  readonly name: string;
  readonly kind: 'root' | 'tag' | 'class' | 'id';
  readonly pseudo?: Pseudo;
}

interface Rule {
  readonly selector: Selector;
  readonly declarations: Styles;
}

const color =
  /^(?:#[a-f\d]{3}|#[a-f\d]{4}|#[a-f\d]{6}|#[a-f\d]{8}|black|white|transparent|rgba?\([\d., ]+\))$/iu;
const length = /^(?:0|\d{1,4}(?:\.\d{1,6})?px)$/u;
const dimension = /^(?:0|\d{1,4}(?:\.\d{1,6})?(?:px|%))$/u;
const inlineContent = /^(?:"[^"\\\r\n]{0,120}"|'[^'\\\r\n]{0,120}'|none)$/u;
const sides = ['top', 'right', 'bottom', 'left'];
const priority = { tag: 0, root: 1, class: 1, id: 2 };
const prefixes: Readonly<Record<string, Selector['kind']>> = { '#': 'id', '.': 'class' };
const properties = new Map<string, RegExp>([
  ['background', color],
  ['background-color', color],
  ['color', color],
  ['display', /^(?:block|inline-block|none)$/u],
  ['width', dimension],
  ['height', dimension],
  ['min-height', dimension],
  ['font-size', length],
  ['font-weight', /^(?:normal|bold|[1-9]00)$/u],
  ['font-family', /^[\p{L}\p{N} ,"'-]{1,120}$/u],
  ['line-height', /^(?:normal|\d{1,4}(?:\.\d{1,6})?(?:px)?)$/u],
  ['text-align', /^(?:left|center|right)$/u],
  ['content', inlineContent],
  ['box-sizing', /^(?:border-box|content-box)$/u],
]);

for (const side of sides) {
  properties.set('margin-' + side, length);
  properties.set('padding-' + side, length);
}

export function staticAttribute(element: Element, name: string) {
  return element.attrs.find((attribute) => attribute.name === name)?.value;
}

function setSpacing(styles: Styles, name: string, value: string) {
  const tokens = value.split(/\s+/u);
  const [top] = tokens;
  if (top === undefined || tokens.length > 4 || tokens.some((token) => !length.test(token))) {
    return false;
  }

  const right = tokens[1] ?? top;
  const bottom = tokens[2] ?? top;
  const left = tokens[3] ?? right;
  for (const [index, size] of [top, right, bottom, left].entries()) {
    styles.set(name + '-' + sides[index], size);
  }

  return true;
}

function declarations(source: string): Styles | undefined {
  const styles: Styles = new Map();
  for (const rule of source.split(';')) {
    if (!rule.trim()) {
      continue;
    }

    const split = rule.indexOf(':');
    const name = rule.slice(0, split).trim().toLowerCase();
    const value = rule.slice(split + 1).trim();
    if (name === 'margin' || name === 'padding') {
      if (!setSpacing(styles, name, value)) {
        return undefined;
      }
    } else if (split >= 0 && properties.get(name)?.test(value)) {
      styles.set(name === 'background' ? 'background-color' : name, value);
    } else {
      return undefined;
    }
  }

  return styles;
}

function selectorOf(source: string): Selector | undefined {
  const matched = /^(?:(:root)|([.#]?)([a-z][\w-]*))(?:::(before|after))?$/iu.exec(source.trim());
  if (!matched) {
    return undefined;
  }

  const [, root, prefix, name = 'html', pseudo] = matched;
  const kind = prefixes[prefix ?? ''] ?? 'tag';

  return { kind: root ? 'root' : kind, name, pseudo: pseudo as Pseudo | undefined };
}

export function readStaticStylesheet(source: string): readonly Rule[] | undefined {
  const css = source.replace(/\/\*[\s\S]*?\*\//gu, '');
  const rules: Rule[] = [];
  let offset = 0;
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
    const [entry, selectors = '', body = ''] = match;
    if (css.slice(offset, match.index).trim() || rules.length > 48) {
      return undefined;
    }

    offset = match.index + entry.length;
    const parsed = declarations(body);
    if (!parsed) {
      return undefined;
    }

    for (const source of selectors.split(',')) {
      const selector = selectorOf(source);
      if (!selector) {
        return undefined;
      }

      rules.push({ selector, declarations: parsed });
    }
  }

  return css.slice(offset).trim() ? undefined : rules;
}

function selects(element: Element, selector: Selector) {
  switch (selector.kind) {
    case 'root':
      return element.tagName === 'html';
    case 'tag':
      return element.tagName === selector.name.toLowerCase();
    case 'class':
      return staticAttribute(element, 'class')?.split(/\s+/u).includes(selector.name);
    case 'id':
      return staticAttribute(element, 'id') === selector.name;
  }
}

export function staticElementStyle(element: Element, rules: readonly Rule[], pseudo?: Pseudo) {
  const inline = pseudo
    ? new Map<string, string>()
    : declarations(staticAttribute(element, 'style') ?? '');

  if (!inline) {
    return undefined;
  }

  const matched = rules
    .filter(({ selector }) => selector.pseudo === pseudo && selects(element, selector))
    .sort((a, b) => priority[a.selector.kind] - priority[b.selector.kind]);

  return new Map([...matched.flatMap(({ declarations }) => [...declarations]), ...inline]);
}
