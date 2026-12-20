import { Ellipsis, Layers, Lock, LockOpen, MessageSquare } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { ActionMenu } from '../../ui/base/index.js';
import type {
  WhiteboardArrangePreset,
  WhiteboardLayerDirection,
} from '../../data/whiteboard/index.js';
import type { GeometrySelectionAction } from './geometry-commands.js';
import {
  geometryLayerRows,
  layerDirection,
  type GeometryActionContext,
} from './GeometryBoardMenu.js';
import type { SelectionLocks } from './organization-selection.js';
import type { CanvasViewport, CanvasViewportSize } from '../../ui/domain/canvas/index.js';
import './geometry-controls.css';

interface SelectionActionsProps extends Pick<
  GeometryActionContext,
  'selection' | 'locks' | 'canEdit' | 'onAction' | 'onRenameSection'
> {
  readonly onOpenMore: (trigger: HTMLButtonElement) => void;
  readonly onSelectAll: () => void;
  readonly onAnnotate?: () => void;
  readonly moreOpen: boolean;
  readonly viewport: () => CanvasViewport;
  readonly viewportSize?: CanvasViewportSize;
  readonly onHiddenDelete: () => void;
}

const alignmentKeys = new Map<string, WhiteboardArrangePreset>([
  ['a', 'left'],
  ['h', 'hcenter'],
  ['d', 'right'],
  ['w', 'top'],
  ['v', 'vcenter'],
  ['s', 'bottom'],
]);

function reorderDirection(event: KeyboardEvent): WhiteboardLayerDirection | undefined {
  const left = event.code === 'BracketLeft' || event.key === '[' || event.key === '{';
  const right = event.code === 'BracketRight' || event.key === ']' || event.key === '}';
  if (left) {
    return event.shiftKey ? 'back' : 'backward';
  }
  if (right) {
    return event.shiftKey ? 'front' : 'forward';
  }
}

function modifiedSelectionAction(
  event: KeyboardEvent,
  locks: SelectionLocks,
): GeometrySelectionAction | undefined {
  const key = event.key.toLowerCase();
  if (event.shiftKey && key === 'l') {
    return locks.change && { kind: 'changeLock', locked: locks.change.locked };
  }
  if (!event.shiftKey && key === 'd') {
    return { kind: 'duplicate' };
  }
  if (locks.ids.size > 0) {
    return undefined;
  }

  const direction = reorderDirection(event);
  if (direction) {
    return { kind: 'reorder', direction };
  }
  if (key === 'g') {
    return { kind: event.shiftKey ? 'ungroup' : 'group' };
  }
}

function keyboardAction(
  event: KeyboardEvent,
  canEdit: boolean,
  locks: SelectionLocks,
): GeometrySelectionAction | undefined {
  if (!canEdit) {
    return undefined;
  }

  const command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey) {
    return modifiedSelectionAction(event, locks);
  }
  if (command || locks.ids.size > 0) {
    return undefined;
  }

  if (event.altKey && !event.shiftKey) {
    const preset = alignmentKeys.get(event.key.toLowerCase());

    return preset && { kind: 'arrange', preset };
  }

  const deletion = event.key === 'Delete' || event.key === 'Backspace';
  return deletion && !event.altKey ? { kind: 'delete' } : undefined;
}

function lockControl(locks: SelectionLocks) {
  if (!locks.change) {
    return { label: '由分区锁定', title: '请先解锁上级分区' };
  }

  return locks.change.locked
    ? { label: '锁定元素', title: '锁定位置与尺寸（仍可编辑内容）' }
    : { label: '解锁元素', title: '解锁位置与尺寸' };
}

function acceptsSelectionShortcut(event: KeyboardEvent) {
  const consumed = event.defaultPrevented || event.repeat;
  if (consumed || event.isComposing) {
    return false;
  }

  const { target } = event;
  return (
    target instanceof Element &&
    !target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="dialog"]',
    )
  );
}

function selectionIsOffscreen(
  selection: SelectionActionsProps['selection'],
  viewport: CanvasViewport,
  size: CanvasViewportSize,
) {
  return selection.every(({ geometry }) => {
    const angle = (geometry.rotation * Math.PI) / 180;
    const cosine = Math.abs(Math.cos(angle));
    const sine = Math.abs(Math.sin(angle));
    const halfWidth = ((geometry.width * cosine + geometry.height * sine) * viewport.zoom) / 2;
    const halfHeight = ((geometry.height * cosine + geometry.width * sine) * viewport.zoom) / 2;
    const centerX = (geometry.x + geometry.width / 2) * viewport.zoom + viewport.x;
    const centerY = (geometry.y + geometry.height / 2) * viewport.zoom + viewport.y;
    return (
      centerX + halfWidth <= 0 ||
      centerX - halfWidth >= size.width ||
      centerY + halfHeight <= 0 ||
      centerY - halfHeight >= size.height
    );
  });
}

