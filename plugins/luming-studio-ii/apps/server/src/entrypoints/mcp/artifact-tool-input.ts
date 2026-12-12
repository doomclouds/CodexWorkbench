import * as z from 'zod';
import { invalidArgument } from './errors.js';

export function action<Name extends string, Fields extends z.ZodRawShape>(
  name: Name,
  fields: Fields,
) {
  return z.strictObject({ action: z.literal(name), ...fields });
}

type NamedAction<Name extends string> = { shape: { action: z.ZodLiteral<Name> } };

export function actionNames<Name extends string>({
  options,
}: {
  options: readonly NamedAction<Name>[];
}) {
  return z.enum(options.map((option) => option.shape.action.value));
}

export const agentIdentifier = z.string().regex(/^[A-Za-z0-9_.:-]{1,160}$/u);
export const studioId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);

const coordinate = z.number().min(-10_000_000).max(10_000_000);
const extent = z.number().positive().max(10_000_000);
export const boardBounds = z.strictObject({
  x: coordinate,
  y: coordinate,
  width: extent,
  height: extent,
});
export const boardRect = z.strictObject({ x: coordinate, y: coordinate, w: extent, h: extent });

export const artifactIdentifier = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\p{Cc}]+$/u);

export const decimalRevision = z.string().regex(/^(?:0|[1-9][0-9]{0,19})$/u);
export const artifactVersion = z.union([
  z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  decimalRevision,
]);

export const maximumUint64 = 18_446_744_073_709_551_615n;

export function modelVersion(value: z.infer<typeof artifactVersion> | undefined) {
  if (value === undefined) {
    return undefined;
  }

  const version = BigInt(value);
  if (version > maximumUint64) {
    throw invalidArgument('版本超出服务支持的整数范围。');
  }

  return version;
}

function sharedIdentifier(current: string | undefined, legacy: string | undefined) {
  if (current && legacy && current !== legacy) {
    throw invalidArgument('新旧字段不能指定两个不同的 ID。');
  }

  return current ?? legacy;
}

export function modelBoardId(value: { readonly boardId?: string; readonly artifactId?: string }) {
  const boardId = sharedIdentifier(value.boardId, value.artifactId);
  if (!boardId) {
    throw invalidArgument('请指定白板 artifactId。');
  }

  return boardId;
}

export function modelCommandId(value: {
  readonly commandId?: string;
  readonly operationId?: string;
}) {
  const commandId = sharedIdentifier(value.commandId, value.operationId);
  if (!commandId) {
    throw invalidArgument('请提供稳定的 operationId，重试时使用同一 ID。');
  }

  return commandId;
}
