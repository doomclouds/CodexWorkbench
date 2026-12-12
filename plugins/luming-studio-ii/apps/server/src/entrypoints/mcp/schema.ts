import {
  panelChunkBytes,
  panelMaximumBytes,
  panelMaximumResponseBytes,
  panelProtocolVersion,
} from '@codexworkbench/luming-studio-ii-contracts/mcp/panel';
import * as z from 'zod';
import { studioId as id } from './artifact-tool-input.js';

const base64Chunk = z.string().max(Math.ceil(panelChunkBytes / 3) * 4);
const offset = z.number().int().min(0);
const version = z.literal(panelProtocolVersion);
const sessionId = z.uuid();
const coordinate = z.number().min(-1_000_000_000).max(1_000_000_000);
const panelCamera = z.strictObject({
  x: coordinate,
  y: coordinate,
  zoom: z.number().min(0.05).max(8),
});
const panelState = z.strictObject({
  boardId: id,
  selectedIds: z.array(id).max(40),
  selectedCount: z.number().int().min(0).max(0xffffffff),
  viewport: panelCamera,
  focusedObjectId: id.optional(),
  returnViewport: panelCamera.optional(),
});

export const openSchema = z.strictObject({ boardId: id.optional(), projectId: id.optional() });

export const bridgeSchema = z.discriminatedUnion('action', [
  z.strictObject({ version, action: z.literal('connect'), boardId: id.optional() }),
  z.strictObject({
    version,
    action: z.literal('view'),
    sessionId,
    viewId: id,
    sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    state: panelState.optional(),
  }),
  z.strictObject({
    version,
    action: z.literal('request'),
    sessionId,
    service: z.string().max(80),
    method: z.string().max(50),
    body: base64Chunk.optional(),
    uploadId: z.uuid().optional(),
    commandId: id.optional(),
  }),
  z.strictObject({
    version,
    action: z.literal('asset'),
    sessionId,
    boardId: id,
    assetId: id,
  }),
  z.strictObject({
    version,
    action: z.literal('upload'),
    sessionId,
    transferId: z.uuid().optional(),
    offset: offset.max(panelMaximumBytes),
    size: z.number().int().min(1).max(panelMaximumBytes),
    data: base64Chunk,
  }),
  z.strictObject({
    version,
    action: z.literal('download'),
    sessionId,
    transferId: z.uuid(),
    offset: offset.max(panelMaximumResponseBytes),
  }),
  z.strictObject({
    version,
    action: z.literal('release'),
    sessionId,
    transferId: z.uuid(),
  }),
  z.strictObject({ version, action: z.literal('close'), sessionId }),
]);

export type BridgeInput = z.infer<typeof bridgeSchema>;
