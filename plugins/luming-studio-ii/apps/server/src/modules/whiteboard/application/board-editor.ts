import {
  archiveMediaSource,
  type Actor,
  type BoardEditIdentity,
  type BoardEditDecision,
  type BoardHeader,
  type GeometryOperation,
  type ImageOperation,
} from '../domain/index.js';
import type { BoardEditRepository, BoardEditWriter } from '../ports/index.js';
import { publishBoardContentChange, type BoardChangePublication } from './board-content-changes.js';
import { pasteBoardObjects } from './clipboard-paste.js';
import { planContentEdit } from './edit-content.js';
import { planGeometryEdit } from './edit-geometry.js';
import {
  createImageEdit,
  planVideoEdit,
  type DocumentImageOperation,
  type ValidateUploadedSvg,
} from './prepare-board-image.js';
import { planBoardReverse, type BoardReverseSource } from './reverse-board-edit.js';
import { readBoardEditReceipt, runBoardEdit, type BoardCommand } from './run-board-edit.js';

export type BoardEditorApplication = ReturnType<typeof createBoardEditorApplication>;

export function createBoardEditorApplication(
  repository: BoardEditRepository,
  now: () => number,
  validateUploadedSvg?: ValidateUploadedSvg,
  boardChanges?: BoardChangePublication,
) {
  const editImage = createImageEdit(repository, now, validateUploadedSvg);

  function edit<T>(
    kind: 'geometry' | 'content',
    plan: (
      writer: BoardEditWriter,
      board: BoardHeader,
      operation: T,
      actor: Actor,
      signature: string,
    ) => BoardEditDecision,
  ) {
    return (actor: Actor, { boardId, commandId, signature, operation }: BoardCommand<T>) =>
      runBoardEdit(
        repository,
        actor,
        { boardId, commandId, kind, signature, savedAtMillis: now() },
        (writer, board) => plan(writer, board, operation, actor, signature),
        boardChanges,
      );
  }

  return {
    editGeometry: edit<GeometryOperation>(
      'geometry',
      (writer, board, operation, actor, signature) =>
        operation.kind === 'paste'
          ? pasteBoardObjects(writer, board, actor, operation, signature)
          : planGeometryEdit(writer, board, operation),
    ),
    editContent: edit('content', planContentEdit),
    async attachImage(actor: Actor, command: BoardCommand<ImageOperation>) {
      const receipt = await editImage.board(actor, command);
      return publishBoardContentChange(receipt, boardChanges);
    },
    attachVideo: edit('content', planVideoEdit),
    async uploadDocumentImage(actor: Actor, command: BoardCommand<DocumentImageOperation>) {
      const receipt = await editImage.document(actor, command);
      const {
        boardId,
        operation: { assetId },
      } = command;
      const available =
        receipt.outcome.kind === 'applied' &&
        repository.read((reader) => reader.getExportAsset?.(boardId, assetId, 0) !== undefined);

      return {
        receipt,
        assetUrl: available ? archiveMediaSource(boardId, assetId) : undefined,
      };
    },
    reverseEdit: edit<BoardReverseSource>('geometry', (writer, board, operation, actor) =>
      planBoardReverse(writer, board, actor, operation),
    ),
    getEditReceipt: (actor: Actor, identity: BoardEditIdentity) =>
      readBoardEditReceipt(repository, actor, identity),
  };
}
