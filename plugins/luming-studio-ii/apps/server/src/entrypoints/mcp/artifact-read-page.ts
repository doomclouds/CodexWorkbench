import * as z from 'zod';
import { Buffer } from 'node:buffer';
import { artifactApplySchema } from './artifact-apply.js';
import {
  artifactIdentifier,
  artifactVersion as revision,
  boardRect as rect,
  studioId,
  modelBoardId,
  modelVersion,
} from './artifact-tool-input.js';
import { ArtifactReadFailure, invalidArgument, tooLarge } from './errors.js';

const maxIds = 10;
const maxRows = 20;
const defaultRows = 10;
const maxSourceChars = 16_384;
const splitSurrogateEscapeOverhead = 2;
export const resourcePageBytes = (maxSourceChars / 4) * 3;
const boardId = artifactIdentifier;
const identifier = artifactIdentifier;
const identifiers = z.array(identifier).min(1).max(maxIds);
const versionId = z.union([revision, z.string().regex(/^revision-(0|[1-9]\d{0,19})$/u)]);
const modes = [
  'summary',
  'search',
  'region',
  'objects',
  'units',
  'blocks',
  'tasks',
  'source',
  'context',
  'history',
  'diff',
  'assets',
  'resource',
] as const;

const receiptFields = artifactApplySchema
  .pick({ taskId: true, generation: true, commandId: true, operations: true })
  .partial().shape;

export const readDiscoverySchema = z.strictObject({
  boardId: boardId.optional(),
  artifactId: boardId.optional().describe('boardId 别名'),
  mode: z.enum(modes).optional(),
  ids: identifiers.optional().describe('objects、units、diff 的对象 ID'),
  elementId: identifier.optional().describe('source、blocks、tasks 的对象 ID'),
  regionId: identifier.optional().describe('elementId 别名'),
  blockIds: identifiers.optional(),
  itemIds: identifiers.optional(),
  checked: z.boolean().optional(),
  query: z.string().trim().min(1).max(200).optional(),
  rect: rect.optional().describe('白板世界坐标'),
  type: identifier.optional(),
  parentId: identifier.optional(),
  atRevision: revision.optional().describe('白板保存版次'),
  sourceRevision: revision.optional().describe('SVG 源码版本'),
  feedbackId: identifier.optional().describe('备注冻结来源'),
  contextId: identifier.optional().describe('feedbackId 别名'),
  viewId: identifier.optional().describe('context 读取面板选区和视口'),
  fromVersionId: versionId.optional(),
  toVersionId: versionId.optional(),
  versionId: versionId.optional(),
  adjacent: z.literal(true).optional(),
  assetId: studioId.optional(),
  cursor: z
    .string()
    .max(16_384)
    .regex(/^[A-Za-z0-9_.-]+$/u)
    .optional(),
  limit: z.number().int().min(1).max(maxRows).optional(),
});

export const artifactReadSchema = readDiscoverySchema.extend({
  mode: z.enum([...modes, 'operation-receipt']).optional(),
  ...receiptFields,
  operationId: receiptFields.commandId,
});

type ReadInput = z.infer<typeof artifactReadSchema>;
export type ReadMode = NonNullable<ReadInput['mode']>;
export type ReadArguments = ReadInput & {
  readonly boardId: string;
  readonly mode: ReadMode;
  readonly limit: number;
  readonly elementId?: string;
  readonly feedbackId?: string;
};

const elementIdHint = '此模式需要稳定对象 ID。';
const elementModes = new Map<ReadMode, string>([
  ['blocks', elementIdHint],
  ['tasks', elementIdHint],
  ['source', '源码读取请传 elementId 或 regionId。批量读取对象请使用 mode: "objects" 和 ids。'],
]);
const explicitModes = new Set<ReadMode>(['objects', 'units', 'diff']);
const frozenModes = new Set<ReadMode>(['context', 'blocks', 'tasks', 'source']);
const discoveryModes = new Set<ReadMode>(['summary', 'search', 'region']);

function agreed(first: string | undefined, alias: string | undefined, label: string) {
  if (first && alias && first !== alias) {
    throw invalidArgument(label + '与别名不一致。');
  }

  return first ?? alias;
}

