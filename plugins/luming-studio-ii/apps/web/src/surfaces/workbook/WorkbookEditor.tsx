import { Workbook, type WorkbookInstance } from '@fortune-sheet/react';
import type { Hooks, Op, Selection, Sheet } from '@fortune-sheet/core';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type Ref,
  type WheelEvent,
} from 'react';
import { JapaneseYen, Plus, SquarePen } from 'lucide-react';
import { readNativeCellValue, renameFormulaSheetReferences } from '../../data/workbooks/editor.js';
import type { WorkbookChart, WorkbookNoteTarget } from '../../data/workbooks/index.js';
import { Button, Dialog, Tabs, TextField } from '../../ui/base/index.js';
import { WorkbookChartLayer, WorkbookChartToolbar } from './WorkbookCharts.js';
import { useWorksheetCharts } from './use-worksheet-viewport.js';
import { worksheetGrid, type WorksheetRowLayout } from './worksheet-geometry.js';
import { buildDecimalEdits, type DecimalShift } from './workbook-decimal.js';
import '@fortune-sheet/react/dist/index.css';

type Charts = Readonly<Record<string, readonly WorkbookChart[]>>;
type Area = WorkbookChart['source'];
type NamedSheet = { readonly type: 'add' | 'rename'; readonly name: string };

export interface WorkbookNoteSelection {
  read(): WorkbookNoteTarget | undefined;
  show(target: WorkbookNoteTarget): boolean;
  focus(): void;
}

interface EditorProps {
  readonly initial: Sheet[];
  readonly initialCharts: Charts;
  readonly disabled: boolean;
  readonly cellDraft: boolean;
  readonly createId: () => string;
  readonly onChange: (sheets: Sheet[], charts: Charts) => void;
  readonly onDraftChange: (dirty: boolean) => void;
  readonly noteSelection?: Ref<WorkbookNoteSelection>;
  readonly noteDestination?: WorkbookNoteTarget | undefined;
  readonly onAddNote?: ((target: WorkbookNoteTarget) => void) | undefined;
}

const toolbarItems = [
  'undo',
  'redo',
  '|',
  'format',
  'studio-renminbi',
  'studio-decimal-decrease',
  'studio-decimal-increase',
  '|',
  'font',
  'font-size',
  'bold',
  'italic',
  'underline',
  '|',
  'font-color',
  'background',
  'border',
  'horizontal-align',
  'vertical-align',
  'text-wrap',
  '|',
  'freeze',
  'filter',
  'dataVerification',
  'search',
];
const cellMenu = [
  'copy',
  'paste',
  '|',
  'clear',
  'set-row-height',
  'set-column-width',
  'filter',
  'cell-format',
];
const headingMenu = ['copy', 'paste', '|', 'clear', 'set-row-height', 'set-column-width'];
const filters = ['filter-by-value', 'filter-by-color'];
const addNoteKey = 'studio-add-note';
const sheetNameLimit = 31;

function columnNumber(letters: string) {
  return (
    Array.from(letters).reduce((column, letter) => column * 26 + letter.charCodeAt(0) - 64, 0) - 1
  );
}

function columnName(column: number): string {
  const ordinal = Math.floor(column / 26) - 1;
  const suffix = String.fromCharCode(65 + (column % 26));
  return ordinal < 0 ? suffix : columnName(ordinal) + suffix;
}

function address(row: number, column: number) {
  return columnName(column) + String(row + 1);
}

function parseCoordinate(coordinate: string) {
  const match = /^\$?([A-Z]+)\$?([1-9]\d*)$/u.exec(coordinate);
  if (match) {
    return { row: Number(match[2]) - 1, column: columnNumber(match[1] ?? '') };
  }
}

function parseSelection(value: string): Area | undefined {
  const [start, end, invalid] = value.trim().toUpperCase().split(':');
  const first = parseCoordinate(start ?? '');
  const last = parseCoordinate(end ?? start ?? '');
  if (!first || !last || invalid !== undefined) {
    return;
  }

  return {
    startRow: Math.min(first.row, last.row),
    endRow: Math.max(first.row, last.row),
    startColumn: Math.min(first.column, last.column),
    endColumn: Math.max(first.column, last.column),
  };
}

function labelForRange(range: Area | undefined) {
  if (!range) {
    return 'A1';
  }

  const first = address(range.startRow, range.startColumn);
  const last = address(range.endRow, range.endColumn);
  return first === last ? first : first + ':' + last;
}

function selectionArea(selection: Selection): Area | undefined {
  const r = selection.row[0];
  const c = selection.column[0];
  if (r === undefined || c === undefined) {
    return;
  }

  return {
    startRow: r,
    endRow: selection.row[1] ?? r,
    startColumn: c,
    endColumn: selection.column[1] ?? c,
  };
}

