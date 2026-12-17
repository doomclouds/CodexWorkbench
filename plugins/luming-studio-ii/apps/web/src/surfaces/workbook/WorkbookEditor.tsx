import { Workbook, type WorkbookInstance } from '@fortune-sheet/react';
import type { Hooks, Op, Selection, Sheet } from '@fortune-sheet/core';
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  type RefObject,
  type WheelEvent,
} from 'react';
import { Ellipsis, JapaneseYen, Plus, SquarePen } from 'lucide-react';
import { readNativeCellValue, renameFormulaSheetReferences } from '../../data/workbooks/editor.js';
import type { WorkbookChart, WorkbookSelectionTarget } from '../../data/workbooks/index.js';
import { Button, Dialog, Tabs, TextField } from '../../ui/base/index.js';
import { WorkbookChartLayer, WorkbookChartToolbar } from './WorkbookCharts.js';
import { useWorksheetViewport } from './use-worksheet-viewport.js';
import {
  measureAxis,
  worksheetGrid,
  type WorksheetAxes,
  type WorksheetGeometry,
  type WorksheetPoint,
  type WorksheetRowLayout,
} from './worksheet-geometry.js';
import { parseSelection, selectionAddress } from './chart-range.js';
import { shiftDecimalMask, type DecimalShift } from './workbook-decimal.js';
import '@fortune-sheet/react/dist/index.css';

const WorkbookGrid = memo(Workbook);

type Charts = Readonly<Record<string, readonly WorkbookChart[]>>;
type Area = WorkbookChart['source'];
type NamedSheet = { readonly type: 'add' | 'rename'; readonly name: string };

export interface WorkbookContextHandle {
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
  readonly contextSelection?: Ref<WorkbookContextHandle>;
  readonly contextTarget?: WorkbookSelectionTarget | undefined;
  readonly contextAnchor?: Ref<HTMLSpanElement>;
  readonly selectingContext: boolean;
  readonly onContextSelected?: ((target: WorkbookSelectionTarget) => void) | undefined;
  readonly onDismissContext: () => void;
}

const compactToolbarItems = [
  'undo',
  'redo',
  'filter',
  'text-wrap',
  'dataVerification',
  'search',
  'studio-more',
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
  '|',
  'horizontal-align',
  'vertical-align',
  'freeze',
];
const frequentFormats = ['bold', 'background', 'horizontal-align'];
const wideToolbarItems = [
  'undo',
  'redo',
  ...frequentFormats,
  ...compactToolbarItems.slice(2).filter((name) => !frequentFormats.includes(name)),
];
const wideToolbarWidth = 960;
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
const contextMenuKey = 'studio-attach-context';
const sheetNameLimit = 31;

function FormattingIcon({ expanded }: { readonly expanded: boolean }) {
  const attach = useCallback(
    (icon: SVGSVGElement | null) => {
      const button = icon?.closest<HTMLElement>('[role="button"]');
      button?.setAttribute('aria-label', '更多');
      button?.setAttribute('aria-expanded', String(expanded));
      const search = button?.previousElementSibling;
      if (search?.matches('[role="button"]:not([aria-label])')) {
        search.setAttribute('aria-label', '查找和替换');
        search.setAttribute('title', '查找和替换');
      }
    },
    [expanded],
  );

  return <Ellipsis ref={attach} size={18} aria-hidden="true" />;
}