function validateTargets(args: ReadArguments) {
  const { mode, elementId, ids, query, rect: area, feedbackId, viewId, assetId } = args;
  const elementHint = elementModes.get(mode);
  if (elementHint && !elementId) {
    throw invalidArgument(elementHint);
  }
  if (explicitModes.has(mode) && !ids?.length) {
    throw invalidArgument('此模式需要明确的 ids。');
  }

  const invalidSearch = mode === 'search' && !query;
  const invalidRegion = mode === 'region' && !area;
  if (invalidSearch || invalidRegion) {
    throw invalidArgument('搜索需要 query，区域读取需要 rect。');
  }
  if (mode === 'resource' && !assetId) {
    throw invalidArgument('资源读取需要明确的 assetId。');
  }
  if (feedbackId && !frozenModes.has(mode)) {
    throw invalidArgument('反馈冻结来源请通过 context、blocks、tasks 或 source 读取。');
  }
  if (viewId && (mode !== 'context' || feedbackId)) {
    throw invalidArgument('活视图必须是独立的明确 context 请求。');
  }
  if (mode === 'context' && !feedbackId && !viewId) {
    throw invalidArgument('必须提供明确的反馈引用或宿主 viewId。');
  }
}

function rejectExtra(args: ReadArguments) {
  const { mode } = args;
  const fields = [
    [elementModes.has(mode), ['elementId']],
    [explicitModes.has(mode) || discoveryModes.has(mode), ['ids']],
    [mode === 'blocks', ['blockIds']],
    [mode === 'tasks', ['itemIds', 'checked']],
    [mode === 'diff', ['adjacent', 'fromVersionId', 'toVersionId', 'versionId']],
    [mode === 'source', ['sourceRevision']],
    [mode === 'search', ['query']],
    [discoveryModes.has(mode), ['rect', 'type', 'parentId']],
    [mode === 'resource', ['assetId']],
    [
      mode === 'operation-receipt',
      ['taskId', 'generation', 'commandId', 'operationId', 'operations'],
    ],
    [
      mode !== 'assets' &&
        mode !== 'resource' &&
        mode !== 'history' &&
        mode !== 'diff' &&
        mode !== 'operation-receipt',
      ['atRevision'],
    ],
  ] as const;

  for (const [allowed, group] of fields) {
    if (!allowed && group.some((key) => args[key] !== undefined)) {
      throw invalidArgument('所选模式不支持此目标约束。');
    }
  }
}

export function readArguments(input: ReadInput): ReadArguments {
  const {
    boardId: _board,
    artifactId: _artifact,
    elementId: object,
    regionId,
    feedbackId: feedback,
    contextId,
    mode = 'summary',
    limit = defaultRows,
    ...fields
  } = input;
  const args = {
    ...fields,
    boardId: modelBoardId(input),
    elementId: agreed(object, regionId, '对象 ID'),
    feedbackId: agreed(feedback, contextId, '反馈 ID'),
    mode,
    limit,
  };
  validateTargets(args);
  rejectExtra(args);

  return args;
}

export function readOriginalEdit(args: ReadArguments) {
  const original = artifactApplySchema.safeParse({
    boardId: args.boardId,
    taskId: args.taskId,
    generation: args.generation,
    commandId: agreed(args.commandId, args.operationId, '命令 ID'),
    operations: args.operations,
  });

  if (!original.success || args.cursor) {
    throw invalidArgument('查询回执需要原写入命令的 ID、工作区代次和完整 operations。');
  }

  return original.data;
}

export function parseRevision(value: string | number | undefined): bigint | undefined {
  return modelVersion(typeof value === 'string' ? value.replace(/^revision-/u, '') : value);
}

const cursorSchema = z.tuple([
  z.string(),
  z.string(),
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
]);

export interface ReadPosition {
  readonly offset: number;
  readonly inner?: number;
}

export interface ReadPage {
  readonly position: ReadPosition;
  readonly limit: number;
  readonly bytes: number;
  readonly next: (offset: number, inner?: number) => string;
}

export function cursorFields({ cursor: _cursor, ...fields }: ReadArguments) {
  return JSON.stringify(Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)));
}

function decodeCursor(cursor: string) {
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch (error) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '读取游标无效。', { cause: error });
  }
}

export function readPage(args: ReadArguments, revision: string, bytes: number): ReadPage {
  return readPageForScope(cursorFields(args), revision, bytes, args.limit, args.cursor);
}

