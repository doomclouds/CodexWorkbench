export type ResolveAssetReference = (source: string, kind: "reference" | "text") => string;

const boardAssetSource =
  /^\/studio-archive-assets\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})$/u;
const literalAssetSource =
  /(^|[\s([{<'"“‘])(\/(?:studio-archive-assets|assets)\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128})(?=[.,!?;:'">)\]}”’。，；：、…]*(?:\s|$))/gu;

export function readBoardAssetSource(source: string) {
  const match = boardAssetSource.exec(source);
  const boardId = match?.[1];
  const assetId = match?.[2];

  return boardId && assetId ? { boardId, assetId } : undefined;
}

export function rewriteAssetText(text: string, resolve: ResolveAssetReference): string {
  return text.replace(
    literalAssetSource,
    (_token: string, opening: string, source: string) => opening + resolve(source, "text"),
  );
}

export function hasAssetTextReference(text: string, source: string): boolean {
  return Array.from(text.matchAll(literalAssetSource)).some((match) => match[2] === source);
}

function fields(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function rewriteValues(
  value: unknown,
  resolve: ResolveAssetReference,
  includeText: boolean,
  linkFields: readonly string[] = [],
): unknown {
  if (typeof value === "string") {
    return includeText ? rewriteAssetText(value, resolve) : value;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => rewriteValues(item, resolve, includeText, linkFields));
  }

  const record = fields(value);
  return record
    ? Object.fromEntries(
        Object.entries(record).map(([key, item]) => [
          key,
          linkFields.includes(key) && typeof item === "string"
            ? resolve(item, "reference")
            : rewriteValues(item, resolve, includeText, linkFields),
        ]),
      )
    : value;
}

export function rewriteAssetTextValues(value: unknown, resolve: ResolveAssetReference): unknown {
  return rewriteValues(value, resolve, true);
}

function rewriteDocumentBlocks(blocks: unknown, resolve: ResolveAssetReference): unknown {
  if (!Array.isArray(blocks)) {
    return blocks;
  }

  return blocks.map((value: unknown) => {
    const block = fields(value);
    if (!block) {
      return value;
    }

    const image = block.type === "image";
    const rewritten = { ...block };
    const props = fields(block.props);
    if (image && props) {
      rewritten.props = rewriteFields(props, ["url"], resolve);
    }
    if ("content" in block && block.type !== "codeBlock") {
      rewritten.content = rewriteValues(block.content, resolve, image, ["href"]);
    }
    if (Array.isArray(block.children)) {
      rewritten.children = rewriteDocumentBlocks(block.children, resolve);
    }

    return rewritten;
  });
}

function rewriteFields<T extends Readonly<Record<string, unknown>>>(
  data: T,
  keys: readonly string[],
  resolve: ResolveAssetReference,
): T {
  const result = { ...data };
  const writable: Record<string, unknown> = result;
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string") {
      writable[key] = resolve(value, "reference");
    }
  }

  return result;
}

export function rewritePayloadAssetReferences<T extends Readonly<Record<string, unknown>>>(
  bodyKind: string,
  data: T,
  resolve: ResolveAssetReference,
): T {
  switch (bodyKind) {
    case "image":
      return rewriteFields(data, ["src", "href"], resolve);
    case "video":
      return rewriteFields(data, ["src", "poster"], resolve);
    case "link":
      return rewriteFields(data, ["href"], resolve);
    case "document":
      return Array.isArray(data.blocks)
        ? { ...data, blocks: rewriteDocumentBlocks(data.blocks, resolve) }
        : data;
    case "embed": {
      const rewritten = { ...data };
      const writable: Record<string, unknown> = rewritten;
      if (typeof data.html === "string") {
        writable.html = rewriteAssetMarkup(data.html, resolve);
      }
      if ("state" in data) {
        writable.state = rewriteAssetTextValues(data.state, resolve);
      }

      return rewritten;
    }
    default:
      return data;
  }
}

export function hasPayloadAssetReference(
  bodyKind: string,
  value: unknown,
  source: string,
): boolean {
  const record = fields(value);
  if (!record) {
    return false;
  }

  let found = false;
  rewritePayloadAssetReferences(bodyKind, record, (reference) => {
    found ||= reference === source;
    return reference;
  });

  return found;
}

type AssetResolver = (source: string) => string;

const tokens =
  /<!--[\s\S]*?-->|(<(script|style)\b(?:"[^"]*"|'[^']*'|[^'"<>])*>)([\s\S]*?)(<\/\2\s*>)|<[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'"<>])*>/giu;
const attributes = /(\s+)([^\s=/"'<>\x60]+)(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>\x60]+)/gu;
const cssTokens =
  /\/\*[\s\S]*?\*\/|(\burl\(\s*)("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[^\s"'()]+)(\s*\))|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/giu;
const scriptTokens =
  /\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\x60(?:\\[\s\S]|[^\x60\\])*\x60/gu;
const sourceSetSeparators = /[\t\n\f\r ,]*/uy;
const sourceSetUrl = /[^\t\n\f\r ]+/uy;
const sourceSetDescriptor = /(?:\([^)]*\)|[^,(])*/uy;
const urlAttributes = new Set(["src", "href", "poster", "data", "background", "xlink:href"]);
const quoted = new Set(['"', "'", "\x60"]);

function mapAttributeValue(value: string, replace: AssetResolver): string {
  const quote = value[0];
  if (quote === undefined || !quoted.has(quote)) {
    return replace(value);
  }

  return quote + replace(value.slice(1, -1)) + quote;
}

function rewriteCss(css: string, replace: AssetResolver): string {
  return css.replace(
    cssTokens,
    (token: string, opening: string | undefined, value: string, closing: string) =>
      opening === undefined ? token : opening + mapAttributeValue(value, replace) + closing,
  );
}

function rewriteLiteralScript(script: string, replace: AssetResolver): string {
  return script.replace(scriptTokens, (token) => {
    if (token.startsWith("/")) {
      return token;
    }

    return mapAttributeValue(token, replace);
  });
}

function rewriteSourceSet(list: string, replace: AssetResolver): string {
  let rewritten = "";
  let copiedThrough = 0;
  let offset = 0;
  while (offset < list.length) {
    sourceSetSeparators.lastIndex = offset;
    const start = offset + (sourceSetSeparators.exec(list)?.[0].length ?? 0);
    sourceSetUrl.lastIndex = start;
    const token = sourceSetUrl.exec(list)?.[0];
    if (!token) {
      break;
    }

    const source = token.replace(/,+$/u, "");
    rewritten += list.slice(copiedThrough, start) + replace(source);
    copiedThrough = start + source.length;
    offset = start + token.length;
    if (source.length === token.length) {
      sourceSetDescriptor.lastIndex = offset;
      offset += sourceSetDescriptor.exec(list)?.[0].length ?? 0;
    }
  }

  return rewritten + list.slice(copiedThrough);
}

function rewriteAttribute(name: string, token: string, replace: AssetResolver): string {
  const field = name.toLowerCase();
  if (urlAttributes.has(field)) {
    return mapAttributeValue(token, replace);
  }
  if (field === "style") {
    return mapAttributeValue(token, (css) => rewriteCss(css, replace));
  }
  if (field === "srcset" || field === "imagesrcset") {
    return mapAttributeValue(token, (list) => rewriteSourceSet(list, replace));
  }

  return token;
}

function rewriteTag(tag: string, replace: AssetResolver): string {
  return tag.replace(
    attributes,
    (_token: string, space: string, name: string, equals: string, value: string) =>
      space + name + equals + rewriteAttribute(name, value, replace),
  );
}

export function rewriteAssetMarkup(markup: string, resolve: ResolveAssetReference): string {
  const replace: AssetResolver = (source) => resolve(source, "reference");
  return markup.replace(
    tokens,
    (
      token: string,
      opening: string,
      rawTag: string | undefined,
      content: string,
      closing: string,
    ) => {
      if (rawTag !== undefined) {
        const newContent =
          rawTag.toLowerCase() === "style"
            ? rewriteCss(content, replace)
            : rewriteLiteralScript(content, (source) => resolve(source, "text"));

        return rewriteTag(opening, replace) + newContent + closing;
      }

      return token.startsWith("<!--") ? token : rewriteTag(token, replace);
    },
  );
}