function isHiddenDelete(
  action: GeometrySelectionAction,
  selection: SelectionActionsProps['selection'],
  viewport: SelectionActionsProps['viewport'],
  size: SelectionActionsProps['viewportSize'],
) {
  if (action.kind !== 'delete' || !size) {
    return false;
  }

  return selectionIsOffscreen(selection, viewport(), size);
}

export function GeometrySelectionActions({
  selection,
  locks,
  canEdit,
  onAction,
  onSelectAll,
  onRenameSection,
  onOpenMore,
  onAnnotate,
  moreOpen,
  viewport,
  viewportSize,
  onHiddenDelete,
}: SelectionActionsProps) {
  const [layerAnchor, setLayerAnchor] = useState<HTMLButtonElement>();
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  if (moreOpen && layerAnchor) {
    setLayerAnchor(undefined);
  }

  const ids = selection.map(({ id }) => id);
  const allLocked = locks.ids.size === ids.length;
  const canChangeLayer = canEdit && locks.ids.size === 0;
  const lock = lockControl(locks);
  const LockIcon = locks.change?.locked === false ? LockOpen : Lock;

  const selectionShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (ids.length === 0 || !acceptsSelectionShortcut(event)) {
      return;
    }

    const command = event.ctrlKey || event.metaKey;
    const selectAll = command && !event.altKey && event.key.toLowerCase() === 'a';
    if (selectAll) {
      event.preventDefault();
      onSelectAll();
      return;
    }

    const action = keyboardAction(event, canEdit, locks);
    const needsMultiple = action?.kind === 'group' || action?.kind === 'arrange';
    if (action && (!needsMultiple || ids.length > 1)) {
      event.preventDefault();
      if (isHiddenDelete(action, selection, viewport, viewportSize)) {
        onHiddenDelete();
        return;
      }
      const targets = action.kind === 'changeLock' ? (locks.change?.ids ?? []) : ids;
      onAction(action, targets);
    } else if (event.key === 'F2' && canEdit && onRenameSection) {
      event.preventDefault();
      onRenameSection();
    }
  });
  useEffect(() => {
    const canvas = controls?.closest('[data-canvas-root]');
    if (!canvas) {
      return;
    }

    function handleShortcut(event: Event) {
      if (event instanceof KeyboardEvent) {
        selectionShortcut(event);
      }
    }

    function closeSelectionMenu() {
      setLayerAnchor(undefined);
    }

    canvas.addEventListener('keydown', handleShortcut);
    canvas.addEventListener('contextmenu', closeSelectionMenu);
    return () => {
      canvas.removeEventListener('keydown', handleShortcut);
      canvas.removeEventListener('contextmenu', closeSelectionMenu);
    };
  }, [controls]);

  function handleMoreMenu(anchor: HTMLButtonElement) {
    setLayerAnchor(undefined);
    onOpenMore(anchor);
  }

  function handleLayerAction(id: string) {
    setLayerAnchor(undefined);
    const direction = layerDirection(id);
    if (direction) {
      onAction({ kind: 'reorder', direction }, ids);
    }
  }

  if (selection.length === 0) {
    return null;
  }

  return (
    <div className="whiteboard-editor__geometry-actions" ref={setControls}>
      <span className="whiteboard-editor__tool-divider" aria-hidden="true" />
      {onAnnotate && (
        <button
          type="button"
          className="whiteboard-editor__selection-icon"
          aria-label="备注所选元素"
          title="备注"
          onClick={onAnnotate}
        >
          <MessageSquare size={18} />
        </button>
      )}
      <button
        type="button"
        className="whiteboard-editor__selection-icon whiteboard-editor__lock"
        aria-label={lock.label}
        title={lock.title}
        aria-pressed={allLocked}
        disabled={!canEdit || !locks.change}
        onClick={() =>
          locks.change &&
          onAction({ kind: 'changeLock', locked: locks.change.locked }, locks.change.ids)
        }
      >
        <LockIcon size={18} />
      </button>
      <button
        type="button"
        className="whiteboard-editor__selection-icon"
        aria-label="图层顺序"
        title="图层顺序"
        aria-haspopup="menu"
        aria-expanded={canChangeLayer && Boolean(layerAnchor)}
        disabled={!canChangeLayer}
        onClick={(event) => setLayerAnchor(layerAnchor ? undefined : event.currentTarget)}
      >
        <Layers size={18} />
      </button>
      <button
        type="button"
        className="whiteboard-editor__selection-icon"
        aria-label="更多操作"
        data-canvas-toolbar-primary-action=""
        title="更多操作"
        aria-haspopup="menu"
        aria-expanded={moreOpen}
        onClick={(event) => handleMoreMenu(event.currentTarget)}
      >
        <Ellipsis size={19} />
      </button>
      {layerAnchor && (
        <ActionMenu
          open={canChangeLayer && !moreOpen}
          anchor={layerAnchor}
          label="图层顺序"
          items={geometryLayerRows}
          onRequestClose={() => setLayerAnchor(undefined)}
          onAction={handleLayerAction}
        />
      )}
    </div>
  );
}
