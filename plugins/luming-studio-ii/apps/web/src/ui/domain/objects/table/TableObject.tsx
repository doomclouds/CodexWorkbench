import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from 'react';

import { AnchoredPopover, type AnchoredPopoverCloseReason } from '../../../base/index.js';
import {
  InlineTextEditor,
  InlineTextLinkEditor,
  RichText,
  richTextFirstLine,
} from '../text/index.js';
import type { InlineTextEditorHandle, InlineTextFormat } from '../text/index.js';
import type { TableObjectProps } from './contracts.js';
import { TableCellMenu, TableControls } from './table-controls.js';
import type { TableMenu } from './table-controls.js';
import { changeCell, clampCell, insertAxis, removeAxis, tabCell } from './table-model.js';
import type { CellAddress, TableAxis } from './table-model.js';
import { useTableColumnResize } from './useTableColumnResize.js';
import { useTableSession } from './useTableSession.js';
import './TableObject.css';

interface CellLinkDraft {
  readonly cell: CellAddress;
  readonly anchor: HTMLTableCellElement;
  readonly url: string;
}

const handleWidth = 8;
const defaultFontSize = 17;
const readableFontSize = 8;
const primaryButton = 0;
const outlineBorder = 0.75;
const controlsGap = 5;

function sameCell(left: CellAddress | null, right: CellAddress) {
  return left?.row === right.row && left.column === right.column;
}

function tableControls({ canEdit, selected, locked = false, zoom = 1 }: TableObjectProps) {
  const controls = canEdit && selected;
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return { controls, canResize: controls && !locked, locked, scale };
}

