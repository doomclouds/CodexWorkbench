import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
} from 'react';
import {
  expandCanvasSelection,
  type CanvasObject,
  type CanvasPoint,
} from '../../ui/domain/canvas/index.js';
import type { BoardClipboardAccess, BoardMediaUpload } from './board-features.js';
import {
  boardClipboardText,
  canvasOwnsClipboard,
  encodeBoardSelection,
  readBoardClipboard,
  readClipboardEvent,
  writeClipboardEvent,
} from './board-clipboard.js';
import type { BoardClipboardSelection, GeometrySelectionAction } from './geometry-commands.js';

interface ClipboardOptions {
  readonly clipboard?: BoardClipboardAccess;
  readonly sourceBoardId: string;
  readonly sourceRevision: bigint;
  readonly objects: readonly CanvasObject[];
  readonly selection: readonly string[];
  readonly active: boolean;
  readonly canEdit: boolean;
  readonly hasLockedSelection: boolean;
  readonly onSelectionAction: (action: GeometrySelectionAction, ids: readonly string[]) => void;
  readonly onObjects: (source: BoardClipboardSelection) => void;
  readonly onText: (text: string) => void;
  readonly onSvg: (source: string) => void;
  readonly canvasArea: HTMLDivElement | null;
  readonly canDrop: boolean;
}

const textLimit = 20_000;

function isSvgSource(text: string) {
  return /^\s*(?:<\?xml\s[^?]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>|\/)/i.test(text);
}

const nativeDropTypes = new Set(['image', 'video']);

export function useWorkspaceTransfers(options: ClipboardOptions) {
  const { canvasArea, canDrop } = options;
  const mediaUploadRef = useRef<BoardMediaUpload | undefined>(undefined);
  const handleUploadReady = useCallback((upload: BoardMediaUpload | undefined) => {
    mediaUploadRef.current = upload;
  }, []);

  function uploadMedia(files: readonly File[], point?: CanvasPoint) {
    const accepted = files.filter(({ type }) => nativeDropTypes.has(type.split('/')[0] ?? ''));
    if (!canDrop || !mediaUploadRef.current || accepted.length === 0) {
      return false;
    }

    mediaUploadRef.current(accepted, point);
    return true;
  }
  function handleDrop(event: DragEvent<HTMLDivElement>) {
    if (event.defaultPrevented) {
      return;
    }

    const bounds = canvasArea?.getBoundingClientRect();
    const point = bounds && { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    if (uploadMedia(Array.from(event.dataTransfer.files), point)) {
      event.preventDefault();
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    const canReceiveFiles = canDrop && Boolean(mediaUploadRef.current);
    if (!event.defaultPrevented && canReceiveFiles && event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
    }
  }

  const { clipboard, selection, active, canEdit, hasLockedSelection } = options;
  const canCut = canEdit && !hasLockedSelection;
  const [remembered, setRemembered] = useState<string>();
  const [issue, setIssue] = useState<string>();
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  function report(error: unknown) {
    setIssue(error instanceof Error ? error.message : '白板剪贴板操作失败。');
  }

  function content(cut: boolean) {
    const { sourceBoardId, sourceRevision, objects } = options;
    const objectIds = expandCanvasSelection(objects, selection, cut ? 'move' : 'copy');

    return encodeBoardSelection({ sourceBoardId, sourceRevision, objectIds });
  }

  function insertText(text: string) {
    if (!canEdit) {
      return '当前无法粘贴到白板。';
    }
    if (text.length > textLimit) {
      return '文字超过 20,000 字符，未粘贴。请缩短后重试。';
    }

    if (text.trim()) {
      options.onText(text);
    }
    return undefined;
  }

  function paste(text: string, encoded?: string) {
    const source = readBoardClipboard(text, encoded);
    if (source) {
      options.onObjects(source);
    } else if (isSvgSource(text)) {
      options.onSvg(text);
    } else {
      setIssue(insertText(text));
    }
  }

  async function menuAction(kind: 'copy' | 'cut' | 'paste') {
    const request = ++latest.current;
    setIssue(undefined);
    if (kind === 'paste') {
      const text = clipboard ? await clipboard.readText() : '';
      if (latest.current === request) {
        paste(text, text ? undefined : remembered);
      }
      return;
    }

    const cut = kind === 'cut';
    if (cut && !canCut) {
      return;
    }

    const value = content(cut);
    await clipboard?.writeText(boardClipboardText(value));
    if (latest.current === request) {
      setRemembered(value);
      if (cut) {
        options.onSelectionAction({ kind: 'delete' }, selection);
      }
    }
  }

  function onCopy(event: ClipboardEvent<HTMLDivElement>, cut = false) {
    const unrestricted = active && (!cut || canCut);
    if (!unrestricted || selection.length === 0 || !canvasOwnsClipboard(event)) {
      return;
    }

    try {
      const value = content(cut);
      writeClipboardEvent(event, value);
      setIssue(undefined);
      setRemembered(value);
      if (cut) {
        options.onSelectionAction({ kind: 'delete' }, selection);
      }
    } catch (error) {
      report(error);
    }
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    if (!canEdit || !canvasOwnsClipboard(event)) {
      return;
    }

    const files = Array.from(event.clipboardData.files);
    if (files.length > 0 && uploadMedia(files)) {
      event.preventDefault();
      return;
    }

    const { text, encoded } = readClipboardEvent(event);
    if (!text.trim() && !encoded) {
      return;
    }

    event.preventDefault();
    try {
      setIssue(undefined);
      paste(text, encoded);
    } catch (error) {
      report(error);
    }
  }

  function command(kind: 'copy' | 'cut' | 'paste') {
    return () => {
      void menuAction(kind).catch(report);
    };
  }

  return {
    issue,
    dismiss: () => setIssue(undefined),
    handleUploadReady,
    insertText,
    menu: {
      copy: active ? command('copy') : undefined,
      cut: canCut ? command('cut') : undefined,
      paste: canEdit && (clipboard || remembered) ? command('paste') : undefined,
    },
    handlers: {
      onDragOver: handleDragOver,
      onDrop: handleDrop,
      onCopy,
      onCut: (event: ClipboardEvent<HTMLDivElement>) => onCopy(event, true),
      onPaste,
    },
  };
}
