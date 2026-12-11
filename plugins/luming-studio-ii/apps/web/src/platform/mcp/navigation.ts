import type { StudioLocation } from '../navigation/index.js';
import type { McpRestoredView } from './context.js';

type Listener = () => void;

function sameLocation(first: StudioLocation, second: StudioLocation) {
  if (first.kind === 'whiteboard' && second.kind === 'whiteboard') {
    return first.boardId === second.boardId;
  }
  if (first.kind === 'workbook' && second.kind === 'workbook') {
    return first.workbookId === second.workbookId;
  }
  if (first.kind === 'document' && second.kind === 'document') {
    return first.documentId === second.documentId;
  }
  if (first.kind === 'html-page' && second.kind === 'html-page') {
    return first.pageId === second.pageId;
  }

  return first.kind === second.kind;
}

export function createMcpNavigation(readOpeningId: () => string | number | undefined) {
  let location: StudioLocation = { kind: 'workbench' };
  let currentProjectId: string | undefined;
  let writtenLocally = false;
  let openingId: string | number | undefined;
  let restoredView: McpRestoredView | undefined;
  const listeners = new Set<Listener>();

  function setLocation(next: StudioLocation) {
    if (!sameLocation(location, next)) {
      location = next;
      for (const listener of listeners) {
        listener();
      }
    }
  }

  return {
    read: () => location,
    readCurrentProjectId: () => currentProjectId,
    receiveProject(projectId: string | undefined) {
      if (currentProjectId !== projectId) {
        currentProjectId = projectId;
        for (const listener of listeners) {
          listener();
        }
      }
    },
    readBoardView: () => restoredView,
    write(next: StudioLocation) {
      openingId ??= readOpeningId();
      writtenLocally = true;
      restoredView = undefined;
      location = next;
    },
    restore(view: McpRestoredView) {
      openingId ??= readOpeningId();
      writtenLocally = true;
      restoredView = view;
      setLocation({ kind: 'whiteboard', boardId: view.boardId });
    },
    discardRestoredView(boardId: string) {
      if (restoredView?.boardId !== boardId) {
        return false;
      }

      restoredView = undefined;
      setLocation({ kind: 'workbench' });

      return true;
    },
    subscribe(listener: Listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    applyHostLocation(boardId: string | undefined, id: string | number | undefined) {
      if (boardId === undefined) {
        return false;
      }

      const differentCall = id !== undefined && openingId !== undefined && id !== openingId;
      if (id !== undefined) {
        openingId = id;
      }
      if (writtenLocally && !differentCall) {
        return false;
      }

      writtenLocally = false;
      restoredView = undefined;
      setLocation({ kind: 'whiteboard', boardId });

      return true;
    },
  };
}