function useFormattingTools(engine: RefObject<HTMLDivElement | null>) {
  const [expanded, setExpanded] = useState(false);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const container = engine.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      return;
    }

    const reader = new ResizeObserver(() => setWide(container.clientWidth >= wideToolbarWidth));
    reader.observe(container);
    return () => reader.disconnect();
  }, [engine]);

  useEffect(() => {
    const button = engine.current?.querySelector<HTMLElement>('[data-tips="更多"]');
    const toolbar = button?.closest('.fortune-toolbar');
    if (!expanded || !button || !toolbar) {
      return;
    }

    const root = button.ownerDocument;
    function outside(event: Event) {
      if (event.target instanceof Node && !toolbar?.contains(event.target)) {
        setExpanded(false);
      }
    }

    function escape(event: globalThis.KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !event.isComposing &&
        !root.querySelector('.fortune-modal-container')
      ) {
        event.preventDefault();
        event.stopPropagation();
        toolbar
          ?.querySelector<HTMLElement>('.fortune-toolbar-combo-arrow[aria-expanded="true"]')
          ?.click();
        setExpanded(false);
        button?.focus({ preventScroll: true });
      }
    }

    root.addEventListener('pointerdown', outside, true);
    root.addEventListener('focusin', outside, true);
    root.addEventListener('keydown', escape, true);
    return () => {
      root.removeEventListener('pointerdown', outside, true);
      root.removeEventListener('focusin', outside, true);
      root.removeEventListener('keydown', escape, true);
    };
  }, [engine, expanded]);

  return {
    expanded,
    wide,
    items: wide ? wideToolbarItems : compactToolbarItems,
    toggle: useCallback(() => setExpanded((open) => !open), []),
  };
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

function contextTargetFromSelection(
  sheetId: string | undefined,
  selection: readonly Selection[],
): WorkbookSelectionTarget | undefined {
  const ranges = selection.map(selectionArea).filter((range) => range !== undefined);
  return sheetId && ranges.length ? { sheetId, ranges } : undefined;
}

function contextMenu(select: EditorProps['onContextSelected'], disabled: boolean) {
  if (!select) {
    return { cellContextMenu: cellMenu, customCellContextMenuItems: [] };
  }

  return {
    cellContextMenu: [...cellMenu, contextMenuKey],
    customCellContextMenuItems: [
      {
        key: contextMenuKey,
        label: '附加选区到 Codex',
        disabled,
        onClick(sheetId: string, selection: readonly Selection[]) {
          const target = contextTargetFromSelection(sheetId, selection);
          if (target && !disabled) {
            select(target);
          }
        },
      },
    ],
  };
}

type WorksheetCell = { readonly row: number; readonly column: number };

function contextRangeForCell(sheet: Sheet | undefined, { row, column }: WorksheetCell): Area {
  const merge = sheet?.data?.[row]?.[column]?.mc;
  const startRow = merge?.r ?? row;
  const startColumn = merge?.c ?? column;
  const origin = sheet?.data?.[startRow]?.[startColumn]?.mc;
  return {
    startRow,
    endRow: startRow + (origin?.rs ?? 1) - 1,
    startColumn,
    endColumn: startColumn + (origin?.cs ?? 1) - 1,
  };
}

type ContextRelease = WorksheetPoint & { readonly range: Area };

function ContextTargets({
  ranges,
  geometry,
  locked,
  anchor,
  release,
}: {
  readonly ranges: readonly Area[];
  readonly geometry: WorksheetGeometry | undefined;
  readonly locked: boolean;
  readonly anchor?: Ref<HTMLSpanElement> | undefined;
  readonly release: ContextRelease | undefined;
}) {
  const locations = ranges.flatMap((range) => {
    const bounds = geometry?.getContextBounds(range);
    return bounds ? [{ address: selectionAddress(range), bounds, range }] : [];
  });
  const reference = locations.at(-1);
  const point = reference?.bounds;
  const origin = release && reference?.range === release.range ? release : undefined;
  const x = point && point.left + point.width * (origin?.x ?? 0.5);
  const y = point && point.height * (origin?.y ?? 1);
  return (
    <>
      {locations.map(({ address, bounds }) => (
        <div
          key={address}
          className="workbook-context-target"
          data-locked={locked}
          aria-hidden="true"
          style={bounds}
        >
          {address === reference?.address && (
            <span className="workbook-context-target__label">{address}</span>
          )}
        </div>
      ))}
      {locked && point && x !== undefined && y !== undefined && (
        <span
          key={x + ':' + point.top}
          ref={anchor}
          className="workbook-context-anchor"
          style={{
            left: x,
            top: point.top + Math.max(0, y - 48),
            height: Math.min(48, y) + Math.min(48, point.height - y),
          }}
          aria-hidden="true"
        />
      )}
    </>
  );
}

