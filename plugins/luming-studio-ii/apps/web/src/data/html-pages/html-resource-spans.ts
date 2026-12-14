const mediaAttributes = new Map([
  ['img', ['src']],
  ['image', ['src', 'href', 'xlink:href']],
  ['video', ['src', 'poster']],
  ['audio', ['src']],
  ['source', ['src']],
  ['track', ['src']],
  ['script', ['src']],
  ['iframe', ['src']],
  ['input', ['src']],
  ['embed', ['src']],
  ['object', ['data']],
  ['use', ['href', 'xlink:href']],
]);
const rawTextElements = new Set([
  'script',
  'style',
  'title',
  'textarea',
  'iframe',
  'xmp',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
]);
const attributes = /[^\s"'<>/=]+(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'\x60=<>]+)))?/dgu;
const cssTokens =
  /\/\*[\s\S]*?(?:\*\/|$)|@import\s+(?:"([^"]*)"|'([^']*)')|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?<![\w-])url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"'()<>]+))\s*\)/dgiu;

export interface HtmlResourceSpan {
  readonly start: number;
  readonly end: number;
  readonly source: string;
}

function addLiteral(spans: HtmlResourceSpan[], document: string, start: number, end: number) {
  const source = document.slice(start, end);
  if (source.trim()) {
    spans.push({ start, end, source });
  }
}

function capturedValue(token: RegExpMatchArray) {
  return token.indices?.slice(1).find((range) => range !== undefined);
}

function addStyle(spans: HtmlResourceSpan[], document: string, start: number, end: number) {
  for (const token of document.slice(start, end).matchAll(cssTokens)) {
    const range = capturedValue(token);
    if (range) {
      addLiteral(spans, document, start + range[0], start + range[1]);
    }
  }
}

function addSourceSet(spans: HtmlResourceSpan[], document: string, start: number, end: number) {
  const tokens = /[^\s,][^\s]*/gu;
  const value = document.slice(start, end);
  for (let token = tokens.exec(value); token; token = tokens.exec(value)) {
    const url = token[0].replace(/,+$/u, '');
    const position = start + token.index;
    addLiteral(spans, document, position, position + url.length);
    if (url.length === token[0].length) {
      const separator = value.indexOf(',', tokens.lastIndex);
      tokens.lastIndex = separator < 0 ? value.length : separator + 1;
    }
  }
}

function addAttributes(
  spans: HtmlResourceSpan[],
  document: string,
  tag: string,
  offset: number,
  source: string,
) {
  const mediaTag = tag === 'link' || mediaAttributes.has(tag);
  if (!source || (!mediaTag && !/style/iu.test(source))) {
    return;
  }

  const tokens = [...source.matchAll(attributes)];
  const linkResource =
    tag === 'link' &&
    tokens.some((token) => /^rel\s*=\s*(['"]?)\s*(stylesheet|icon)(?=\1$|\s)/iu.test(token[0]));

  for (const token of tokens) {
    const range = capturedValue(token);
    const name = /^[^\s=]+/u.exec(token[0])?.[0].toLowerCase();
    if (!range || !name) {
      continue;
    }

    const start = offset + range[0];
    const end = offset + range[1];
    if (name === 'style') {
      addStyle(spans, document, start, end);
    } else if (name === 'srcset' && (tag === 'img' || tag === 'source')) {
      addSourceSet(spans, document, start, end);
    } else if (mediaAttributes.get(tag)?.includes(name) || (linkResource && name === 'href')) {
      addLiteral(spans, document, start, end);
    }
  }
}

function textEnd(source: string, tag: string, start: number) {
  if (tag === 'plaintext') {
    return source.length;
  }

  const closing = new RegExp('</' + tag + '(?=[\\s>/])', 'giu');
  closing.lastIndex = start;

  return closing.exec(source)?.index ?? source.length;
}

export function htmlResourceSpans(source: string): HtmlResourceSpan[] {
  const spans: HtmlResourceSpan[] = [];
  const tags =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^<>]*>|<([A-Za-z][\w:-]*)(?=\s|\/?>)((?:"[^"]*"|'[^']*'|[^"'<>])*)>/gu;

  for (let token = tags.exec(source); token; token = tags.exec(source)) {
    const tag = token[1]?.toLowerCase();
    if (!tag) {
      continue;
    }

    const start = token.index + 1 + tag.length;
    addAttributes(spans, source, tag, start, token[2] ?? '');
    if (rawTextElements.has(tag)) {
      const end = textEnd(source, tag, tags.lastIndex);
      if (tag === 'style') {
        addStyle(spans, source, tags.lastIndex, end);
      }
      tags.lastIndex = end;
    }
  }

  return spans.sort((first, second) => first.start - second.start);
}