function TableObjectSession(props: TableObjectProps) {
  const {
    value,
    canEdit,
    detail = 'full',
    frameHeight,
    fontSize = defaultFontSize,
    ref,
    formatRequest,
    onRequestLink,
    onFormatStateChange,
  } = props;
  const root = useRef<HTMLDivElement>(null);
  const editor = useRef<InlineTextEditorHandle>(null);
  const linkOpen = useRef(false);
  const seenFormat = useRef<number>(undefined);
  const openingFormat = useRef<number>(undefined);
  const [linkDraft, setLinkDraft] = useState<CellLinkDraft>();
  const [menu, setMenu] = useState<TableMenu | null>(null);
  const { controls, canResize, locked, scale } = tableControls(props);
  const columns = useTableColumnResize(canResize, scale, value.version);
  const { resizing } = columns;
  const session = useTableSession(props, resizing);
  const model = columns.preview ?? session.model;
  const active = canEdit ? session.active : null;
  const hasIssuePublisher = Boolean(props.onSaveIssue);
  const publishSaveIssue = useEffectEvent(() =>
    props.onSaveIssue?.({
      message: session.error,
      retry: canEdit ? () => session.commit(null, undefined, true) : undefined,
      discard: session.discard,
    }),
  );
  useLayoutEffect(() => {
    if (session.error && hasIssuePublisher) {
      return publishSaveIssue();
    }
  }, [session.error, canEdit, hasIssuePublisher]);
  const visibleMenu = canEdit ? menu : null;
  const fullDetail = session.editing || visibleMenu || session.error;
  const view = fullDetail ? 'full' : detail;
  const activeRow = active?.row;
  const activeColumn = active?.column;
  const link = controls && linkDraft && sameCell(active, linkDraft.cell) ? linkDraft : undefined;

  const focusSelectedCell = useEffectEvent(() => {
    if (!visibleMenu && !linkOpen.current) {
      editor.current?.focus();
    }
  });
  useEffect(() => {
    if (activeRow !== undefined && activeColumn !== undefined) {
      focusSelectedCell();
    }
  }, [activeRow, activeColumn]);

  const dismissUnavailableControls = useEffectEvent(() => {
    if (!canEdit) {
      setMenu(null);
      clearLink();
    } else if (linkDraft && !link) {
      clearLink();
    }
  });
  useLayoutEffect(() => {
    dismissUnavailableControls();
  }, [canEdit, activeRow, activeColumn, controls]);

  function format(format: InlineTextFormat, url?: string) {
    const applied = editor.current?.format(format, url) ?? false;
    if (applied && format === 'link' && url !== undefined) {
      clearLink();
    }

    return applied;
  }

  function focus() {
    editor.current?.focus();
  }

  useImperativeHandle(ref, () => ({ format, focus }));

  const applyFormatRequest = useEffectEvent(() => {
    if (!controls || !formatRequest || seenFormat.current === formatRequest.sequence) {
      return;
    }

    if (!active) {
      if (!session.saving) {
        openingFormat.current = formatRequest.sequence;
        session.select({ row: 0, column: 0 });
      }

      return;
    }

    const current = editor.current;
    if (!current) {
      return;
    }

    seenFormat.current = formatRequest.sequence;
    if (openingFormat.current === formatRequest.sequence) {
      current.focus(true);
    }

    format(formatRequest.format);
  });

  useLayoutEffect(() => {
    applyFormatRequest();
  }, [formatRequest, activeRow, activeColumn, controls, session.saving]);

  function clearLink() {
    linkOpen.current = false;
    setLinkDraft(undefined);
  }

  function handleDismissLink(reason: AnchoredPopoverCloseReason = 'escape') {
    clearLink();
    if (reason === 'escape') {
      focus();
    }
  }

  function handleStartColumn(event: PointerEvent<HTMLDivElement>, column: number) {
    if (session.saving) {
      return;
    }

    columns.start(
      event,
      column,
      session.source().model,
      root.current?.getBoundingClientRect().width ?? 0,
    );
  }

  function handleFinishColumn(event: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const next = columns.end(event, cancelled);
    if (next) {
      session.commit(active, next);
    }
  }

  function handleInsert(axis: TableAxis, index?: number) {
    const source = session.source().model;
    const end = axis === 'row' ? source.rows.length : source.columnIds.length;
    const position = index ?? end;
    const target =
      axis === 'row'
        ? { row: position, column: active?.column ?? 0 }
        : { row: active?.row ?? 0, column: position };
    setMenu(null);
    session.commit(target, insertAxis(source, axis, position, locked));
  }

  function handleRemove(axis: TableAxis, cell: CellAddress) {
    const source = session.source().model;
    const length = axis === 'row' ? source.rows.length : source.columnIds.length;
    if (length < 2) {
      return;
    }

    const next = removeAxis(source, axis, cell[axis], locked);
    setMenu(null);
    session.commit(clampCell(cell, next), next);
  }

  function handleToggleHead() {
    const source = session.source().model;
    session.commit(active, { ...source, head: !source.head });
  }

  function handleCellPress(event: PointerEvent<HTMLTableCellElement>, cell: CellAddress) {
    const canNavigate = active && !session.saving;
    if (event.button !== primaryButton || !canNavigate || sameCell(active, cell)) {
      return;
    }

    event.stopPropagation();
    event.preventDefault();
    if (linkDraft) {
      clearLink();
    }
    session.commit(cell);
  }

  function handleCellOpen(event: MouseEvent<HTMLTableCellElement>, cell: CellAddress) {
    if (event.button !== primaryButton || !canEdit) {
      return;
    }

    event.stopPropagation();
    session.select(cell);
  }

  function handleMenuOpen(event: MouseEvent<HTMLTableCellElement>, cell: CellAddress) {
    if (!canEdit) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (!sameCell(active, cell)) {
      session.select(cell);
    }

    setMenu({
      cell,
      anchor: { x: event.clientX, y: event.clientY },
      host: event.currentTarget.ownerDocument.body,
    });
  }

  function handleEditorBlur(event: FocusEvent<HTMLDivElement>) {
    const target = event.relatedTarget;
    const inTable = root.current?.contains(target);
    const inMenu =
      target?.closest('[data-table-floating-menu]')?.getAttribute('data-table-floating-menu') ===
      value.id;

    const toolbar = target?.closest('[data-canvas-selection-actions]');
    const canvas = root.current?.closest('[data-canvas-root]');
    const inToolbar = toolbar && canvas?.contains(toolbar);
    const staysInEditor = [inTable, inMenu, inToolbar, linkOpen.current].some(Boolean);
    if (session.saving || staysInEditor) {
      event.preventDefault();
    }
  }

  function handleLinkRequest(url: string) {
    if (!active) {
      return;
    }

    if (onRequestLink) {
      linkOpen.current = true;
      onRequestLink(url);
      return;
    }

    const coordinate = active.row + ':' + active.column;
    const anchor = root.current?.querySelector<HTMLTableCellElement>(
      '[data-cell="' + coordinate + '"]',
    );

    if (anchor) {
      linkOpen.current = true;
      setLinkDraft({ cell: active, anchor, url });
    }
  }

  function navigateTab(event: KeyboardEvent<HTMLDivElement>, cell: CellAddress) {
    event.preventDefault();
    const source = session.source().model;
    const target = tabCell(source, cell, event.shiftKey);
    if (!target) {
      return;
    }

    const next =
      target.row >= source.rows.length
        ? insertAxis(source, 'row', source.rows.length, locked)
        : undefined;
    session.commit(target, next);
  }

  function editorKeys(event: KeyboardEvent<HTMLDivElement>, cell: CellAddress) {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) {
      return;
    }

    const movesCell = event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey);
    if (movesCell && session.saving) {
      event.preventDefault();
      return;
    }

    if (event.key === 'Escape' && visibleMenu) {
      event.preventDefault();
      setMenu(null);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const nextRow = cell.row + 1;
      const finish = event.ctrlKey || event.metaKey || nextRow >= model.rows.length;
      session.commit(finish ? null : { row: nextRow, column: cell.column });
    }
    if (event.key === 'Tab') {
      navigateTab(event, cell);
    }
  }

  function renderEditor(cell: CellAddress, text: string) {
    return (
      <InlineTextEditor
        ref={editor}
        className="studio-object-table-editor"
        ariaLabel={'表格第' + (cell.row + 1) + '行第' + (cell.column + 1) + '列'}
        value={text}
        disabled={!canEdit}
        onChange={(value) => session.patch(changeCell(session.source().model, cell, value))}
        onCommit={() => session.commit(null)}
        onBlur={handleEditorBlur}
        onKeyDown={(event) => editorKeys(event, cell)}
        onRequestLink={handleLinkRequest}
        onFormatStateChange={onFormatStateChange}
      />
    );
  }

  function handleOverviewOpen(event: MouseEvent<HTMLDivElement>) {
    if (view === 'full' || event.button !== primaryButton) {
      return;
    }

    event.stopPropagation();
    session.select({ row: 0, column: 0 });
  }

  function renderGrid() {
    const { bodyPaint, headerPaint } = props;
    const previewRowHeight =
      frameHeight === undefined ? undefined : frameHeight / model.rows.length;

    if (view === 'outline') {
      const height =
        frameHeight === undefined
          ? undefined
          : Math.min(frameHeight, Math.max(frameHeight / model.rows.length, 2 / scale));

      return model.head ? (
        <div
          className="studio-object-table-outline-header"
          aria-hidden="true"
          style={{ ...headerPaint, height }}
        />
      ) : null;
    }

    const preview = view === 'preview';
    const visibleRows = preview ? model.rows.slice(0, model.head ? 3 : 2) : model.rows;

    function cellContent(text: string, cell: CellAddress) {
      if (sameCell(active, cell)) {
        return renderEditor(cell, text);
      }

      if (preview) {
        if (fontSize * scale >= readableFontSize) {
          return (
            <span className="studio-object-table-preview-text">{richTextFirstLine(text)}</span>
          );
        }

        return text.trim() ? (
          <span className="studio-object-table-preview-bar" aria-hidden="true" />
        ) : null;
      }

      return <RichText text={text} />;
    }

    function renderRow(row: readonly string[], rowIndex: number) {
      const header = model.head && rowIndex === 0;
      const Cell = header ? 'th' : 'td';

      return (
        <tr key={model.rowIds[rowIndex]} style={preview ? { height: previewRowHeight } : undefined}>
          {row.map((text, column) => {
            const cell = { row: rowIndex, column };

            return (
              <Cell
                key={model.columnIds[column]}
                data-cell={rowIndex + ':' + column}
                scope={header ? 'col' : undefined}
                style={header ? headerPaint : undefined}
                onPointerDown={(event) => handleCellPress(event, cell)}
                onDoubleClick={(event) => handleCellOpen(event, cell)}
                onContextMenu={(event) => handleMenuOpen(event, cell)}
              >
                {cellContent(text, cell)}
              </Cell>
            );
          })}
        </tr>
      );
    }

    return (
      <table className="studio-object-table-grid" style={bodyPaint}>
        <colgroup>
          {model.widths.map((width, index) => (
            <col key={model.columnIds[index]} style={{ width }} />
          ))}
        </colgroup>
        <tbody>{visibleRows.map(renderRow)}</tbody>
      </table>
    );
  }

  const actions = {
    tableId: value.id,
    model,
    saving: session.saving,
    onInsert: handleInsert,
    onRemove: handleRemove,
  };
  const frameStyle = {
    width: frameHeight === undefined || resizing ? model.width : value.width,
    height: frameHeight,
    fontSize,
    '--studio-object-table-outline-stroke': outlineBorder / scale + 'px',
    '--studio-object-table-control-scale': 1 / scale,
    '--studio-object-table-control-gap': controlsGap / scale + 'px',
  };
  function renderColumns() {
    if (!canResize || (detail !== 'full' && !resizing)) {
      return null;
    }

    let edge = 0;
    return model.widths.map((width, column) => {
      edge += width;
      return (
        <div
          key={model.columnIds[column]}
          role="separator"
          aria-label={'调整第' + (column + 1) + '列宽度'}
          aria-orientation="vertical"
          className="studio-object-table-column-handle"
          style={{ left: edge, width: handleWidth / scale }}
          onPointerDown={(event) => handleStartColumn(event, column)}
          onPointerMove={columns.handleMove}
          onPointerUp={(event) => handleFinishColumn(event, false)}
          onPointerCancel={(event) => handleFinishColumn(event, true)}
          onLostPointerCapture={(event) => handleFinishColumn(event, true)}
        />
      );
    });
  }

  function renderLink() {
    return (
      link && (
        <AnchoredPopover
          open
          anchor={link.anchor}
          portalRoot={link.anchor.closest<HTMLElement>('.whiteboard-editor')}
          label="文字链接"
          onRequestClose={handleDismissLink}
        >
          <div className="studio-object-table-link" data-canvas-native="" data-canvas-controls="">
            <InlineTextLinkEditor
              initialUrl={link.url}
              label="文字链接地址"
              applyLabel="应用"
              onApply={(url) => format('link', url)}
              onClose={() => handleDismissLink()}
            />
          </div>
        </AnchoredPopover>
      )
    );
  }

  return (
    <div
      ref={root}
      className="studio-object-table"
      data-table-detail={view}
      data-table-static={!controls}
      data-table-canvas-frame={frameHeight}
      style={frameStyle}
      onDoubleClick={handleOverviewOpen}
    >
      <div className="studio-object-table-content">
        <div className="studio-object-table-frame" style={props.bodyPaint}>
          {renderGrid()}
        </div>
        {renderColumns()}
      </div>
      {controls && (
        <TableControls
          {...actions}
          active={active}
          error={props.onSaveIssue ? '' : session.error}
          onToggleHead={handleToggleHead}
          onRetry={() => session.commit(null, undefined, true)}
          onDiscard={session.discard}
        />
      )}
      {renderLink()}
      {visibleMenu && (
        <TableCellMenu
          {...actions}
          menu={visibleMenu}
          onClose={() => setMenu(null)}
          onReturnFocus={focus}
        />
      )}
    </div>
  );
}

export function TableObject(props: TableObjectProps) {
  return <TableObjectSession key={props.value.id} {...props} />;
}