function useContextHover(enabled: boolean) {
  const [point, setPoint] = useState<WorksheetPoint | 'keyboard'>();

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!enabled) {
      return;
    }

    if (event.target instanceof Element && event.target.closest('.fortune-cell-area')) {
      const { left, top } = event.currentTarget.getBoundingClientRect();
      setPoint({ x: event.clientX - left, y: event.clientY - top });
    } else {
      setPoint(undefined);
    }
  }

  return {
    point,
    move,
    clear: () => setPoint((old) => (old === 'keyboard' ? old : undefined)),
    showKeyboardSelection: () => setPoint('keyboard'),
  };
}

function editorInput(target: EventTarget): target is HTMLElement {
  return (
    target instanceof HTMLElement &&
    target.matches(
      '.fortune-fx-input, .luckysheet-rich-text-editor, .fortune-sheet-overlay [contenteditable="true"]',
    )
  );
}

function handleToolbarTab(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab' || event.nativeEvent.isComposing) {
    return;
  }

  const { target, currentTarget, shiftKey } = event;
  const modified = event.altKey || event.ctrlKey || event.metaKey;
  if (!(target instanceof HTMLElement) || modified) {
    return;
  }

  const more = '.fortune-toolbar > [data-tips="更多"][aria-expanded="false"]';
  const chart = '.workbook-chart-trigger:enabled';
  const address = '.workbook-editor__address input';
  let destination: string;
  if (target.matches(more) && !shiftKey) {
    destination = chart;
  } else if (target.matches(chart)) {
    destination = shiftKey ? more : address;
  } else if (target.matches(address)) {
    destination = shiftKey ? chart : '.fortune-fx-input';
  } else {
    return;
  }

  const next = currentTarget.querySelector<HTMLElement>(destination);
  if (next) {
    event.preventDefault();
    event.stopPropagation();
    next.focus({ preventScroll: true });
  }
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

function frozenCount(frozen: Sheet['frozen'], axis: 'row' | 'column') {
  if (!frozen) {
    return 0;
  }

  const type = frozen.type.toLowerCase();
  if (!type.endsWith(axis) && !type.endsWith('both')) {
    return 0;
  }

  const lastFrozen = axis === 'row' ? frozen.range?.row_focus : frozen.range?.column_focus;
  return (lastFrozen ?? 0) + 1;
}

function measureWorksheetAxes(sheet: Sheet, rowLayout?: WorksheetRowLayout): WorksheetAxes {
  const { config, data } = sheet;
  const scale = sheet.zoomRatio || 1;
  return {
    columns: measureAxis(
      {
        count: data?.[0]?.length || sheet.column || worksheetGrid.columns,
        length: sheet.defaultColWidth || worksheetGrid.columnWidth,
        frozenCount: frozenCount(sheet.frozen, 'column'),
        sizes: config?.columnlen,
        hidden: config?.colhidden,
      },
      scale,
    ),
    rows: measureAxis(
      {
        count: data?.length || sheet.row || worksheetGrid.rows,
        length: sheet.defaultRowHeight || worksheetGrid.rowHeight,
        frozenCount: frozenCount(sheet.frozen, 'row'),
        sizes: config?.rowlen,
        hidden: config?.rowhidden,
      },
      scale,
      scale === rowLayout?.zoom ? rowLayout.edges : undefined,
    ),
    scale,
  };
}

function selectionScrollOffset(
  axis: WorksheetAxes['rows'],
  start: number,
  end: number,
  scroll: number,
  viewportSize: number,
) {
  const first = axis.offsets[Math.max(start, axis.frozenCount)];
  const last = axis.offsets[end + 1];
  if (first === undefined || last === undefined || first >= last) {
    return;
  }

  const visibleStart = scroll + axis.frozenSize;
  if (first !== visibleStart && (first < visibleStart || last > visibleStart + viewportSize)) {
    return first - axis.frozenSize;
  }
}

