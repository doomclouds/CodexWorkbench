import {
  ArrowUpRight,
  Braces,
  FileText,
  Frame,
  Hand,
  Link,
  ListTodo,
  MousePointer2,
  PenLine,
  Plus,
  Smile,
  StickyNote,
  Table2,
  Type,
} from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnchoredPopover, type AnchoredPopoverCloseReason } from '../../ui/base/index.js';
import {
  CanvasShapeOutline,
  type CanvasPlacement,
  type CanvasPlacementTool,
  type CanvasShape,
  type CanvasTool,
} from '../../ui/domain/canvas/index.js';
import { studioObjectExtensions } from '../../ui/domain/objects/index.js';
import { StickerPalette, stickerCatalog } from '../../ui/domain/objects/sticker/index.js';
import { GeometryDrawChoices, type DrawTool } from './GeometryDrawChoices.js';
import { NoteChoices } from './NoteChoices.js';
import { shapeOptions } from './shape-options.js';
import './geometry-controls.css';

export interface GeometryToolbarProps {
  readonly historyTools: ReactNode;
  readonly tool: CanvasTool;
  readonly onToolChange: (tool: CanvasTool) => void;
  readonly canEditGeometry?: boolean;
  readonly onCanvasFocus?: () => void;
  readonly mediaAction?: (onChoose: () => void) => ReactNode;
  readonly penColor?: string;
  readonly onPenColorChange?: (color: string) => void;
  readonly singleKeys?: boolean;
  readonly onAddSvg?: () => void;
  readonly onAddLink?: () => void;
}

type PaletteKind = 'draw' | 'shape' | 'sticker' | 'note' | 'more';
type InsertPalette = Exclude<PaletteKind, 'draw'>;
type InsertKind = 'table' | 'document' | 'todo';
type ShapeTool = CanvasShape | 'table';

const tools = [
  { mode: 'direct', id: 'select', label: '选择', key: '1', Icon: MousePointer2 },
  { mode: 'direct', id: 'pan', label: '平移', key: '2', Icon: Hand },
  { mode: 'palette', id: 'note', label: '便签', key: '5', panel: '便签颜色' },
  { mode: 'place', id: 'text', label: '文字', key: '3', Icon: Type },
  { mode: 'palette', id: 'shape', label: '形状', key: '7', panel: '插入对象' },
  { mode: 'palette', id: 'draw', label: '画笔', key: '6', panel: '绘图工具' },
  { mode: 'place', id: 'section', label: '分区', key: '4', Icon: Frame },
  { mode: 'palette', id: 'sticker', label: '贴纸', key: '8', panel: '添加贴纸' },
  { mode: 'palette', id: 'more', label: '更多工具', key: undefined, panel: '更多工具' },
] as const;

type ToolbarTool = (typeof tools)[number];

const placementExtensions = new Map(
  studioObjectExtensions.map(({ kind, placement }) => [kind, placement]),
);
const firstSticker = stickerCatalog.find(({ id }) => id === 'smile')?.id ?? stickerCatalog[0]?.id;
const unavailable = '当前白板服务暂未提供此操作';

function shapePlacement(shape: ShapeTool): CanvasPlacement | undefined {
  if (shape === 'table') {
    return placementExtensions.get('table');
  }

  const outline = placementExtensions.get('shape');

  return outline ? { ...outline, kind: 'shape', shape } : undefined;
}

function stickerPlacement(id?: string): CanvasPlacement | undefined {
  const sticker = placementExtensions.get('sticker');

  return sticker && id ? { ...sticker, metadata: { stickerId: id } } : undefined;
}

function toolMatchesPalette(tool: CanvasTool, kind: PaletteKind) {
  if (kind === 'more') {
    return tool === 'select';
  }
  if (kind === 'draw') {
    return tool === 'pen' || tool === 'connector';
  }
  if (typeof tool === 'string') {
    return false;
  }

  const placement = tool.object.kind;
  return placement === kind || (kind === 'shape' && placement === 'table');
}

function visiblePalette(tool: CanvasTool, palette: InsertPalette | undefined, canEdit: boolean) {
  if (!canEdit) {
    return undefined;
  }
  if (toolMatchesPalette(tool, 'draw')) {
    return 'draw';
  }

  return palette && toolMatchesPalette(tool, palette) ? palette : undefined;
}

function pickerGlyph(kind: PaletteKind, shape: ShapeTool, drawTool: DrawTool) {
  switch (kind) {
    case 'note':
      return <StickyNote size={20} />;
    case 'more':
      return <Plus size={22} />;
    case 'draw':
      return drawTool === 'connector' ? <ArrowUpRight size={20} /> : <PenLine size={20} />;
    case 'shape':
      return shape === 'table' ? (
        <Table2 size={20} />
      ) : (
        <span className="whiteboard-editor__tool-shape-glyph">
          <CanvasShapeOutline shape={shape} width={24} height={20} stroke="currentColor" hollow />
        </span>
      );
    case 'sticker':
      return <Smile size={20} />;
  }
}

