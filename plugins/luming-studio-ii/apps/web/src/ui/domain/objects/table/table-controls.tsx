import type { KeyboardEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';

import { ActionMenu, Button, OperationNotice, Toolbar } from '../../../base/index.js';
import type { ActionMenuItem } from '../../../base/index.js';
import type { CellAddress, TableAxis, TableModel } from './table-model.js';

interface TableControlsProps {
  readonly tableId: string;
  readonly model: TableModel;
  readonly active: CellAddress | null;
  readonly saving: boolean;
  readonly error: string;
  readonly onInsert: (axis: TableAxis, index?: number) => void;
  readonly onRemove: (axis: TableAxis, cell: CellAddress) => void;
  readonly onToggleHead: () => void;
  readonly onRetry: () => void;
  readonly onDiscard: () => void;
}

export interface TableMenu {
  readonly cell: CellAddress;
  readonly anchor: { x: number; y: number };
  readonly host: HTMLElement;
}

interface MenuAction extends ActionMenuItem {
  readonly axis: TableAxis;
  readonly operation: 'insert' | 'remove';
  readonly offset?: number;
}

interface TableMenuProps extends Pick<
  TableControlsProps,
  'tableId' | 'model' | 'saving' | 'onRemove'
> {
  readonly menu: TableMenu;
  readonly onInsert: (axis: TableAxis, index: number) => void;
  readonly onClose: () => void;
  readonly onReturnFocus: () => void;
}

const axes = [
  { axis: 'row', label: '行' },
  { axis: 'column', label: '列' },
] as const;

const menuActions: readonly MenuAction[] = [
  { id: 'above', label: '在上方插入行', axis: 'row', operation: 'insert', offset: 0 },
  { id: 'below', label: '在下方插入行', axis: 'row', operation: 'insert', offset: 1 },
  { id: 'before', label: '在左侧插入列', axis: 'column', operation: 'insert', offset: 0 },
  { id: 'after', label: '在右侧插入列', axis: 'column', operation: 'insert', offset: 1 },
  { id: 'remove-row', label: '删除行', axis: 'row', operation: 'remove' },
  { id: 'remove-column', label: '删除列', axis: 'column', operation: 'remove' },
];

function cannotRemove(axis: TableAxis, model: TableModel) {
  return axis === 'row' ? model.rows.length < 2 : model.columnIds.length < 2;
}

function handleControlsPress(event: PointerEvent<HTMLDivElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function handleControlsKey(event: KeyboardEvent<HTMLDivElement>) {
  event.stopPropagation();
  if (event.key === 'Escape') {
    event.preventDefault();
  }
}

export function TableControls({
  tableId,
  model,
  active,
  saving,
  error,
  onInsert,
  onRemove,
  onToggleHead,
  onRetry,
  onDiscard,
}: TableControlsProps) {
  return (
    <div
      className="studio-object-table-controls"
      data-canvas-controls=""
      onPointerDown={handleControlsPress}
      onKeyDown={handleControlsKey}
    >
      <Toolbar label="表格操作">
        {axes.map(({ axis, label }) => (
          <Button
            key={axis}
            label={'添加表格' + label}
            iconOnly
            icon={'＋' + label}
            disabled={saving}
            onActivate={() => onInsert(axis)}
          />
        ))}
        <button
          type="button"
          aria-label="切换表头"
          aria-pressed={model.head}
          disabled={saving}
          onClick={onToggleHead}
        >
          表头
        </button>
        {active &&
          axes.map(({ axis, label }) => (
            <Button
              key={axis}
              label={'删除当前' + label}
              tone="danger"
              iconOnly
              icon={'删除' + label}
              disabled={saving || cannotRemove(axis, model)}
              onActivate={() => onRemove(axis, active)}
            />
          ))}
      </Toolbar>
      {error && (
        <OperationNotice
          id={tableId + ':save-error'}
          level="error"
          message={error}
          actions={[
            { id: 'retry', label: '重试保存表格', disabled: saving, onActivate: onRetry },
            { id: 'discard', label: '放弃表格草稿', disabled: saving, onActivate: onDiscard },
          ]}
        />
      )}
    </div>
  );
}

export function TableCellMenu({
  tableId,
  menu,
  model,
  saving,
  onInsert,
  onRemove,
  onClose,
  onReturnFocus,
}: TableMenuProps) {
  const items = menuActions.map<ActionMenuItem>((action) => ({
    id: action.id,
    label: action.label,
    tone: action.operation === 'remove' ? 'danger' : undefined,
    disabled: saving || (action.operation === 'remove' && cannotRemove(action.axis, model)),
  }));

  function handleCellAction(id: string) {
    const action = menuActions.find((candidate) => candidate.id === id);
    if (!action || saving) {
      return;
    }

    if (action.operation === 'remove') {
      onRemove(action.axis, menu.cell);
      return;
    }

    const index = menu.cell[action.axis];
    onInsert(action.axis, index + (action.offset ?? 0));
  }

  return createPortal(
    <div data-table-floating-menu={tableId}>
      <ActionMenu
        open
        label="表格单元格操作"
        anchor={menu.anchor}
        items={items}
        returnFocus={onReturnFocus}
        onAction={handleCellAction}
        onRequestClose={onClose}
      />
    </div>,
    menu.host,
  );
}
