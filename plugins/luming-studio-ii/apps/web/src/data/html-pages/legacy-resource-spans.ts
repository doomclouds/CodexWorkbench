const assetPath = /^\/studio-archive-assets\/([A-Za-z0-9_-]{1,128})\/[A-Za-z0-9_-]{1,128}$/u;
const mediaAttributes = new Map([
  ['img', ['src']],
  ['image', ['src', 'href', 'xlink:href']],
  ['video', ['src', 'poster']],
  ['audio', ['src']],
  ['source', ['src']],
  ['track', ['src']],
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
  /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|(?<![\w-])url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"'()<>]+))\s*\)/dgiu;

export interface LegacyResourceSpan {
  readonly start: number;
  readonly end: number;
  readonly source: string;
}

function addLiteral(
  spans: LegacyResourceSpan[],
  document: string,
  boardId: string,
  start: number,
  end: number,
) {
  const source = document.slice(start, end);
  if (assetPath.exec(source)?.[1] === boardId) {
    spans.push({ start, end, source });
  }
}

function capturedValue(token: RegExpMatchArray) {
  return token.indices?.[1] ?? token.indices?.[2] ?? token.indices?.[3];
}

function addStyle(
  spans: LegacyResourceSpan[],
  document: string,
  boardId: string,
  start: number,
  end: number,
) {
  for (const token of document.slice(start, end).matchAll(cssTokens)) {
    const range = capturedValue(token);
    if (range) {
      addLiteral(spans, document, boardId, start + range[0], start + range[1]);
    }
  }
}

function addSourceSet(
  spans: LegacyResourceSpan[],
  document: string,
  boardId: string,
  start: number,
  end: number,
) {
  const tokens = /[^\s,][^\s]*/gu;
  const value = document.slice(start, end);
  for (let token = tokens.exec(value); token; token = tokens.exec(value)) {
    const url = token[0].replace(/,+$/u, '');
    const position = start + token.index;
    addLiteral(spans, document, boardId, position, position + url.length);
    if (url.length === token[0].length) {
      const separator = value.indexOf(',', tokens.lastIndex);
      tokens.lastIndex = separator < 0 ? value.length : separator + 1;
    }
  }
}

function addAttributes(
  spans: LegacyResourceSpan[],
  document: string,
  boardId: string,
  tag: string,
  offset: number,
  source: string,
) {
  for (const token of source.matchAll(attributes)) {
    const range = capturedValue(token);
    const name = /^[^\s=]+/u.exec(token[0])?.[0].toLowerCase();
    if (!range || !name) {
      continue;
    }

    const start = offset + range[0];
    const end = offset + range[1];
    if (name === 'style') {
      addStyle(spans, document, boardId, start, end);
    } else if (name === 'srcset' && (tag === 'img' || tag === 'source')) {
      addSourceSet(spans, document, boardId, start, end);
    } else if (mediaAttributes.get(tag)?.includes(name)) {
      addLiteral(spans, document, boardId, start, end);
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

export function legacyResourceSpans(source: string, boardId: string): LegacyResourceSpan[] {
  const spans: LegacyResourceSpan[] = [];
  const tags =
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^<>]*>|<([A-Za-z][\w:-]*)(?=\s|\/?>)((?:"[^"]*"|'[^']*'|[^"'<>])*)>/dgu;

  for (let token = tags.exec(source); token; token = tags.exec(source)) {
    const tag = token[1]?.toLowerCase();
    const start = token.indices?.[2]?.[0];
    if (!tag || start === undefined) {
      continue;
    }

    addAttributes(spans, source, boardId, tag, start, token[2] ?? '');
    if (rawTextElements.has(tag)) {
      const end = textEnd(source, tag, tags.lastIndex);
      if (tag === 'style') {
        addStyle(spans, source, boardId, tags.lastIndex, end);
      }
      tags.lastIndex = end;
    }
  }

  return spans.sort((first, second) => first.start - second.start);
}