export function readPageForScope(
  scope: string,
  revision: string,
  bytes: number,
  limit: number,
  cursor?: string,
): ReadPage {
  const encode = (offset: number, inner = 0) =>
    Buffer.from(JSON.stringify([scope, revision, offset, inner]), 'utf8').toString('base64url');
  let position: ReadPosition = { offset: 0 };
  if (cursor) {
    const [previousScope, previousRevision, offset, inner] = decodeCursor(cursor);
    if (scope !== previousScope) {
      throw new ArtifactReadFailure('INVALID_CURSOR', '读取游标属于不同的目标或查询范围。');
    }
    if (revision !== previousRevision) {
      throw new ArtifactReadFailure('CURSOR_STALE', '作品修订已变化，请重新读取第一页。');
    }

    position = { offset, inner };
  }

  return { position, limit, bytes, next: encode };
}

export function readBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), 'utf8');
}

export function requireReadBudget<T>(data: T, max: number): T {
  if (readBytes(data) > max) {
    throw tooLarge('读取超过单页大小，请缩小目标范围或通过 source 分页读取原始内容。');
  }

  return data;
}

export function rowPage<Row>(
  rows: readonly Row[],
  key: string,
  base: Readonly<Record<string, unknown>>,
  page: ReadPage,
  project: (row: Row) => unknown = (row) => row,
) {
  const {
    position: { offset },
    limit,
    bytes,
    next,
  } = page;

  if (offset > rows.length) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '读取游标超过当前结果范围。');
  }

  const items: unknown[] = [];
  const body = { ...base, [key]: items, totalCount: rows.length };
  let size = readBytes(body);
  for (const row of rows.slice(offset, offset + limit)) {
    const item = project(row);
    size += readBytes([item]) - 2 + (items.length ? 1 : 0);
    if (size > bytes) {
      break;
    }

    items.push(item);
  }

  while (items.length || offset === rows.length) {
    const end = offset + items.length;
    const suffix = end < rows.length ? { nextCursor: next(end) } : {};
    const result = { ...body, ...suffix };
    if (readBytes(result) <= bytes) {
      return result;
    }
    if (!items.length) {
      break;
    }

    items.pop();
  }

  throw tooLarge('单项内容超过返回限制，请通过 source 按原文分页读取。');
}

export function sourcePage(
  input: string,
  key: 'html' | 'svg' | 'json',
  metadata: Readonly<Record<string, unknown>>,
  page: ReadPage,
) {
  const { offset } = page.position;
  if (offset > input.length || splitSurrogate(input, offset)) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '源码游标位置无效。');
  }

  const text = input.slice(offset, offset + maxSourceChars + 1);

  return fitSourcePage(text, input.length, key, metadata, page);
}

export function resourcePage(
  bytes: Buffer,
  metadata: Readonly<Record<string, unknown>> & { byteLength: number },
  page: ReadPage,
) {
  const length = Math.ceil(metadata.byteLength / 3) * 4;
  const { offset } = page.position;
  if (offset > length || offset % 4 !== 0) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '源码游标位置无效。');
  }

  return fitSourcePage(bytes.toString('base64'), length, 'base64', metadata, page);
}

function fitSourcePage(
  text: string,
  length: number,
  key: 'html' | 'svg' | 'json' | 'base64',
  metadata: Readonly<Record<string, unknown>>,
  page: ReadPage,
) {
  const {
    position: { offset },
    bytes,
    next,
  } = page;
  let low = offset;
  let high = Math.min(length, offset + maxSourceChars);
  let best = offset;
  const response = (end: number) => ({
    ...metadata,
    [key]: text.slice(0, end - offset),
    offset,
    length,
    ...(end < length ? { nextCursor: next(end) } : {}),
  });

  if (high < length && !splitSurrogate(text, high - offset)) {
    const full = response(high);
    if (readBytes(full) + splitSurrogateEscapeOverhead <= bytes) {
      return full;
    }
  }

  while (low <= high) {
    const end = Math.floor((low + high) / 2);
    if (readBytes(response(end)) <= bytes) {
      best = end;
      low = end + 1;
    } else {
      high = end - 1;
    }
  }
  if (splitSurrogate(text, best - offset)) {
    best--;
  }
  if (key === 'base64' && best < length) {
    best -= best % 4;
  }
  if (best <= offset && offset < length) {
    throw tooLarge('单页返回预算不足。');
  }

  return requireReadBudget(response(best), bytes);
}

function splitSurrogate(text: string, position: number) {
  const high = text.charCodeAt(position - 1);
  const low = text.charCodeAt(position);
  const lead = high >= 0xd800 && high <= 0xdbff;

  return lead && low >= 0xdc00 && low <= 0xdfff;
}
