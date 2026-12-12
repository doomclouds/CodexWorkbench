import { catalogWorkKey, catalogWorkSummary } from '../../data/catalog/index.js';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { CatalogFolderService, CatalogWork } from '../../data/catalog/index.js';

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

type WorkDrag = {
  readonly work: CatalogWork;
  readonly sourceFolderId?: string;
  readonly projectId?: string;
};

const workDragType = 'application/x-luming-studio-work';

export function useWorkFolderDrag(
  blocked: boolean,
  onDropWork: (work: CatalogWork, folderId: FolderId) => void,
  projectFor: (folderId: FolderId) => string | undefined,
) {
  const active = useRef<WorkDrag>(undefined);
  const [draggedWorkKey, setDraggedWorkKey] = useState<string>();
  const [target, setTarget] = useState<{ readonly folderId?: string }>();

  function finish() {
    active.current = undefined;
    setDraggedWorkKey(undefined);
    setTarget(undefined);
  }

  function start(event: DragEvent<HTMLButtonElement>, work: CatalogWork, folderId: FolderId) {
    const entry = catalogWorkSummary(work);
    if (blocked || entry.canManage !== true) {
      event.preventDefault();
      return;
    }

    const key = catalogWorkKey(work);
    event.dataTransfer.setData(workDragType, key);
    event.dataTransfer.effectAllowed = 'move';
    active.current = { work, sourceFolderId: folderId, projectId: entry.projectId };
    setDraggedWorkKey(key);
  }

  function destination(folderId: FolderId) {
    function accepts(event: DragEvent<HTMLElement>) {
      const source = active.current;
      if (blocked || !source || source.sourceFolderId === folderId) {
        return false;
      }

      const inProject = !source.projectId || source.projectId === projectFor(folderId);
      return inProject && event.dataTransfer.types.includes(workDragType);
    }

    function handleOver(event: DragEvent<HTMLElement>) {
      if (accepts(event)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setTarget((current) => (current && current.folderId === folderId ? current : { folderId }));
      }
    }

    function handleLeave(event: DragEvent<HTMLElement>) {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) {
        return;
      }

      setTarget((current) => (current?.folderId === folderId ? undefined : current));
    }

    function handleDrop(event: DragEvent<HTMLElement>) {
      const source = active.current;
      if (!source || !accepts(event)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      finish();
      onDropWork(source.work, folderId);
    }

    return {
      onDragEnter: handleOver,
      onDragOver: handleOver,
      onDragLeave: handleLeave,
      onDrop: handleDrop,
    };
  }

  return { draggedWorkKey, target, start, finish, destination };
}

export type WorkFolderDrag = ReturnType<typeof useWorkFolderDrag>;
