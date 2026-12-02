import type {
  Actor,
  BoardEditIdentity,
  BoardEditReceipt,
  ContentOperation,
  GeometryOperation,
  ImageOperation,
  VideoOperation,
} from '../domain/index.js';
import { archiveImageSource } from '../domain/index.js';
import type { BoardEditRepository } from '../ports/index.js';
import { planImageEdit, planVideoEdit } from './attach-image.js';
import { publishBoardContentChange, type BoardChangePublication } from './board-content-changes.js';
import { pasteBoardObjects } from './clipboard-paste.js';
import {
  planDocumentImageUpload,
  type DocumentImageOperation,
  type DocumentImageUpload,
} from './document-image.js';
import { planContentEdit } from './edit-content.js';
import { planGeometryEdit } from './edit-geometry.js';
import { createImageEdit, type ValidateUploadedSvg } from './prepare-board-image.js';
import { planBoardReverse, type BoardReverseSource } from './reverse-board-edit.js';
import { readBoardEditReceipt, runBoardEdit } from './run-board-edit.js';

interface BoardCommand<Operation> extends BoardEditIdentity {
  readonly operation: Operation;
  readonly signature: string;
}

export interface BoardEditorApplication {
  editGeometry(actor: Actor, command: BoardCommand<GeometryOperation>): BoardEditReceipt;
  editContent(actor: Actor, command: BoardCommand<ContentOperation>): BoardEditReceipt;
  attachImage(actor: Actor, command: BoardCommand<ImageOperation>): Promise<BoardEditReceipt>;
  attachVideo(actor: Actor, command: BoardCommand<VideoOperation>): BoardEditReceipt;
  uploadDocumentImage(
    actor: Actor,
    command: BoardCommand<DocumentImageOperation>,
  ): Promise<DocumentImageUpload>;
  reverseEdit(actor: Actor, command: BoardCommand<BoardReverseSource>): BoardEditReceipt;
  getEditReceipt(actor: Actor, identity: BoardEditIdentity): BoardEditReceipt | undefined;
}

export function createBoardEditorApplication(
  repository: BoardEditRepository,
  now: () => number,
  validateUploadedSvg?: ValidateUploadedSvg,
  boardChanges?: BoardChangePublication,
): BoardEditorApplication {
  const editImage = createImageEdit(repository, now, validateUploadedSvg);

  return {
    editGeometry(actor, { operation, signature, boardId, commandId }) {
      return runBoardEdit(
        repository,
        actor,
        { boardId, commandId },
        { kind: 'geometry', signature, savedAtMillis: now() },
        (writer, board) =>
          operation.kind === 'paste'
            ? pasteBoardObjects(writer, board, actor, operation, signature)
            : planGeometryEdit(writer, board, operation),
        boardChanges,
      );
    },
    editContent(actor, { operation, signature, boardId, commandId }) {
      return runBoardEdit(
        repository,
        actor,
        { boardId, commandId },
        {
          kind: 'content',
          signature,
          savedAtMillis: now(),
          requireOwner: operation.kind === 'convertEmbedToSvg',
        },
        (writer, board) => planContentEdit(writer, board, operation),
        boardChanges,
      );
    },
    async attachImage(actor, command) {
      const receipt = await editImage(actor, command, planImageEdit);

      return publishBoardContentChange(receipt, boardChanges);
    },
    attachVideo(actor, { operation, signature, boardId, commandId }) {
      return runBoardEdit(
        repository,
        actor,
        { boardId, commandId },
        { kind: 'content', signature, savedAtMillis: now() },
        (writer, board) => planVideoEdit(writer, board, operation),
        boardChanges,
      );
    },
    async uploadDocumentImage(actor, command) {
      const receipt = await editImage(actor, command, planDocumentImageUpload);
      const {
        boardId,
        operation: { assetId },
      } = command;
      const available =
        receipt.outcome.kind === 'applied' &&
        repository.read((reader) => reader.getExportAsset?.(boardId, assetId, 0) !== undefined);

      return {
        receipt,
        assetUrl: available ? archiveImageSource(boardId, assetId) : undefined,
      };
    },
    reverseEdit(actor, { operation, signature, boardId, commandId }) {
      return runBoardEdit(
        repository,
        actor,
        { boardId, commandId },
        { kind: 'geometry', signature, savedAtMillis: now() },
        (writer, board) => planBoardReverse(writer, board, actor, operation),
        boardChanges,
      );
    },
    getEditReceipt: (actor, identity) => readBoardEditReceipt(repository, actor, identity),
  };
}
