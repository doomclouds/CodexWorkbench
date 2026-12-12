import { createRequest } from '../rpc/unary.js';
import {
  FeedbackService,
  FeedbackThreadStatus,
} from '@codexworkbench/luming-studio-ii-contracts/feedback/service';
import type { BoardFeedbackService, FeedbackPost } from './contracts.js';
import { readFeedbackMessage, readFeedbackReceipt, readFeedbackThread } from './decode.js';
import { encodeFeedbackCommand } from './encode.js';

export type {
  BoardFeedbackService,
  FeedbackAnchor,
  FeedbackCommand,
  FeedbackContentTarget,
  FeedbackContentUnit,
  FeedbackListRequest,
  FeedbackMessage,
  FeedbackObjectTarget,
  FeedbackOperation,
  FeedbackPage,
  FeedbackPoint,
  FeedbackPost,
  FeedbackReceipt,
  FeedbackRejection,
  FeedbackSelectionTarget,
  FeedbackStatus,
  FeedbackTarget,
  FeedbackThread,
  FeedbackThreadPage,
  FeedbackThreadRequest,
  FrozenFeedbackObject,
} from './contracts.js';

const threadStatus = {
  open: FeedbackThreadStatus.OPEN,
  resolved: FeedbackThreadStatus.RESOLVED,
};

export function createBoardFeedbackService(post: FeedbackPost): BoardFeedbackService {
  const request = createRequest(post);
  const { listThreads, getThread, applyFeedback, getFeedbackReceipt } = FeedbackService.method;

  return {
    async listThreads(
      { boardId, pageSize, cursor, status, authorId, authoredByViewer, pendingAttachment },
      signal,
    ) {
      const response = await request(
        listThreads,
        {
          boardId,
          pageSize,
          cursor,
          status: status ? threadStatus[status] : undefined,
          authorActorId: authorId,
          authoredByViewer,
          pendingAttachment,
        },
        signal,
      );

      return {
        items: response.threads.map(readFeedbackThread),
        nextCursor: response.nextCursor,
        canWrite: response.canWrite,
      };
    },
    async getThread(query, signal) {
      const response = await request(getThread, query, signal);
      if (response.thread?.threadId !== query.threadId) {
        throw new Error('备注服务返回了不同的讨论。');
      }

      return {
        thread: readFeedbackThread(response.thread),
        items: response.replies.map(readFeedbackMessage),
        nextCursor: response.nextCursor,
        canWrite: response.canWrite,
      };
    },
    async apply(command, signal) {
      const response = await request(applyFeedback, encodeFeedbackCommand(command), signal);

      return readFeedbackReceipt(response.receipt, command.boardId, command.commandId);
    },
    async getReceipt(boardId, commandId, signal) {
      const { result } = await request(getFeedbackReceipt, { boardId, commandId }, signal);
      if (result.case === 'receipt') {
        return readFeedbackReceipt(result.value, boardId, commandId);
      }
      if (result.case === 'notRecorded' && result.value.commandId === commandId) {
        return undefined;
      }

      throw new Error('备注回执查询未返回匹配的结果。');
    },
  };
}
