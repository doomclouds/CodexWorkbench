import { createRequest } from '../rpc/unary.js';
import { BoardEditService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/edits';
import type { WhiteboardPost } from './contracts.js';
import type {
  UploadBoardDocumentImageCommand,
  UploadBoardDocumentImageResult,
} from './edits-types.js';
import { readBoardEditReceipt } from './protocol/edit-receipt.js';

const archiveAssets = '/studio-archive-assets/';
const documentAsset = /^document-image-[0-9a-f]{64}$/u;

function validatedAssetUrl(url: string, boardId: string): string {
  const prefix = archiveAssets + boardId + '/';
  if (!url.startsWith(prefix) || !documentAsset.test(url.slice(prefix.length))) {
    throw new Error('The saved document image does not have a board-scoped asset URL.');
  }

  return url;
}

export function createDocumentImageUpload(post: WhiteboardPost) {
  const request = createRequest(post);
  return async (
    command: UploadBoardDocumentImageCommand,
    signal?: AbortSignal,
  ): Promise<UploadBoardDocumentImageResult> => {
    const { boardId, commandId } = command;
    const response = await request(
      BoardEditService.method.uploadBoardDocumentImage,
      command,
      signal,
    );
    const receipt = readBoardEditReceipt(response.receipt, boardId, commandId, (source) => source);
    if (receipt.kind !== 'applied') {
      if (response.assetUrl !== undefined) {
        throw new Error('A rejected document image upload returned an asset URL.');
      }

      return { receipt };
    }

    const boardChanges =
      receipt.objects.length +
      receipt.order.length +
      receipt.payloads.length +
      receipt.removedIds.length;

    if (boardChanges !== 0) {
      throw new Error('A document image upload changed the board directly.');
    }
    if (response.assetUrl === undefined) {
      throw new Error('该图片已被清理，请重新选择图片上传。');
    }

    return { receipt, assetUrl: validatedAssetUrl(response.assetUrl, boardId) };
  };
}
