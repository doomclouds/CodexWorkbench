import { createRequest } from '../rpc/unary.js';
import {
  BoardEditService as wireService,
  type BoardEditReceipt as WireReceipt,
} from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import type { WhiteboardPayloadBody, WhiteboardPost } from './contracts.js';
import { createDocumentImageUpload } from './document-images.js';
import type {
  BoardEditReceipt,
  EditBoardGeometryOperation,
  EditObjectContentOperation,
  WhiteboardEditService,
} from './edits-types.js';
import { writeContent } from './protocol/edit-content.js';
import { writeGeometry } from './protocol/edit-geometry.js';
import { readBoardEditReceipt } from './protocol/edit-receipt.js';

function confirmedPayloadKind(
  kind: EditObjectContentOperation['kind'],
): WhiteboardPayloadBody['kind'] {
  if (kind === 'svgSource') {
    return 'svg';
  }

  return kind === 'crop' ? 'image' : kind;
}

function confirmCreated(receipt: BoardEditReceipt, ids: readonly string[]): void {
  if (receipt.kind !== 'applied') {
    return;
  }

  const changed = new Set(receipt.objects.map(({ id }) => id));
  if (ids.some((id) => !changed.has(id))) {
    throw new Error('Whiteboard edit response did not confirm creation of the requested objects.');
  }
}

function confirmGeometry(receipt: BoardEditReceipt, operation: EditBoardGeometryOperation): void {
  if (operation.kind === 'create') {
    const { attachment, object } = operation;
    const ids = attachment ? [object.id, attachment.connectorId] : [object.id];
    confirmCreated(receipt, ids);
  }
  if (operation.kind === 'createSection') {
    confirmCreated(receipt, [operation.sectionId]);
  }
  if (operation.kind === 'duplicate' || operation.kind === 'paste') {
    confirmCreated(
      receipt,
      operation.targets.map(({ newObjectId }) => newObjectId),
    );
  }
}

function confirmContent(
  receipt: BoardEditReceipt,
  objectId: string,
  kind: WhiteboardPayloadBody['kind'],
): void {
  if (receipt.kind !== 'applied') {
    return;
  }

  const confirmed = receipt.payloads.some(
    (result) =>
      result.kind === 'loaded' &&
      result.payload.id === objectId &&
      result.payload.body.kind === kind,
  );

  if (!confirmed) {
    throw new Error('Whiteboard edit response did not confirm the submitted object content.');
  }
}

export function createEditRequests(
  post: WhiteboardPost,
  resolveArchiveAsset: (source: string) => string,
) {
  const request = createRequest(post);
  const { getBoardEditReceipt } = wireService.method;

  function readReceipt(response: { receipt?: WireReceipt }, boardId: string, commandId: string) {
    return readBoardEditReceipt(response.receipt, boardId, commandId, resolveArchiveAsset);
  }

  const getReceipt: WhiteboardEditService['getReceipt'] = async (boardId, commandId, signal) => {
    const response = await request(getBoardEditReceipt, { boardId, commandId }, signal);

    return response.receipt && readReceipt(response, boardId, commandId);
  };

  return { request, readReceipt, getReceipt };
}

export function createWhiteboardEditService(
  post: WhiteboardPost,
  resolveArchiveAsset: (source: string) => string = (source) => source,
): Required<WhiteboardEditService> {
  const { request, readReceipt, getReceipt } = createEditRequests(post, resolveArchiveAsset);
  const {
    editBoardGeometry,
    editObjectContent,
    attachBoardImage,
    attachBoardVideo,
    reverseBoardEdit,
  } = wireService.method;

  function confirmAttachment(receipt: BoardEditReceipt, objectId: string, kind: 'image' | 'video') {
    confirmCreated(receipt, [objectId]);
    confirmContent(receipt, objectId, kind);

    return receipt;
  }

  return {
    uploadDocumentImage: createDocumentImageUpload(post),
    async reverseEdit({ boardId, commandId, source }, signal) {
      const response = await request(
        reverseBoardEdit,
        {
          boardId,
          commandId,
          source: {
            case: source.kind === 'move' ? 'moveCommandId' : 'editCommandId',
            value: source.commandId,
          },
        },
        signal,
      );

      return readReceipt(response, boardId, commandId);
    },
    async editGeometry(command, signal) {
      const { boardId, commandId, operation } = command;
      const response = await request(
        editBoardGeometry,
        writeGeometry(command, resolveArchiveAsset),
        signal,
      );
      const receipt = readReceipt(response, boardId, commandId);
      confirmGeometry(receipt, operation);

      return receipt;
    },
    async editContent(command, signal) {
      const { boardId, commandId, objectId, edit } = command;
      const response = await request(
        editObjectContent,
        writeContent(command, resolveArchiveAsset),
        signal,
      );
      const receipt = readReceipt(response, boardId, commandId);
      confirmContent(receipt, objectId, confirmedPayloadKind(edit.kind));

      return receipt;
    },
    async attachImage(command, signal) {
      const { boardId, commandId, objectId } = command;
      const response = await request(attachBoardImage, command, signal);
      return confirmAttachment(readReceipt(response, boardId, commandId), objectId, 'image');
    },
    async attachVideo(command, signal) {
      const { boardId, commandId, objectId } = command;
      const response = await request(attachBoardVideo, command, signal);
      return confirmAttachment(readReceipt(response, boardId, commandId), objectId, 'video');
    },
    getReceipt,
  };
}