function acceptsToolShortcut(event: KeyboardEvent, toolbar: HTMLElement | null) {
  const { target, altKey, ctrlKey, metaKey, shiftKey, isComposing, repeat, defaultPrevented } =
    event;
  const modified = altKey || ctrlKey || metaKey;
  const consumed = defaultPrevented || repeat || isComposing;
  if (modified || shiftKey || consumed) {
    return false;
  }
  if (!toolbar) {
    return false;
  }

  return (
    target instanceof Element &&
    !toolbar.closest('[hidden], [inert]') &&
    !target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="menu"], [role="dialog"]',
    ) &&
    (toolbar.contains(target) || target.closest('[data-canvas-root]') !== null)
  );
}

interface InsertChoicesProps {
  readonly onInsert: (kind: InsertKind) => void;
  readonly onAddSvg?: () => void;
  readonly onAddLink?: () => void;
}

function InsertChoices({ onInsert, onAddSvg, onAddLink }: InsertChoicesProps) {
  return (
    <>
      <button type="button" onClick={() => onInsert('table')}>
        <Table2 size={17} />
        表格
      </button>
      <button
        type="button"
        title={onAddLink ? '添加链接' : unavailable}
        disabled={!onAddLink}
        onClick={onAddLink}
      >
        <Link size={17} />
        链接
      </button>
      <button
        type="button"
        title={onAddSvg ? '新建 SVG 图解' : unavailable}
        aria-label="新建 SVG 图解"
        disabled={!onAddSvg}
        onClick={onAddSvg}
      >
        <Braces size={17} />
        SVG 图解
      </button>
      <button type="button" aria-label="添加文档区域" onClick={() => onInsert('document')}>
        <FileText size={17} />
        文档区域
      </button>
      <button type="button" aria-label="添加任务清单" onClick={() => onInsert('todo')}>
        <ListTodo size={17} />
        任务清单
      </button>
    </>
  );
}