function noteTarget(
  sheetId: string | undefined,
  selection: readonly Selection[],
): WorkbookNoteTarget | undefined {
  const ranges = selection.map(selectionArea).filter((range) => range !== undefined);
  return sheetId && ranges.length ? { sheetId, ranges } : undefined;
}

function editorInput(target: EventTarget) {
  return (
    target instanceof HTMLElement &&
    target.matches(
      '.fortune-fx-input, .luckysheet-rich-text-editor, .fortune-sheet-overlay [contenteditable="true"]',
    )
  );
}

function handleCellWheel(event: WheelEvent<HTMLDivElement>) {
  if (event.ctrlKey || event.metaKey || !(event.target instanceof Element)) {
    return;
  }

  const input = event.target.closest<HTMLElement>('.luckysheet-cell-input');
  if (input && (input.scrollHeight > input.clientHeight || input.scrollWidth > input.clientWidth)) {
    event.stopPropagation();
  }
}

function resolveCell(sheet: Sheet | undefined, row: number, column: number) {
  return readNativeCellValue(sheet?.data?.[row]?.[column]);
}

function renameSheets(sheets: Sheet[], active: Sheet, name: string) {
  const renamed = new Map([[active.name.toLowerCase(), name]]);
  const editableSheets = structuredClone(sheets);
  return editableSheets.map((sheet) => ({
    ...sheet,
    name: sheet.id === active.id ? name : sheet.name,
    data: sheet.data?.map((row) =>
      row.map((cell) => {
        if (!cell?.f) {
          return cell;
        }

        const formula = renameFormulaSheetReferences(cell.f, renamed);
        return formula === cell.f ? cell : { ...cell, f: formula };
      }),
    ),
  }));
}

