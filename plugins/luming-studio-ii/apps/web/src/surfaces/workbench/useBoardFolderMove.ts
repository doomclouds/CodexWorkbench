import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { CatalogBoardSummary, CatalogFolderService } from '../../data/catalog/index.js';

type FolderId = string | undefined;

export function useBoardFolderMove(service: CatalogFolderService | undefined, onMoved: () => void) {
  const pending = useRef<AbortController>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
    },
    [service],
  );

  function move(boardId: string, folderId: FolderId, onSaved?: () => void) {
    if (!service || pending.current) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setError(undefined);
    setBusy(true);

    function finish() {
      pending.current = undefined;
      setBusy(false);
    }

    service
      .moveBoardToFolder({ boardId, folderId }, signal)
      .then(() => {
        if (!signal.aborted) {
          finish();
          onMoved();
          onSaved?.();
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          finish();
          const detail = cause instanceof Error ? cause.message : '';
          setError('移动白板失败。' + detail);
        }
      });
  }

  return { busy, error, move, dismiss: () => setError(undefined) };
}

type BoardDrag = {
  readonly boardId: string;
  readonly sourceFolderId?: string;
};

const boardDragType = 'application/x-luming-studio-board';

export function useBoardFolderDrag(
  blocked: boolean,
  onDropBoard: (boardId: string, folderId: FolderId) => void,
) {
  const active = useRef<BoardDrag>(undefined);
  const [draggedBoardId, setDraggedBoardId] = useState<string>();
  const [target, setTarget] = useState<{ readonly folderId?: string }>();

  function finish() {
    active.current = undefined;
    setDraggedBoardId(undefined);
    setTarget(undefined);
  }

  function start(
    event: DragEvent<HTMLButtonElement>,
    board: CatalogBoardSummary,
    folderId: FolderId,
  ) {
    if (blocked || board.canManage !== true) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.setData(boardDragType, board.boardId);
    event.dataTransfer.effectAllowed = 'move';
    active.current = { boardId: board.boardId, sourceFolderId: folderId };
    setDraggedBoardId(board.boardId);
  }

  function accepts(event: DragEvent<HTMLElement>, folderId: FolderId) {
    return (
      !blocked &&
      active.current !== undefined &&
      active.current.sourceFolderId !== folderId &&
      event.dataTransfer.types.includes(boardDragType)
    );
  }

  function over(event: DragEvent<HTMLElement>, folderId: FolderId) {
    if (accepts(event, folderId)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setTarget((current) => (current && current.folderId === folderId ? current : { folderId }));
    }
  }

  function leave(event: DragEvent<HTMLElement>, folderId: FolderId) {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) {
      return;
    }

    setTarget((current) => (current?.folderId === folderId ? undefined : current));
  }

  function drop(event: DragEvent<HTMLElement>, folderId: FolderId) {
    const board = active.current;
    if (!board || !accepts(event, folderId)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    finish();
    onDropBoard(board.boardId, folderId);
  }

  return { draggedBoardId, target, start, finish, over, leave, drop };
}

export type BoardFolderDrag = ReturnType<typeof useBoardFolderDrag>;