export function GeometryToolbar({
  historyTools,
  tool,
  onToolChange,
  canEditGeometry = false,
  onCanvasFocus,
  mediaAction,
  penColor,
  onPenColorChange,
  singleKeys = true,
  onAddSvg,
  onAddLink,
}: GeometryToolbarProps) {
  const nextPlacement = useRef(0);
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const [horizontal, setHorizontal] = useState(false);
  useLayoutEffect(() => {
    const Observer = anchor?.ownerDocument.defaultView?.ResizeObserver;
    if (!anchor || !Observer) {
      return;
    }

    const observer = new Observer(() => setHorizontal(anchor.offsetWidth > anchor.offsetHeight));
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchor]);
  const [palette, setPalette] = useState<InsertPalette>();
  const [shape, setShape] = useState<ShapeTool>('rounded');
  const [sticker, setSticker] = useState(firstSticker);
  const [note, setNote] = useState(placementExtensions.get('note'));
  const [drawTool, setDrawTool] = useState<DrawTool>('pen');
  const placement = typeof tool === 'string' ? undefined : tool.object.kind;
  const open = visiblePalette(tool, palette, canEditGeometry);
  const panel = tools.find(({ id }) => id === open);

  function selectTool(next: CanvasTool) {
    onToolChange(next);
    onCanvasFocus?.();
  }

  function nextPlacementTool(object: CanvasPlacement): CanvasPlacementTool {
    nextPlacement.current += 1;
    return { kind: 'place', requestId: 'toolbar-' + nextPlacement.current, object };
  }

  function activatePlacement(object: CanvasPlacement | undefined) {
    if (object) {
      selectTool(nextPlacementTool(object));
    }
  }

  function closePalette() {
    setPalette(undefined);
  }

  function cancelPalette() {
    closePalette();
    selectTool('select');
  }

  function closeMediaPalette() {
    closePalette();
    onToolChange('select');
  }

  function handleAddSvg() {
    closeMediaPalette();
    onAddSvg?.();
  }

  function handleAddLink() {
    closeMediaPalette();
    onAddLink?.();
  }

  function handlePickDraw(next: DrawTool) {
    setDrawTool(next);
    selectTool(next);
  }

  function handlePickShape(next: CanvasShape) {
    setShape(next);
    activatePlacement(shapePlacement(next));
    closePalette();
  }

  function handleInsert(kind: InsertKind) {
    if (kind === 'table') {
      setShape(kind);
    }

    activatePlacement(placementExtensions.get(kind));
    closePalette();
  }

  function handlePickSticker(id: string) {
    setSticker(id);
    activatePlacement(stickerPlacement(id));
    closePalette();
  }

  function handleActivatePalette(kind: PaletteKind, showChoices: boolean) {
    if (kind === 'draw') {
      onToolChange(drawTool);
      closePalette();
      return;
    }

    if (kind === 'more') {
      onToolChange('select');
      setPalette(open === kind ? undefined : kind);
      return;
    }
    const object = kind === 'note' ? note : insertPlacement(kind);

    if (object) {
      onToolChange(nextPlacementTool(object));
      setPalette(showChoices && open !== kind ? kind : undefined);
    }
  }

  function insertPlacement(kind: 'shape' | 'sticker') {
    return kind === 'shape' ? shapePlacement(shape) : stickerPlacement(sticker);
  }

  function available(option: ToolbarTool) {
    return option.mode === 'direct' || canEditGeometry;
  }

  function activate(option: ToolbarTool, showChoices: boolean) {
    switch (option.mode) {
      case 'direct':
        closePalette();
        selectTool(option.id);
        break;
      case 'place':
        activatePlacement(placementExtensions.get(option.id));
        break;
      case 'palette':
        handleActivatePalette(option.id, showChoices);
        break;
    }
  }

  function handlePaletteDismiss(reason: AnchoredPopoverCloseReason) {
    if (reason === 'escape' && (open === 'draw' || open === 'note')) {
      cancelPalette();
      return;
    }
    if (open !== 'draw') {
      closePalette();
      if (reason === 'escape') {
        onCanvasFocus?.();
      }
    }
  }

  const toolShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!singleKeys || !acceptsToolShortcut(event, anchor)) {
      return;
    }

    const option = tools.find(({ key }) => key === event.key);
    if (option && available(option)) {
      activate(option, false);
      event.preventDefault();
    }
  });
  useEffect(() => {
    const board = anchor?.closest('.whiteboard-editor');
    if (!board) {
      return;
    }

    function handleToolShortcut(event: Event) {
      if (event instanceof KeyboardEvent) {
        toolShortcut(event);
      }
    }

    board.addEventListener('keydown', handleToolShortcut);
    return () => board.removeEventListener('keydown', handleToolShortcut);
  }, [anchor]);

  return (
    <div className="whiteboard-editor__creation">
      <div
        ref={setAnchor}
        className="whiteboard-editor__toolbar"
        data-canvas-toolbar-obstacle=""
        role="toolbar"
        aria-orientation={horizontal ? 'horizontal' : 'vertical'}
        aria-label="白板工具"
      >
        {tools.map((option) => {
          const { id, label, key, mode } = option;
          const picker = mode === 'palette';
          const enabled = available(option);
          const pressed = picker ? toolMatchesPalette(tool, id) : tool === id || placement === id;
          const hint = key ? label + '（' + key + '）' : label;

          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-keyshortcuts={key}
              title={enabled ? hint : unavailable}
              aria-pressed={id === 'more' ? undefined : pressed}
              aria-haspopup={picker ? 'dialog' : undefined}
              aria-expanded={picker ? open === id : undefined}
              disabled={!enabled}
              onClick={() => activate(option, true)}
            >
              {picker ? pickerGlyph(id, shape, drawTool) : <option.Icon size={20} />}
            </button>
          );
        })}
      </div>
      <div
        className="whiteboard-editor__tool-palette"
        data-palette={open}
        data-canvas-toolbar-layers=""
      >
        <AnchoredPopover
          open={Boolean(open)}
          anchor={anchor}
          label={panel?.mode === 'palette' ? panel.panel : undefined}
          placement={horizontal ? 'top' : 'right'}
          onRequestClose={handlePaletteDismiss}
        >
          {open === 'draw' && (
            <GeometryDrawChoices
              tool={tool}
              onToolChange={handlePickDraw}
              penColor={penColor}
              onPenColorChange={onPenColorChange}
            />
          )}
          {open === 'note' && note && (
            <NoteChoices
              note={note}
              onPick={(next) => {
                setNote(next);
                activatePlacement(next);
                closePalette();
              }}
            />
          )}
          {(open === 'shape' || open === 'more') && (
            <div className="whiteboard-editor__shape-options">
              {open === 'shape' && (
                <>
                  <div className="whiteboard-editor__shape-grid" role="group" aria-label="形状选项">
                    {shapeOptions.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        title={label}
                        aria-label={'形状 ' + label}
                        aria-pressed={id === shape}
                        onClick={() => handlePickShape(id)}
                      >
                        <CanvasShapeOutline
                          shape={id}
                          width={64}
                          height={48}
                          stroke="currentColor"
                          hollow
                        />
                      </button>
                    ))}
                  </div>
                  <button type="button" onClick={() => handlePickDraw('connector')}>
                    <ArrowUpRight size={17} />
                    连接线
                  </button>
                </>
              )}
              <InsertChoices
                onInsert={handleInsert}
                onAddSvg={onAddSvg ? handleAddSvg : undefined}
                onAddLink={onAddLink ? handleAddLink : undefined}
              />
              {open === 'more' && mediaAction?.(closeMediaPalette)}
            </div>
          )}
          {open === 'sticker' && (
            <div className="whiteboard-editor__sticker-options">
              <StickerPalette
                selectedId={sticker}
                onSelect={(preset) => handlePickSticker(preset.id)}
              />
              {mediaAction?.(closeMediaPalette)}
            </div>
          )}
        </AnchoredPopover>
      </div>
      {historyTools}
    </div>
  );
}