export function WorkbookEditor({
  initial,
  initialCharts,
  disabled,
  cellDraft,
  createId,
  onChange,
  onDraftChange,
  noteSelection,
  noteDestination,
  onAddNote,
}: EditorProps) {
  const workbook = useRef<WorkbookInstance>(null);
  const engine = useRef<HTMLDivElement>(null);
  const addressField = useRef<HTMLInputElement>(null);
  const [sheets, setSheets] = useState(initial);
  const [charts, setCharts] = useState(initialCharts);
  const [selectedId, setSelectedId] = useState(
    initial.find((sheet) => sheet.status === 1)?.id ?? initial[0]?.id ?? '',
  );
  const [selection, setSelection] = useState<Area>();
  const [addressDraft, setAddressDraft] = useState<string>();
  const [problem, setProblem] = useState('');
  const [naming, setNaming] = useState<NamedSheet>();
  const [rowLayout, setRowLayout] = useState<WorksheetRowLayout>();
  const nativeMutation = useRef(false);
  const draft = useRef(false);
  const nextSheet = useRef<{ readonly id: string; readonly name: string } | undefined>(undefined);
  const active = sheets.find((sheet) => sheet.id === selectedId);
  const activeCharts = charts[selectedId] ?? [];
  const readChartCell = useCallback(
    (row: number, column: number) => resolveCell(active, row, column),
    [active],
  );
  const { viewport, minimumPosition, getCellPosition, getPositionAt, handleScroll } =
    useWorksheetCharts(engine, selectedId, active, rowLayout);
  const [deferredSheet, setDeferredSheet] = useState<string>();
  const pendingNote = useRef(noteDestination);

  function revealNote(target: WorkbookNoteTarget) {
    const instance = workbook.current;
    const first = target.ranges[0];
    if (!instance || !first || draft.current) {
      return false;
    }
    if (!instance.getAllSheets().some(({ id }) => id === target.sheetId)) {
      return false;
    }

    activate(target.sheetId);
    const selection = target.ranges.map((range) => ({
      row: [range.startRow, range.endRow],
      column: [range.startColumn, range.endColumn],
    }));
    instance.setSelection(selection, { id: target.sheetId });
    requestAnimationFrame(() => {
      workbook.current?.scroll({ targetRow: first.startRow, targetColumn: first.startColumn });
      focusWorksheet();
    });

    return true;
  }

  useImperativeHandle(noteSelection, () => ({
    read() {
      return noteTarget(selectedId, workbook.current?.getSelection() ?? []);
    },
    show: revealNote,
    focus: focusWorksheet,
  }));

  const revealPendingNote = useEffectEvent(() => {
    const target = pendingNote.current;
    if (target && revealNote(target)) {
      pendingNote.current = undefined;
    }
  });

  useEffect(() => {
    if (pendingNote.current) {
      const frame = requestAnimationFrame(() => revealPendingNote());
      return () => cancelAnimationFrame(frame);
    }
  }, [sheets]);

  const setDraft = useCallback(
    (dirty: boolean) => {
      draft.current = dirty;
      onDraftChange(dirty);
    },
    [onDraftChange],
  );

  const handleAddressEdit = (event: ChangeEvent<HTMLInputElement>) => {
    setAddressDraft(event.currentTarget.value);
    setProblem('');
  };

  const handleSelect = useCallback((id: string, native: Selection | undefined) => {
    setSelectedId(id);
    setSelection(native ? selectionArea(native) : undefined);
  }, []);
  const handleRowLayout = useCallback((sheetId: string, zoom: number, edges: readonly number[]) => {
    setRowLayout({ sheetId, zoom, edges });
  }, []);
  const hooks = useMemo<Hooks>(
    () => ({ afterSelectionChange: handleSelect, afterRowLayout: handleRowLayout }),
    [handleSelect, handleRowLayout],
  );

  const handleOperation = useCallback((operations: Op[]) => {
    if (operations.length > 0) {
      nativeMutation.current = true;
    }
  }, []);

  const handleChange = useCallback(
    (updated: Sheet[]) => {
      setSheets(updated);
      const pending = nextSheet.current;
      if (pending && updated.some((sheet) => sheet.id === pending.id)) {
        nextSheet.current = undefined;
        workbook.current?.setSheetName(pending.name, { id: pending.id });
        workbook.current?.activateSheet({ id: pending.id });
        setSelectedId(pending.id);
        nativeMutation.current = true;
        return;
      }
      if (nativeMutation.current) {
        nativeMutation.current = false;
        setDraft(false);
        onChange(updated, charts);
      }
    },
    [charts, onChange, setDraft],
  );

  function handleChartChange(next: readonly WorkbookChart[]) {
    if (disabled) {
      return;
    }

    const changes = { ...charts, [selectedId]: next };
    setCharts(changes);
    onChange(sheets, changes);
  }

  function activate(id: string) {
    workbook.current?.activateSheet({ id });
    setSelectedId(id);
    setSelection(undefined);
    setAddressDraft(undefined);
    setProblem('');
  }

  function handleSelectSheet(id: string) {
    if (draft.current) {
      setDeferredSheet(id);
    } else {
      activate(id);
    }
  }

  function handleDiscardCell() {
    if (deferredSheet) {
      setDraft(false);
      setDeferredSheet(undefined);
      activate(deferredSheet);
    }
  }

  function focusWorksheet() {
    engine.current
      ?.querySelector<HTMLElement>('.fortune-sheet-overlay')
      ?.focus({ preventScroll: true });
  }

  function handleAddressKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
      return;
    }

    event.preventDefault();
    const range = parseSelection(event.currentTarget.value);
    const gridRows = Math.max(active?.row ?? 0, active?.data?.length ?? 0, 40);
    const gridColumns = Math.max(active?.column ?? 0, active?.data?.[0]?.length ?? 0, 20);
    if (!range || range.endRow >= gridRows || range.endColumn >= gridColumns) {
      setProblem('请输入当前工作表内的单元格地址，例如 E8 或 A1:E8。');
      return;
    }

    focusWorksheet();
    workbook.current?.setSelection(
      [
        {
          row: [range.startRow, range.endRow],
          column: [range.startColumn, range.endColumn],
        },
      ],
      { id: selectedId },
    );
    requestAnimationFrame(() => {
      const viewport = engine.current?.querySelector('.fortune-cell-area');
      const marker = viewport?.querySelector('.luckysheet-cell-selected');
      if (viewport && marker) {
        const selectionBounds = marker.getBoundingClientRect();
        const gridBounds = viewport.getBoundingClientRect();
        const verticalOverflow =
          selectionBounds.top < gridBounds.top || selectionBounds.bottom > gridBounds.bottom;
        const horizontalOverflow =
          selectionBounds.left < gridBounds.left || selectionBounds.right > gridBounds.right;

        if (verticalOverflow || horizontalOverflow) {
          workbook.current?.scroll({ targetRow: range.startRow, targetColumn: range.startColumn });
        }
      }

      focusWorksheet();
    });
    setSelection(range);
    setAddressDraft(undefined);
    setProblem('');
  }

  function handleNameSubmit() {
    const name = naming?.name.trim();
    if (!naming || !name) {
      return;
    }

    if (
      name.length > sheetNameLimit ||
      /[:\\/?*[\]]/u.test(name) ||
      sheets.some(
        (sheet) =>
          sheet.name.toLowerCase() === name.toLowerCase() &&
          (naming.type === 'add' || sheet.id !== selectedId),
      )
    ) {
      setProblem('工作表名称限 31 字符，不可重名或包含 : \\ / ? * [ ]。');
      return;
    }
    if (naming.type === 'rename') {
      handleRenameSheet(name);
    } else {
      const id = createId();
      nextSheet.current = { id, name };
      workbook.current?.addSheet(id);
    }
    setProblem('');
    setNaming(undefined);
  }

  function handleRenameSheet(name: string) {
    if (active && name !== active.name) {
      const updates = renameSheets(sheets, active, name);
      workbook.current?.updateSheet(updates);
    }
  }

  function handleNameKey(event: KeyboardEvent<HTMLDivElement>) {
    if (
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing &&
      event.target instanceof HTMLInputElement
    ) {
      event.preventDefault();
      handleNameSubmit();
    }
  }

  function handleCurrencyFormat() {
    if (disabled) {
      return;
    }

    const instance = workbook.current;
    const selected = instance?.getSelection();
    if (!selected?.length) {
      return;
    }

    const ranges = selected.map(({ row, column }) => ({
      row: [row[0] ?? 0, row[1] ?? row[0] ?? 0] as [number, number],
      column: [column[0] ?? 0, column[1] ?? column[0] ?? 0] as [number, number],
    }));
    instance?.batchCallApis([
      {
        name: 'setCellFormatByRange',
        args: ['ct', { fa: '"¥"#,##0.00', t: 'n' }, ranges, { id: selectedId }],
      },
      { name: 'setCellFormatByRange', args: ['ht', 2, ranges, { id: selectedId }] },
    ]);
  }

  function handleDecimalShift(shift: DecimalShift) {
    const instance = workbook.current;
    const selection = instance?.getSelection();
    if (disabled || cellDraft || !selection?.length) {
      return;
    }

    const edits = buildDecimalEdits({
      data: active?.data ?? [],
      ranges: selection,
      shift,
      read: readNativeCellValue,
    });

    if (edits.length) {
      instance?.batchCallApis(
        edits.map(({ row, column, format }) => ({
          name: 'setCellFormat',
          args: [row, column, 'ct', { fa: format, t: 'n' }, { id: selectedId }],
        })),
      );
    }
  }

  function handleFormatKey(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !['Enter', ' '].includes(event.key)) {
      return;
    }

    const command = target.closest<HTMLElement>('[data-tips]')?.dataset.tips;
    const commands = new Map<string, () => void>([
      ['人民币金额', handleCurrencyFormat],
      ['减少小数位数', () => handleDecimalShift(-1)],
      ['增加小数位数', () => handleDecimalShift(1)],
    ]);
    const handler = commands.get(command ?? '');
    if (handler) {
      event.preventDefault();
      event.stopPropagation();
      handler();
    }
  }

  function handleEditorKey(event: KeyboardEvent<HTMLDivElement>) {
    const endingEdit = event.key === 'Escape' && !event.nativeEvent.isComposing;
    if (endingEdit && editorInput(event.target)) {
      setDraft(false);
      if (event.target instanceof HTMLElement && event.target.matches('.luckysheet-cell-input')) {
        requestAnimationFrame(focusWorksheet);
      }
    }

    const target = event.target;
    if (
      event.key === 'F5' &&
      target instanceof HTMLElement &&
      target.closest('.fortune-sheet-overlay')
    ) {
      event.preventDefault();
      event.stopPropagation();
      addressField.current?.focus();
      addressField.current?.select();
      return;
    }
    handleFormatKey(event);
  }

  return (
    <div className="workbook-editor">
      <div
        ref={engine}
        className="workbook-editor__engine"
        aria-label="电子表格编辑器"
        onInputCapture={(event) => {
          if (editorInput(event.target)) {
            setDraft(true);
          }
        }}
        onKeyDownCapture={handleEditorKey}
        onScrollCapture={handleScroll}
        onWheelCapture={handleCellWheel}
      >
        <Workbook
          ref={workbook}
          data={initial}
          lang="zh"
          row={worksheetGrid.rows}
          column={worksheetGrid.columns}
          currency="¥"
          rowHeaderWidth={46}
          columnHeaderHeight={26}
          defaultRowHeight={worksheetGrid.rowHeight}
          defaultColWidth={worksheetGrid.columnWidth}
          defaultFontSize={11}
          allowEdit={!disabled}
          toolbarItems={toolbarItems}
          customToolbarItems={[
            {
              key: 'studio-renminbi',
              tooltip: '人民币金额',
              icon: <JapaneseYen size={15} aria-hidden="true" />,
              children: '人民币',
              onClick: handleCurrencyFormat,
            },
            {
              key: 'studio-decimal-decrease',
              tooltip: '减少小数位数',
              iconName: 'number-decrease',
              children: <span className="sr-only">减少小数位数</span>,
              onClick: () => handleDecimalShift(-1),
            },
            {
              key: 'studio-decimal-increase',
              tooltip: '增加小数位数',
              iconName: 'number-increase',
              children: <span className="sr-only">增加小数位数</span>,
              onClick: () => handleDecimalShift(1),
            },
          ]}
          headerContextMenu={headingMenu}
          cellContextMenu={onAddNote ? [...cellMenu, addNoteKey] : cellMenu}
          customCellContextMenuItems={
            onAddNote
              ? [
                  {
                    key: addNoteKey,
                    label: '添加备注',
                    disabled: cellDraft,
                    onClick: (sheetId, selection) => {
                      const target = noteTarget(sheetId, selection);
                      if (target && !draft.current) {
                        onAddNote(target);
                      }
                    },
                  },
                ]
              : undefined
          }
          filterContextMenu={filters}
          hooks={hooks}
          onChange={handleChange}
          onOp={handleOperation}
        />
        <div className="workbook-editor__address">
          <input
            ref={addressField}
            aria-label="名称框"
            value={addressDraft ?? labelForRange(selection)}
            onChange={handleAddressEdit}
            onKeyDown={handleAddressKey}
            onFocus={(event) => setAddressDraft(event.currentTarget.value)}
            onBlur={() => setAddressDraft(undefined)}
            onPointerDown={(event) => {
              const input = event.currentTarget;
              if (event.button === 0 && input.ownerDocument.activeElement !== input) {
                event.preventDefault();
                input.focus();
                input.select();
              }
            }}
            spellCheck={false}
            inputMode="text"
          />
        </div>
      </div>
      <div className="workbook-editor__chart-toolbar">
        <WorkbookChartToolbar
          selection={selection}
          charts={activeCharts}
          disabled={disabled || cellDraft}
          createId={createId}
          minimumPosition={minimumPosition}
          onChange={handleChartChange}
        />
      </div>
      <WorkbookChartLayer
        charts={activeCharts}
        disabled={disabled}
        viewport={viewport}
        getCellPosition={getCellPosition}
        getPositionAt={getPositionAt}
        onChange={handleChartChange}
        readCell={readChartCell}
      />
      <div className="workbook-editor__tabs">
        <Button
          label="新建工作表"
          variant="ghost"
          icon={<Plus size={17} />}
          iconOnly
          disabled={disabled || cellDraft}
          onActivate={() => setNaming({ type: 'add', name: '' })}
        />
        <Tabs
          label="工作表"
          value={selectedId}
          onValueChange={handleSelectSheet}
          items={sheets.flatMap((sheet) =>
            sheet.id
              ? [
                  {
                    id: sheet.id,
                    label: sheet.name,
                    panel: null,
                  },
                ]
              : [],
          )}
        />
        <Button
          label="重命名工作表"
          variant="ghost"
          icon={<SquarePen size={15} />}
          iconOnly
          disabled={disabled || cellDraft || !active}
          onActivate={() => {
            if (active) {
              setNaming({ type: 'rename', name: active.name });
            }
          }}
        />
      </div>
      {problem && !naming && (
        <p className="workbook-editor__problem" role="alert">
          {problem}
        </p>
      )}
      <Dialog
        open={Boolean(naming)}
        title={naming?.type === 'rename' ? '重命名工作表' : '新建工作表'}
        closeLabel="关闭"
        onRequestClose={() => {
          setNaming(undefined);
          setProblem('');
        }}
      >
        {naming && (
          <div className="workbook-surface__name" onKeyDown={handleNameKey}>
            <TextField
              label="工作表名称"
              value={naming.name}
              required
              onValueChange={(name) => setNaming({ type: naming.type, name })}
            />
            {problem && <p role="alert">{problem}</p>}
            <Button
              label="保存"
              variant="primary"
              disabled={!naming.name.trim()}
              onActivate={handleNameSubmit}
            />
          </div>
        )}
      </Dialog>
      <Dialog
        open={Boolean(deferredSheet)}
        title="放弃未提交的单元格？"
        closeLabel="继续编辑"
        onRequestClose={() => setDeferredSheet(undefined)}
      >
        <Button label="放弃并切换" tone="danger" onActivate={handleDiscardCell} />
      </Dialog>
    </div>
  );
}
