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
import {
  readBoardEditReceipt,
  runBoardEdit,
  type PlanBoardEdit,
  type BoardCommand,
} from './run-board-edit.js';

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

  function execute(
    actor: Actor,
    { boardId, commandId, signature }: BoardCommand<unknown>,
    kind: 'geometry' | 'content',
    plan: PlanBoardEdit,
  ) {
    return runBoardEdit(
      repository,
      actor,
      { boardId, commandId },
      { kind, signature, savedAtMillis: now() },
      plan,
      boardChanges,
    );
  }

  return {
    editGeometry(actor, command) {
      const { operation, signature } = command;
      return execute(actor, command, 'geometry', (writer, board) =>
        operation.kind === 'paste'
          ? pasteBoardObjects(writer, board, actor, operation, signature)
          : planGeometryEdit(writer, board, operation),
      );
    },
    editContent(actor, command) {
      const { operation } = command;
      return execute(actor, command, 'content', (writer, board) =>
        planContentEdit(writer, board, operation),
      );
    },
    async attachImage(actor, command) {
      const receipt = await editImage(actor, command, planImageEdit);

      return publishBoardContentChange(receipt, boardChanges);
    },
    attachVideo(actor, command) {
      const { operation } = command;
      return execute(actor, command, 'content', (writer, board) =>
        planVideoEdit(writer, board, operation),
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
    reverseEdit(actor, command) {
      const { operation } = command;
      return execute(actor, command, 'geometry', (writer, board) =>
        planBoardReverse(writer, board, actor, operation),
      );
    },
    getEditReceipt: (actor, identity) => readBoardEditReceipt(repository, actor, identity),
  };
}
