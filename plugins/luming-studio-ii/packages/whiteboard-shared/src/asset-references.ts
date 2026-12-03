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
