import { useEffect, useState, useSyncExternalStore } from 'react';
import type { WhiteboardMoveCommand, WhiteboardMoveReceipt } from '../../data/whiteboard/index.js';
import type {
  CanvasMoveIntent,
  CanvasNudgeScope,
  CanvasProps,
} from '../../ui/domain/canvas/index.js';

import type { WhiteboardSession } from './session/use-whiteboard-session.js';
import { createWorkspaceFeed } from './viewport-feed.js';

interface PendingMove {
  readonly edits: readonly CanvasMoveIntent[];
  readonly command: WhiteboardMoveCommand;
}

type MoveState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saved'; readonly revision: bigint; readonly scope?: CanvasNudgeScope }
  | { readonly kind: 'saving' | 'checking'; readonly move: PendingMove }
  | { readonly kind: 'unknown'; readonly move: PendingMove; readonly detail: string }
  | { readonly kind: 'conflict' | 'rejected'; readonly detail: string };

const rejectionMessages = new Map([
  ['forbidden', '当前没有编辑权限。'],
  ['geometryLocked', '对象已锁定。'],
  ['invalidMove', '服务端拒绝了这次位置变更。'],
  ['commandIdReuse', '移动命令 ID 已被不同的请求使用。'],
]);
const noReceipt = '服务端暂无这条移动的回执。';
const emptyEdits: readonly CanvasMoveIntent[] = [];
const idleNudge = { kind: 'idle' } as const;

function requestError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return typeof error === 'string' ? error : '请求失败。';
}

function nudgeScope(edit?: CanvasMoveIntent): CanvasNudgeScope | undefined {
  if (edit?.nudgeSelection) {
    return { selection: edit.nudgeSelection, targets: edit.changes.map(({ id }) => id) };
  }
}

function reportReceipt(receipt: WhiteboardMoveReceipt, edit?: CanvasMoveIntent): MoveState {
  switch (receipt.kind) {
    case 'applied':
      return { kind: 'saved', revision: receipt.revision, scope: nudgeScope(edit) };
    case 'conflict':
      return {
        kind: 'conflict',
        detail:
          receipt.reason === 'targetsChanged' ? '移动目标已变更。' : '对象位置已被其他操作更新。',
      };
    case 'rejected':
      return {
        kind: 'rejected',
        detail: rejectionMessages.get(receipt.reason) ?? '服务端拒绝了这次移动。',
      };
  }
}

export function useMoveSession(
  session: WhiteboardSession,
  boardId: string,
  canEdit: boolean,
  createCommandId: () => string,
  onReceipt: (receipt: WhiteboardMoveReceipt) => void,
) {
  const [feedback] = useState(() => createWorkspaceFeed<MoveState>({ kind: 'idle' }));
  const state = useSyncExternalStore(feedback.subscribe, feedback.read, feedback.read);
  useEffect(
    () => () => {
      feedback.stage({ kind: 'idle' });
    },
    [feedback],
  );

  function pending(move: PendingMove) {
    const current = feedback.read();
    return 'move' in current && current.move === move;
  }

  function prepareReceipt(move: PendingMove, receipt: WhiteboardMoveReceipt) {
    if (!pending(move)) {
      return;
    }

    const publish = feedback.stage(reportReceipt(receipt, move.edits[0]));

    return () => {
      publish();
      onReceipt(receipt);
      if (receipt.kind === 'conflict') {
        session.reload();
      }
    };
  }

  async function request(move: PendingMove, kind: 'saving' | 'checking') {
    const prepare = (receipt: WhiteboardMoveReceipt) => prepareReceipt(move, receipt);
    let message = '';
    if (kind === 'saving') {
      try {
        await session.submitMove(move.command, prepare);
        return;
      } catch (error) {
        if (!pending(move)) {
          return;
        }

        message = requestError(error);
      }
    }

    const prefix = message ? message + ' ' : '';
    try {
      const receipt = await session.readReceipt(move.command.commandId, prepare);
      return receipt ? undefined : prefix + noReceipt;
    } catch (error) {
      return prefix + '查询回执失败。' + requestError(error);
    }
  }

  function run(move: PendingMove, kind: 'saving' | 'checking') {
    function unknown(detail: string | undefined) {
      if (detail !== undefined && pending(move)) {
        feedback.update({ kind: 'unknown', move, detail });
      }
    }

    feedback.update({ kind, move });
    request(move, kind)
      .then(unknown)
      .catch((error: unknown) => unknown(requestError(error)));
  }

  function handleEdit(intent: CanvasMoveIntent) {
    if (!canEdit || 'move' in feedback.read()) {
      return;
    }

    let commandId: string;
    try {
      commandId = createCommandId();
    } catch (error) {
      feedback.update({ kind: 'rejected', detail: requestError(error) });
      return;
    }

    const targets = intent.changes.map(({ id, expectedVersion }) => ({
      id,
      expectedGeometryVersion: BigInt(expectedVersion),
    }));
    const move: PendingMove = {
      edits: [intent],
      command: { boardId, commandId, delta: intent.delta, targets },
    };

    run(move, 'saving');
  }

  function resume(kind: 'saving' | 'checking') {
    const current = feedback.read();
    if (current.kind === 'unknown' && (kind === 'checking' || canEdit)) {
      run(current.move, kind);
    }
  }

  const pendingEdits = 'move' in state ? state.move.edits : emptyEdits;

  return {
    state,
    pendingEdits,
    handleEdit,
    canRetry: canEdit,
    retryMove: () => resume('saving'),
    checkReceipt: () => resume('checking'),
    nudgeSave: nudgeSaveFor(state),
  };
}

function nudgeSaveFor(state: MoveState): CanvasProps['nudgeSave'] {
  if (state.kind === 'saved') {
    return { kind: 'confirmed', revision: Number(state.revision), scope: state.scope };
  }

  const scope = state.kind === 'saving' ? nudgeScope(state.move.edits[0]) : undefined;
  return scope ? { kind: 'saving', ...scope } : idleNudge;
}
