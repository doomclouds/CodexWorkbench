import { Buffer } from 'node:buffer';
import type {
  Geometry,
  ObjectMetadata,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/scene';
import * as z from 'zod';
import { studioId as id, maximumUint64 } from './artifact-tool-input.js';
import { workbookAddress } from './workbook-tool-address.js';
import { contextRepresentations } from './artifact-context-content.js';
import { documentContextSchema } from './document-tool-context.js';
import { BridgeError } from './errors.js';

const uint64 = /^(?:0|[1-9]\d{0,19})$/u;
const contextPageSizeHint = '请将 pageSize 改为 1–12 的整数，或省略以使用默认值 8。';
const revision = z.string().refine((value) => uint64.test(value) && BigInt(value) <= maximumUint64);
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const dimension = z.number().positive().max(1_000_000);
const region = z.strictObject({
  x: coordinate,
  y: coordinate,
  width: dimension,
  height: dimension,
});
const scope = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('board') }),
  z.strictObject({ kind: z.literal('objects'), objectIds: z.array(id).min(1).max(50) }),
  z.strictObject({ kind: z.literal('section'), sectionId: id }),
  z.strictObject({ kind: z.literal('region'), bounds: region }),
]);
const sourceRef = z.strictObject({
  kind: z.literal('feedback'),
  boardId: id,
  feedbackThreadId: id,
});
const cursorSchema = z.strictObject({
  key: z.string().max(12_000),
  revision,
  offset: z.number().int().positive().max(100_000),
});

export const contextSchema = z.strictObject({
  boardId: id.optional().describe('白板 ID。使用备注 sourceRef 时可以省略。'),
  scope: scope.optional().describe('范围默认为整板，所选对象只取指定 ID。'),
  sourceRef: sourceRef
    .optional()
    .describe('备注附件提供的来源引用，按备注记录的保存版次和目标读取。'),
  revision: revision.optional().describe('指定已保存版次，使用十进制字符串。'),
  include: z
    .array(z.enum(contextRepresentations))
    .min(1)
    .max(6)
    .optional()
    .describe('首次建议只取 overview，按任务加正文、结构、保存态图、原图或源码。'),
  pageSize: z
    .number({ error: contextPageSizeHint })
    .int({ error: contextPageSizeHint })
    .min(1, { error: contextPageSizeHint })
    .max(12, { error: contextPageSizeHint })
    .optional()
    .describe('每页 1–12 项，省略时默认 8 项。'),
  cursor: z
    .string()
    .max(16_384)
    .regex(/^[A-Za-z0-9_-]+$/u)
    .optional()
    .describe('续读时传上次返回的 nextCursor，沿用白板、范围和 include。'),
});

export type ContextInput = z.infer<typeof contextSchema>;

export const workbookContextSchema = z.strictObject({
  workbookId: id.describe('独立工作簿 ID。可通过 artifact_list 查找。'),
  sheetId: id.optional().describe('指定工作表，不传时读取全簿的紧凑预览。'),
  address: workbookAddress
    .optional()
    .describe('工作表的 A1 范围，如 A1:E9。指定范围时传 sheetId。'),
  revision: revision.optional(),
});
export const artifactContextSchema = contextSchema.extend({
  workUri: z
    .string()
    .max(256)
    .optional()
    .describe('Studio 文档或工作簿链接，已含作品 ID 和保存版次。与显式 ID、revision 二选一。'),
  ...documentContextSchema.omit({ revision: true, documentId: true }).shape,
  documentId: documentContextSchema.shape.documentId.optional(),
  workbookId: workbookContextSchema.shape.workbookId.optional(),
  sheetId: workbookContextSchema.shape.sheetId,
  address: workbookContextSchema.shape.address,
});

export type ContextScope = z.infer<typeof scope>;
export type ContextRegion = z.infer<typeof region>;

export function contextCursor(input?: string) {
  if (!input) {
    return;
  }

  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(input, 'base64url').toString('utf8')));
  } catch (error) {
    throw new BridgeError('INVALID_ARGUMENT', '续读游标无效，请从第一页重新读取。', {
      cause: error,
    });
  }
}

export function nextContextCursor(key: string, version: bigint, offset: number): string {
  return Buffer.from(JSON.stringify({ key, revision: version.toString(), offset })).toString(
    'base64url',
  );
}

function inRegion(geometry: Geometry | undefined, bounds: ContextRegion): boolean {
  if (!geometry) {
    return false;
  }

  const { x, y, width, height, rotation } = geometry;
  const radians = (rotation * Math.PI) / 180;
  const sine = Math.abs(Math.sin(radians));
  const cosine = Math.abs(Math.cos(radians));
  const halfWidth = (cosine * width + sine * height) / 2;
  const halfHeight = (sine * width + cosine * height) / 2;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const overlappingX =
    centerX + halfWidth >= bounds.x && centerX - halfWidth <= bounds.x + bounds.width;
  const overlappingY =
    centerY + halfHeight >= bounds.y && centerY - halfHeight <= bounds.y + bounds.height;

  return overlappingX && overlappingY;
}

function sectionObjects(objects: readonly ObjectMetadata[], sectionId: string) {
  const children = new Map<string, string[]>();
  for (const { objectId, parentId } of objects) {
    if (parentId) {
      const siblings = children.get(parentId) ?? [];
      siblings.push(objectId);
      children.set(parentId, siblings);
    }
  }

  const selected = new Set([sectionId]);
  for (const parent of selected) {
    for (const child of children.get(parent) ?? []) {
      selected.add(child);
    }
  }

  return objects.filter(({ objectId }) => selected.has(objectId));
}

export function selectContextObjects(objects: readonly ObjectMetadata[], scope: ContextScope) {
  switch (scope.kind) {
    case 'board':
      return { objects, missing: [] };
    case 'region':
      return {
        objects: objects.filter(({ geometry }) => inRegion(geometry, scope.bounds)),
        missing: [],
      };
    case 'objects': {
      const ids = new Set(scope.objectIds);
      const selected = objects.filter(({ objectId }) => ids.delete(objectId));
      return { objects: selected, missing: [...ids] };
    }
    case 'section': {
      const found = objects.find(({ objectId }) => objectId === scope.sectionId);
      if (!found || found.kind !== 'section') {
        return { objects: [], missing: [scope.sectionId] };
      }

      return { objects: sectionObjects(objects, scope.sectionId), missing: [] };
    }
  }
}
