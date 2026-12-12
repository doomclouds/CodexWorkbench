import type {
  DocumentBlock,
  ObjectPayload,
  TableCell,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/payload';
import type {
  ConnectorEndpoint,
  ObjectMetadata,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/scene';
import { parse, type DefaultTreeAdapterMap } from 'parse5';

export const contextRepresentations = [
  'overview',
  'text',
  'structure',
  'preview',
  'image',
  'source',
] as const;

export type ContextRepresentation = (typeof contextRepresentations)[number];

type RichValue = NonNullable<DocumentBlock['content']>;
export type ContentFocus =
  | { readonly kind: 'document'; readonly ids: readonly string[] }
  | { readonly kind: 'todo'; readonly id: string };

const maximumText = 2_400;
const maximumSource = 6_000;
const maximumBlocks = 24;
const maximumDepth = 12;
const maximumRows = 12;
const maximumColumns = 12;
const maximumItems = 24;
const maximumMarkup = 512 * 1024;
const nonContentTags = new Set(['head', 'script', 'style', 'template', 'noscript']);
const searchHiddenTags = new Set([...nonContentTags, 'iframe', 'object', 'textarea']);
const blockTags = new Set([
  'article',
  'br',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'p',
  'section',
  'td',
  'th',
  'tr',
]);

const blockPrefixes = new Map([
  ['heading', '## '],
  ['bulletListItem', '- '],
  ['numberedListItem', '1. '],
]);

export function contextLabel(text: string): string {
  return text.slice(0, 160);
}

type TextMode = 'search' | 'context';

export function blockText(value: RichValue | undefined, mode: TextMode, depth = 0): string {
  const kind = value?.kind;
  const bounded = mode === 'context';
  if (!kind || (bounded && depth >= maximumDepth)) {
    return '';
  }
  if (kind.case === 'stringValue') {
    return bounded ? kind.value.slice(0, maximumText) : kind.value;
  }

  if (kind.case === 'listValue') {
    const values = kind.value.values;
    const children = bounded ? values.slice(0, maximumBlocks) : values;
    const text = children.map((child) => blockText(child, mode, depth + 1)).join('');
    return bounded ? text.slice(0, maximumText) : text;
  }
  if (kind.case === 'structValue') {
    const { fields } = kind.value;
    return blockText(fields.text ?? fields.content, mode, depth + 1);
  }
  return '';
}

interface BlockExcerpt {
  readonly id: string;
  readonly type: string;
  readonly depth: number;
  readonly text: string;
  readonly checked?: boolean;
}

function documentExcerpts(blocks: readonly DocumentBlock[], focus?: ContentFocus) {
  const selected = focus?.kind === 'document' ? new Set(focus.ids) : undefined;
  const excerpts: BlockExcerpt[] = [];
  let visited = 0;

  function visit(children: readonly DocumentBlock[], depth: number) {
    for (const block of children) {
      visited += 1;
      if (excerpts.length >= maximumBlocks || depth >= maximumDepth || visited > 2_000) {
        return;
      }

      if (!selected || selected.has(block.blockId)) {
        excerpts.push({
          id: block.blockId,
          type: contextLabel(block.type),
          depth,
          text: blockText(block.content, 'context').slice(0, 240),
          ...(block.type === 'checkListItem' && {
            checked: block.props?.checked === true,
          }),
        });
      }

      visit(block.children, depth + 1);
    }
  }

  visit(blocks, 0);
  return excerpts;
}

type CellValue = string | number | boolean | null;

function cellValue({ value }: TableCell): CellValue {
  switch (value.case) {
    case 'text':
      return contextLabel(value.value);
    case 'number':
    case 'boolValue':
      return value.value;
    case 'nullValue':
    case undefined:
      return null;
  }
}

function tableText(rows: readonly (readonly CellValue[])[]): string {
  return rows
    .map((row) => row.map((cell) => String(cell ?? '').replaceAll('\n', ' ')).join(' | '))
    .join('\n');
}

function documentText(outline: readonly BlockExcerpt[]) {
  return outline
    .filter(({ text }) => Boolean(text))
    .map(({ type, text, checked }) => {
      if (checked !== undefined) {
        return `- [${checked ? 'x' : ' '}] ${text}`;
      }

      return (blockPrefixes.get(type) ?? '') + text;
    })
    .join('\n');
}

function hiddenMarkup(node: DefaultTreeAdapterMap['node'], tags: ReadonlySet<string>) {
  if (!('tagName' in node)) {
    return false;
  }

  const hidden = node.attrs.some(
    ({ name, value }) => name === 'hidden' || (name === 'aria-hidden' && value === 'true'),
  );

  return hidden || tags.has(node.tagName);
}

export function markupText(markup: string, mode: TextMode) {
  const search = mode === 'search';
  const input = search ? markup : markup.slice(0, maximumMarkup);
  const hiddenTags = search ? searchHiddenTags : nonContentTags;
  const pending: (DefaultTreeAdapterMap['node'] | 'break')[] = [parse(input)];
  const parts: string[] = [];
  let size = 0;
  while (pending.length && size <= maximumText) {
    const node = pending.pop();
    if (node === 'break') {
      parts.push(' ');
      continue;
    }
    if (!node || hiddenMarkup(node, hiddenTags)) {
      continue;
    }

    if ('value' in node) {
      if (search) {
        parts.push(node.value);
        continue;
      }
      const fragment = node.value
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, maximumText + 1);

      if (fragment) {
        parts.push(fragment);
        size += fragment.length + 1;
      }
      continue;
    }
    if (!('childNodes' in node)) {
      continue;
    }

    if (search && 'tagName' in node && blockTags.has(node.tagName)) {
      parts.push(' ');
      pending.push('break');
    }
    for (const child of [...node.childNodes].reverse()) {
      pending.push(child);
    }
  }
  return {
    text: parts.join(search ? '' : ' '),
    truncated: pending.length > 0 || input.length < markup.length,
  };
}

interface PayloadProjection {
  readonly text?: string;
  readonly textTruncated?: boolean;
  readonly textOrigin?: 'savedMarkup';
  readonly structure?: Readonly<Record<string, unknown>>;
}

function markupContent(
  value: string | undefined,
  focus: ContentFocus | undefined,
  includeText: boolean,
): PayloadProjection {
  const markup = includeText && !focus && value ? markupText(value, 'context') : undefined;
  return { text: markup?.text, textTruncated: markup?.truncated, textOrigin: 'savedMarkup' };
}

function payloadContent(
  payload: ObjectPayload,
  focus: ContentFocus | undefined,
  includeText: boolean,
): PayloadProjection {
  const { body } = payload;
  switch (body.case) {
    case 'text': {
      const { text, color, fontFamily, fontSize, bold, italic } = body.value;
      return {
        text,
        structure: {
          color,
          fontFamily: fontFamily && contextLabel(fontFamily),
          fontSize,
          bold,
          italic,
        },
      };
    }
    case 'document': {
      const { title, blocks } = body.value;
      const outline = documentExcerpts(blocks, focus);
      return {
        text: documentText(outline),
        structure: { title: contextLabel(title), blocks: outline },
      };
    }
    case 'todo': {
      const source = body.value.items;
      const scoped =
        focus?.kind === 'todo' ? source.filter(({ itemId }) => itemId === focus.id) : source;
      const items = scoped.slice(0, maximumItems).map(({ itemId, text, checked }) => ({
        id: itemId,
        text: contextLabel(text),
        checked,
      }));

      return {
        text: items.map(({ checked, text }) => `- [${checked ? 'x' : ' '}] ${text}`).join('\n'),
        structure: { title: contextLabel(body.value.title), items, count: scoped.length },
      };
    }
    case 'table': {
      const { text, grid } = body.value;
      const rows = (grid?.rows ?? [])
        .slice(0, maximumRows)
        .map(({ cells }) => cells.slice(0, maximumColumns).map(cellValue));

      return {
        text: rows.length ? tableText(rows) : text,
        structure: {
          rows,
          rowIds: grid?.rowIds.slice(0, maximumRows),
          columnIds: grid?.columnIds.slice(0, maximumColumns),
          rowCount: grid?.rows.length ?? 0,
          columnCount: grid?.columnIds.length ?? 0,
          head: grid?.head,
        },
      };
    }
    case 'svg':
      return {
        ...markupContent(body.value.source, focus, includeText),
        structure: { hasSource: true, sourceRevision: payload.payloadVersion?.toString() },
      };
    case 'image':
      return { structure: { naturalSize: body.value.naturalSize, crop: body.value.crop } };
    case 'video':
      return { structure: { hasPoster: Boolean(body.value.poster) } };
    case 'link':
      return { structure: { href: body.value.href?.slice(0, 1_024) } };
    case 'sticker':
      return { structure: { stickerId: body.value.stickerId } };
    case 'ink':
      return { structure: { points: body.value.points.length } };
    case 'extension':
      return { structure: { schemaId: body.value.schemaId } };
    case 'embed':
    case undefined:
      return {};
  }
}

function savedSource(payload: ObjectPayload, focus?: ContentFocus) {
  const { body } = payload;
  if (focus || body.case !== 'svg') {
    return undefined;
  }

  return {
    svg: body.value.source.slice(0, maximumSource),
    sourceRevision: payload.payloadVersion?.toString(),
    truncated: body.value.source.length > maximumSource,
  };
}

export function contextContent(
  payload: ObjectPayload,
  focus: ContentFocus | undefined,
  includeText: boolean,
) {
  const { text, structure, textOrigin, textTruncated } = payloadContent(
    payload,
    focus,
    includeText,
  );

  return {
    text: text?.slice(0, maximumText),
    textOrigin,
    textTruncated: Boolean(textTruncated || (text && text.length > maximumText)),
    structure,
    source: savedSource(payload, focus),
  };
}

export function contextObject(object: ObjectMetadata, labels: ReadonlyMap<string, string>) {
  const { objectId, kind, label, geometry, parentId, groupId, geometryDetail } = object;
  const connector = geometryDetail.case === 'connector' ? geometryDetail.value : undefined;
  const relation = (endpoint: ConnectorEndpoint | undefined) => {
    const { attachment, point } = endpoint ?? {};
    const target = attachment?.objectId;
    return {
      target,
      label: target && labels.get(target),
      port: attachment?.port,
      point: point && { x: point.x, y: point.y },
    };
  };

  return {
    id: objectId,
    kind,
    label: contextLabel(label),
    parentId,
    groupId,
    bounds: geometry && {
      x: geometry.x,
      y: geometry.y,
      width: geometry.width,
      height: geometry.height,
      rotation: geometry.rotation,
    },
    locked: object.locked,
    geometryVersion: object.geometryVersion?.toString(),
    payloadVersion: object.payloadVersion?.toString(),
    ...(geometryDetail.case === 'shape' && { outline: geometryDetail.value.outline }),
    ...(geometryDetail.case === 'section' && { transparent: geometryDetail.value.transparent }),
    ...(connector && {
      connector: {
        start: relation(connector.start),
        end: relation(connector.end),
        startHead: connector.startHead,
        endHead: connector.endHead,
      },
    }),
  };
}