function useContextCellGesture(
  engine: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  pick: (event: globalThis.PointerEvent) => void,
) {
  const pointer = useRef<number | undefined>(undefined);
  const pickSelection = useEffectEvent(pick);

  useEffect(() => {
    const view = engine.current?.ownerDocument.defaultView;
    if (!view || !enabled) {
      return;
    }

    let frame = 0;
    function finish(event: globalThis.PointerEvent) {
      if (event.pointerId === pointer.current && view) {
        pointer.current = undefined;
        view.cancelAnimationFrame(frame);
        frame = view.requestAnimationFrame(() => pickSelection(event));
      }
    }

    function cancel() {
      pointer.current = undefined;
    }

    view.addEventListener('pointerup', finish);
    view.addEventListener('pointercancel', cancel);
    return () => {
      view.removeEventListener('pointerup', finish);
      view.removeEventListener('pointercancel', cancel);
      view.cancelAnimationFrame(frame);
      cancel();
    };
  }, [enabled, engine]);

  return (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled || event.button !== 0 || !(event.target instanceof Element)) {
      return;
    }

    if (event.target.closest('.fortune-cell-area')) {
      pointer.current = event.pointerId;
    }
  };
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

function decimalEdits(
  data: NonNullable<Sheet['data']>,
  ranges: readonly Selection[],
  shift: DecimalShift,
) {
  const edits = new Map<string, { row: number; column: number; format: string }>();
  function collectRow(row: number, [start = 0, end = start]: readonly number[]) {
    const cells = data[row];
    if (!cells) {
      return;
    }

    for (let column = start; column <= end && column < cells.length; column++) {
      const cell = cells[column];
      if (!cell) {
        continue;
      }

      const mask = cell.ct;
      const value = readNativeCellValue(cell);
      const nonNumeric = mask?.t && mask.t !== 'n' && mask.t !== 'g';
      if (typeof value !== 'number' || nonNumeric) {
        continue;
      }

      const format = shiftDecimalMask(mask?.fa ?? 'General', value, shift);
      if (format) {
        edits.set(row + ':' + column, { row, column, format });
      }
    }
  }

  for (const range of ranges) {
    const [start = 0, end = start] = range.row;
    for (let row = start; row <= end && row < data.length; row++) {
      collectRow(row, range.column);
    }
  }

  return [...edits.values()];
}

