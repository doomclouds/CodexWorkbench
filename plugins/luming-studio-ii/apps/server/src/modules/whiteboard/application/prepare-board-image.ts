import {
  encodeSafeSvgImage,
  inspectVideo,
  looksLikeSvgImage,
  maximumBoardImageBytes,
  planDocumentImageAsset,
  readSafeSvgImage,
  planImageChanges,
  planVideoChanges,
  type MediaChanges,
  type BoardEditRejected,
  type ImageOperation,
  type VideoOperation,
  type Actor,
  type BoardEditDecision,
  type BoardEditReceipt,
  type BoardHeader,
  type SafeSvgImage,
} from '../domain/index.js';
import type { BoardEditRepository, BoardEditWriter } from '../ports/index.js';
import { readBoardEditReceipt, runBoardEdit, type BoardCommand } from './run-board-edit.js';

export type ValidateUploadedSvg = (svg: string) => Promise<boolean>;

export interface DocumentImageOperation {
  readonly objectId: string;
  readonly assetId: string;
  readonly content: Uint8Array;
}

function reserveAttachment(
  writer: BoardEditWriter,
  boardId: string,
  objectId: string,
  plan: MediaChanges | BoardEditRejected,
): BoardEditDecision {
  if (plan.kind === 'rejected') {
    return plan;
  }

  const used = writer.hasUsedObjectId(boardId, objectId);
  const asset = writer.getExportAsset?.(boardId, plan.assets[0].assetId, 0);

  return used || asset ? { kind: 'rejected', reason: 'invalidEdit' } : plan;
}

export function planVideoEdit(
  writer: BoardEditWriter,
  { boardId }: BoardHeader,
  operation: VideoOperation,
) {
  const plan = planVideoChanges(boardId, operation);

  return reserveAttachment(writer, boardId, operation.objectId, plan);
}

export function readArchivedSvgImage(content: Uint8Array): Uint8Array | undefined {
  if (content.byteLength > maximumBoardImageBytes) {
    return undefined;
  }

  const svg = readSafeSvgImage(content);
  if (!svg) {
    return undefined;
  }

  const bytes = encodeSafeSvgImage(svg, maximumBoardImageBytes);

  return bytes.byteLength <= maximumBoardImageBytes ? bytes : undefined;
}

export async function prepareBoardAsset(
  boardId: string,
  assetId: string,
  content: Uint8Array,
  validateUploadedSvg: ValidateUploadedSvg,
) {
  let vector: SafeSvgImage | undefined;
  if (looksLikeSvgImage(content)) {
    vector = readSafeSvgImage(content);
    if (!vector || !(await validateUploadedSvg(vector.markup))) {
      return undefined;
    }
  }

  const image = planDocumentImageAsset(boardId, assetId, content, vector);
  if (image.kind === 'changes') {
    const [{ mimeType, bytes }] = image.assets;

    return { mimeType, bytes };
  }

  const mimeType = inspectVideo(content);

  return mimeType ? { mimeType, bytes: content } : undefined;
}

function planDocumentImage(
  writer: BoardEditWriter,
  boardId: string,
  { objectId, assetId, content }: DocumentImageOperation,
  vector?: SafeSvgImage,
): BoardEditDecision {
  const [document] = writer.getObjects(boardId, [objectId]);
  if (!document) {
    return { kind: 'rejected', reason: 'objectNotFound' };
  }
  if (document.kind !== 'document') {
    return { kind: 'rejected', reason: 'unsupportedKind' };
  }
  if (writer.getExportAsset?.(boardId, assetId, 0)) {
    return { kind: 'rejected', reason: 'invalidEdit' };
  }

  return planDocumentImageAsset(boardId, assetId, content, vector);
}

export function createImageEdit(
  repository: BoardEditRepository,
  now: () => number,
  validateUploadedSvg?: ValidateUploadedSvg,
) {
  async function editImage<T extends { readonly content: Uint8Array }>(
    actor: Actor,
    { operation, signature, boardId, commandId }: BoardCommand<T>,
    plan: (
      writer: BoardEditWriter,
      boardId: string,
      operation: T,
      vector?: SafeSvgImage,
    ) => BoardEditDecision,
  ): Promise<BoardEditReceipt> {
    const identity = { boardId, commandId };
    let vector: SafeSvgImage | undefined;
    if (looksLikeSvgImage(operation.content)) {
      const prior = readBoardEditReceipt(repository, actor, identity, { signature });
      if (prior) {
        return prior;
      }
      if (operation.content.byteLength > maximumBoardImageBytes) {
        return { ...identity, outcome: { kind: 'rejected', reason: 'tooLarge' } };
      }

      vector = readSafeSvgImage(operation.content);
      if (!vector || !validateUploadedSvg || !(await validateUploadedSvg(vector.markup))) {
        return { ...identity, outcome: { kind: 'rejected', reason: 'invalidImage' } };
      }
    }

    return runBoardEdit(
      repository,
      actor,
      { ...identity, kind: 'image', signature, savedAtMillis: now() },
      (writer, board) => plan(writer, board.boardId, operation, vector),
    );
  }

  return {
    board: (actor: Actor, command: BoardCommand<ImageOperation>) =>
      editImage(actor, command, (writer, boardId, operation, vector) =>
        reserveAttachment(
          writer,
          boardId,
          operation.objectId,
          planImageChanges(boardId, operation, vector),
        ),
      ),
    document: (actor: Actor, command: BoardCommand<DocumentImageOperation>) =>
      editImage(actor, command, planDocumentImage),
  };
}
