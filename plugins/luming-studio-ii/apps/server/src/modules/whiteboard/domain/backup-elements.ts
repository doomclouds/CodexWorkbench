import {
  rewritePayloadAssetReferences,
  type ResolveAssetReference,
} from '@codexworkbench/luming-studio-ii-whiteboard-shared/asset-references';
import type {
  BoardObject,
  ConnectorDetail,
  ConnectorEndpoint,
  JsonObject,
  JsonValue,
  PayloadRecord,
} from './model.js';

type Fields = Readonly<Record<string, unknown>>;

export class BackupElementError extends Error {
  constructor(readonly reason: 'unsupported' | 'tooLarge') {
    super('The v4 archive cannot represent this object.');
  }
}

const supported = new Set([
  'shape',
  'section',
  'connector',
  'ink',
  'text',
  'note',
  'document',
  'todo',
  'table',
  'image',
  'video',
  'html',
  'svg',
  'diagram',
  'chart',
  'link',
  'sticker',
]);
const legacyType = new Map([
  ['section', 'container'],
  ['connector', 'arrow'],
  ['ink', 'stroke'],
  ['video', 'image'],
]);
const alignments = new Map([
  ['TEXT_ALIGNMENT_LEFT', 'left'],
  ['TEXT_ALIGNMENT_CENTER', 'center'],
  ['TEXT_ALIGNMENT_RIGHT', 'right'],
]);
const maxLegacyVersion = BigInt(Number.MAX_SAFE_INTEGER);

function object(value: JsonValue | undefined): JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function array(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

function legacyVersion(value: JsonValue | undefined) {
  if (value === undefined) {
    return undefined;
  }

  const revision = Number(value);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new BackupElementError('unsupported');
  }

  return revision;
}

function documentBlock(value: JsonValue, depth: number): Fields {
  if (depth >= 64) {
    throw new BackupElementError('tooLarge');
  }

  const { blockId, type, props, content, children } = object(value);
  return {
    id: blockId,
    type,
    props: object(props),
    content,
    children: array(children).map((child) => documentBlock(child, depth + 1)),
  };
}

function todoItem(value: JsonValue): Fields {
  const { itemId, text, checked, sourceRef } = object(value);
  const source = object(sourceRef);

  return {
    id: itemId,
    text,
    checked,
    sourceRef:
      sourceRef === undefined
        ? undefined
        : {
            artifactId: source.boardId,
            elementId: source.objectId,
            blockId: source.blockId,
            itemId: source.itemId,
            version:
              source.version === undefined
                ? undefined
                : Math.max(1, legacyVersion(source.version) ?? 1),
          },
  };
}

function tableCell(value: JsonValue) {
  const { text, number, boolValue } = object(value);

  return text ?? number ?? boolValue ?? null;
}

function imageFields(data: JsonObject): Fields {
  const size = object(data.naturalSize);

  return {
    src: data.src,
    href: data.href,
    crop: data.crop,
    data: { naturalWidth: size.width, naturalHeight: size.height },
  };
}

function contentFields(element: BoardObject, data: JsonObject): Fields {
  switch (element.kind) {
    case 'svg':
      return {};
    case 'document':
      return {
        document: {
          schemaVersion: 1,
          blocks: array(data.blocks).map((value) => documentBlock(value, 0)),
        },
      };
    case 'todo':
      return { data: { items: array(data.items).map(todoItem) } };
    case 'table': {
      const { rows, ...fields } = object(data.grid);

      return {
        data: {
          ...fields,
          rows: array(rows).map((row) => array(object(row).cells).map(tableCell)),
        },
      };
    }
    case 'image':
      return imageFields(data);
    case 'video':
      return { video: data.src, src: data.poster };
    case 'html':
    case 'diagram':
    case 'chart':
      return {
        html: data.html,
        sourceRevision: legacyVersion(data.sourceRevision),
        state: data.state,
      };
    case 'sticker':
      return { data: { stickerIconId: data.stickerId } };
    case 'link':
      return { href: data.href };
    case 'ink':
      return {
        points: array(data.points).flatMap((value) => {
          const point = object(value);

          return [
            Number(point.x) * (element.geometry.width || 1),
            Number(point.y) * (element.geometry.height || 1),
          ];
        }),
      };
    default:
      return {
        color: data.color,
        fontFamily: data.fontFamily,
        fontSize: data.fontSize,
        bold: data.bold,
        italic: data.italic,
        textAlign: typeof data.align === 'string' ? alignments.get(data.align) : undefined,
      };
  }
}

function endPoint({ attachment, point }: ConnectorEndpoint) {
  return attachment?.objectId ?? [point.x, point.y];
}

function connectorFields(detail: ConnectorDetail): Fields {
  const { start, end, bends, relativeBends, startHead, endHead, labelOffset } = detail;

  return {
    from: endPoint(start),
    fromSide: start.attachment?.port,
    to: endPoint(end),
    toSide: end.attachment?.port,
    labelOffset,
    heads: [startHead ?? 'none', endHead ?? 'arrow'],
    bends: relativeBends
      ? [relativeBends.firstAxis === 'horizontal' ? 'h' : 'v', ...relativeBends.offsets]
      : bends.flatMap(({ x, y }) => [x, y]),
  };
}

function legacyAppearance({ appearance, detail }: BoardObject): Fields {
  return {
    kind: detail?.kind === 'shape' ? detail.outline : undefined,
    fill: appearance?.fill,
    stroke: appearance?.stroke,
    strokeWidth: detail?.kind === 'ink' ? detail.width : appearance?.strokeWidth,
    dash: appearance?.dashed,
    hollow: detail?.kind === 'section' ? detail.transparent : appearance?.hollow,
  };
}

export function backupElement(
  element: BoardObject,
  payload: PayloadRecord | undefined,
  source: ResolveAssetReference,
): Fields | undefined {
  const { objectId, kind, label, geometry, locked, parentId, groupId, appearance, detail } =
    element;

  if (!supported.has(kind)) {
    return undefined;
  }

  const { width, height, x, y, rotation } = geometry;
  const { geometryVersion, payloadVersion } = element;
  const version =
    geometryVersion > (payloadVersion ?? 0n) ? geometryVersion : (payloadVersion ?? 0n);
  const data = payload && rewritePayloadAssetReferences(payload.bodyKind, payload.data, source);

  return {
    id: objectId,
    type: legacyType.get(kind) ?? kind,
    version: Number(version < maxLegacyVersion ? version + 1n : maxLegacyVersion),
    x,
    y,
    w: width,
    h: height,
    rotation,
    text: label,
    label: kind === 'connector' ? label : undefined,
    locked,
    parentId,
    groupId,
    ...legacyAppearance(element),
    ...contentFields(element, data ?? {}),
    ...(detail?.kind === 'connector' ? connectorFields(detail) : undefined),
    studioII: {
      kind,
      geometryVersion: String(geometryVersion),
      payloadVersion: payloadVersion?.toString(),
      appearance,
      detail,
      bodyKind: payload?.bodyKind,
      data,
    },
  };
}