export function WorkbookEditor({
  initial,
  initialCharts,
  disabled,
  cellDraft,
  createId,
  onChange,
  onDraftChange,
  contextSelection,
  contextTarget,
  contextAnchor,
  selectingContext,
  onContextSelected,
  onDismissContext,
}: EditorProps) {
  const workbook = useRef<WorkbookInstance>(null);
  const engine = useRef<HTMLDivElement>(null);
  const tools = useFormattingTools(engine);
  const addressField = useRef<HTMLInputElement>(null);
  const [sheets, setSheets] = useState(initial);
  const [charts, setCharts] = useState(initialCharts);
  const [selectedId, setSelectedId] = useState(
    () => initial.find((sheet) => sheet.status === 1)?.id ?? initial[0]?.id ?? '',
  );
  const [selection, setSelection] = useState<Area>();
  const [addressDraft, setAddressDraft] = useState<string>();
  const [problem, setProblem] = useState('');
  const [naming, setNaming] = useState<NamedSheet>();
  const [rowLayout, setRowLayout] = useState<WorksheetRowLayout>();
  const nativeMutation = useRef(false);
  const onSheetsChanged = useRef(onChange);
  useLayoutEffect(() => {
    onSheetsChanged.current = onChange;
  }, [onChange]);
  const draft = useRef(false);
  const nextSheet = useRef<{ readonly id: string; readonly name: string } | undefined>(undefined);
  const active = sheets.find((sheet) => sheet.id === selectedId);
  const activeCharts = charts[selectedId] ?? [];
  const readChartCell = useCallback(
    (row: number, column: number) => readNativeCellValue(active?.data?.[row]?.[column]),
    [active],
  );
  const axes = useMemo(
    () =>
      active &&
      measureWorksheetAxes(active, rowLayout?.sheetId === selectedId ? rowLayout : undefined),
    [active, selectedId, rowLayout],
  );
  const { geometry, scroll, handleScroll } = useWorksheetViewport(engine, selectedId, axes);
  const locked = contextTarget?.sheetId === selectedId;
  const hover = useContextHover(selectingContext && !locked);
  const [deferredSheet, setDeferredSheet] = useState<string>();

  useImperativeHandle(contextSelection, () => ({ focus: focusWorksheet }));

  function contextRanges() {
    if (contextTarget) {
      return locked ? contextTarget.ranges : [];
    }
    if (hover.point === 'keyboard') {
      return selection ? [selection] : [];
    }

    const cell = hover.point && geometry?.getContextCell(hover.point);
    return cell ? [contextRangeForCell(active, cell)] : [];
  }

  const [release, setRelease] = useState<ContextRelease>();

  function pickSelectedContext(event?: globalThis.PointerEvent) {
    const target = contextTargetFromSelection(selectedId, workbook.current?.getSelection() ?? []);
    if (target) {
      const range = target.ranges.at(-1);
      if (event && range && engine.current) {
        const bounds = geometry?.getContextBounds(range);
        const grid = engine.current.getBoundingClientRect();
        if (bounds?.width && bounds.height) {
          setRelease({
            range,
            x: Math.min(1, Math.max(0, (event.clientX - grid.left - bounds.left) / bounds.width)),
            y: Math.min(1, Math.max(0, (event.clientY - grid.top - bounds.top) / bounds.height)),
          });
        }
      }
      onContextSelected?.(target);
    }
  }

  const handleContextPointerDown = useContextCellGesture(
    engine,
    selectingContext,
    pickSelectedContext,
  );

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
    () => ({
      afterSelectionChange: handleSelect,
      afterRowLayout: handleRowLayout,
      readSelectionInput: readNativeCellValue,
    }),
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
        onSheetsChanged.current(updated, charts);
      }
    },
    [charts, setDraft],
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

  function revealSelection(range: Area) {
    if (!geometry || !axes) {
      return;
    }

    const scrollTop = selectionScrollOffset(
      axes.rows,
      range.startRow,
      range.endRow,
      scroll.y,
      geometry.viewport.height,
    );
    const scrollLeft = selectionScrollOffset(
      axes.columns,
      range.startColumn,
      range.endColumn,
      scroll.x,
      geometry.viewport.width,
    );

    if (scrollTop !== undefined || scrollLeft !== undefined) {
      workbook.current?.scroll({ scrollTop, scrollLeft });
    }
  }

  function handleAddressKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
      return;
    }

    event.preventDefault();
    const range = parseSelection(event.currentTarget.value);
    const gridRows = Math.max(active?.row ?? 0, active?.data?.length ?? 0, worksheetGrid.rows);
    const gridColumns = Math.max(
      active?.column ?? 0,
      active?.data?.[0]?.length ?? 0,
      worksheetGrid.columns,
    );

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

    if (selectingContext) {
      onContextSelected?.({ sheetId: selectedId, ranges: [range] });
      return;
    }

    revealSelection(range);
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

  const handleCurrencyFormat = useCallback(() => {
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
  }, [disabled, selectedId]);

  const commandsDisabled = disabled || cellDraft;
  const handleDecimalShift = useCallback(
    (shift: DecimalShift) => {
      const instance = workbook.current;
      const selection = instance?.getSelection();
      if (commandsDisabled || !selection?.length) {
        return;
      }

      const edits = decimalEdits(active?.data ?? [], selection, shift);

      if (edits.length) {
        instance?.batchCallApis(
          edits.map(({ row, column, format }) => ({
            name: 'setCellFormat',
            args: [row, column, 'ct', { fa: format, t: 'n' }, { id: selectedId }],
          })),
        );
      }
    },
    [active?.data, commandsDisabled, selectedId],
  );

  const menu = useMemo(
    () => contextMenu(onContextSelected, cellDraft),
    [onContextSelected, cellDraft],
  );
  const customToolbarItems = useMemo(
    () => [
      {
        key: 'studio-more',
        tooltip: '更多',
        icon: <FormattingIcon expanded={tools.expanded} />,
        onClick: tools.toggle,
      },
      {
        key: 'studio-renminbi',
        tooltip: '人民币金额',
        icon: <JapaneseYen size={15} aria-hidden="true" />,
        children: <span className="sr-only">人民币</span>,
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
    ],
    [tools.expanded, tools.toggle, handleCurrencyFormat, handleDecimalShift],
  );

  function handleFormatKey(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !['Enter', ' '].includes(event.key)) {
      return;
    }

    const command = target.closest<HTMLElement>('[data-tips]')?.dataset.tips;
    const item = customToolbarItems.find(({ tooltip }) => tooltip === command);
    if (item) {
      event.preventDefault();
      event.stopPropagation();
      item.onClick();
    } else if (target.matches('.fortune-toolbar [role="button"]:not([aria-pressed])')) {
      event.preventDefault();
      event.stopPropagation();
      target.click();
    }
  }

  function handleEditorKey(event: KeyboardEvent<HTMLDivElement>) {
    if (selectingContext && handleContextKey(event)) {
      return;
    }

    const endingEdit = event.key === 'Escape' && !event.nativeEvent.isComposing;
    if (endingEdit && editorInput(event.target)) {
      setDraft(false);
      if (event.target.matches('.fortune-fx-input')) {
        focusWorksheet();
      } else if (event.target.matches('.luckysheet-cell-input')) {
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

  function handleContextKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) {
      return false;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onDismissContext();
      return true;
    }
    if (!(event.target instanceof HTMLElement) || !event.target.matches('.fortune-sheet-overlay')) {
      return false;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      pickSelectedContext();
      return true;
    }
    if (event.key.startsWith('Arrow')) {
      hover.showKeyboardSelection();
    }
    return false;
  }

  return (
    <div
      className="workbook-editor"
      data-context-selecting={selectingContext || undefined}
      data-tools-expanded={tools.expanded}
      data-wide-tools={tools.wide}
      onKeyDownCapture={handleToolbarTab}
    >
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
        onPointerDownCapture={handleContextPointerDown}
        onPointerMove={hover.move}
        onPointerLeave={hover.clear}
        onScrollCapture={handleScroll}
        onWheelCapture={handleCellWheel}
      >
        <WorkbookGrid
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
          allowEdit={!disabled && !selectingContext}
          toolbarItems={tools.items}
          customToolbarItems={customToolbarItems}
          headerContextMenu={headingMenu}
          {...menu}
          filterContextMenu={filters}
          hooks={hooks}
          onChange={handleChange}
          onOp={handleOperation}
        />
        <div className="workbook-editor__address">
          <input
            ref={addressField}
            aria-label="名称框"
            value={addressDraft ?? (selection ? selectionAddress(selection) : 'A1')}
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
          disabled={commandsDisabled}
          createId={createId}
          minimumPosition={geometry?.minimumPosition}
          onChange={handleChartChange}
        />
      </div>
      <ContextTargets
        ranges={selectingContext ? contextRanges() : []}
        geometry={geometry}
        locked={locked}
        anchor={contextAnchor}
        release={release}
      />
      <WorkbookChartLayer
        charts={activeCharts}
        disabled={disabled}
        geometry={geometry}
        onChange={handleChartChange}
        readCell={readChartCell}
      />
      <div className="workbook-editor__tabs">
        <Button
          label="新建工作表"
          variant="ghost"
          icon={<Plus size={17} />}
          iconOnly
          disabled={commandsDisabled}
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
          disabled={commandsDisabled || !active}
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
