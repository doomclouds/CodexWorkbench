import { ChevronDown, Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import { useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { AnchoredPopover } from '../../ui/base/index.js';
import type { WorkspaceViewportFeed } from './viewport-feed.js';
import './board-viewport-tools.css';

type FitScope = 'board' | 'selection';
type HistoryDirection = 'undo' | 'redo';

interface ViewportHistory {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onChange: (direction: HistoryDirection) => void;
}

interface BoardViewportToolsProps {
  readonly viewportFeed: WorkspaceViewportFeed;
  readonly onZoom: (value: number) => void;
  readonly onFit: (scope: FitScope) => void;
  readonly hasSelection: boolean;
  readonly showGrid: boolean;
  readonly onShowGridChange: (show: boolean) => void;
  readonly singleKeys: boolean;
  readonly onSingleKeysChange: (enabled: boolean) => void;
  readonly history?: ViewportHistory;
}

type ViewSettingsProps = Pick<
  BoardViewportToolsProps,
  'showGrid' | 'onShowGridChange' | 'singleKeys' | 'onSingleKeysChange'
>;

const zoomStep = 1.2;
const zoomPresets = [25, 50, 75, 100, 150, 200];

type HistoryProps = Pick<BoardViewportToolsProps, 'history'>;

function HistoryButtons({ history, menu }: HistoryProps & { readonly menu?: boolean }) {
  return (
    <>
      <button
        type="button"
        role={menu ? 'menuitem' : undefined}
        aria-label="撤销"
        title="撤销（Ctrl/⌘ Z）"
        disabled={!history?.canUndo}
        onClick={() => history?.onChange('undo')}
      >
        <Undo2 size={menu ? 18 : 20} />
        {menu && (
          <>
            撤销<span>⌘/Ctrl Z</span>
          </>
        )}
      </button>
      <button
        type="button"
        role={menu ? 'menuitem' : undefined}
        aria-label="重做"
        title="重做"
        disabled={!history?.canRedo}
        onClick={() => history?.onChange('redo')}
      >
        <Redo2 size={menu ? 18 : 20} />
        {menu && '重做'}
      </button>
    </>
  );
}

export function BoardHistoryTools({ history }: HistoryProps) {
  return (
    <div
      className="whiteboard-editor__history-tools"
      data-canvas-toolbar-obstacle=""
      role="group"
      aria-label="撤销与重做"
    >
      <HistoryButtons history={history} />
    </div>
  );
}

function ViewSettings({
  showGrid,
  onShowGridChange,
  singleKeys,
  onSingleKeysChange,
}: ViewSettingsProps) {
  return (
    <details>
      <summary>视图设置</summary>
      <label>
        <input
          type="checkbox"
          checked={showGrid}
          onChange={(event) => onShowGridChange(event.currentTarget.checked)}
        />
        显示网格
      </label>
      <label>
        <input
          type="checkbox"
          checked={singleKeys}
          onChange={(event) => onSingleKeysChange(event.currentTarget.checked)}
        />
        数字工具快捷键
      </label>
    </details>
  );
}

function ZoomReadout({ feed }: { readonly feed: WorkspaceViewportFeed }) {
  const percent = useSyncExternalStore(feed.subscribe, () => Math.round(feed.read().zoom * 100));

  return <>{percent}%</>;
}

export function BoardViewportTools({
  viewportFeed,
  onZoom,
  onFit,
  hasSelection,
  history,
  ...settings
}: BoardViewportToolsProps) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function handleToggleViews(event: MouseEvent<HTMLButtonElement>) {
    trigger.current = event.currentTarget;
    setOpen((value) => !value);
  }

  function zoomOut() {
    onZoom(viewportFeed.read().zoom / zoomStep);
  }

  function zoomIn() {
    onZoom(viewportFeed.read().zoom * zoomStep);
  }

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function chooseZoom(value: number) {
    onZoom(value / 100);
    closeAndFocus();
  }

  function fit(scope: FitScope) {
    onFit(scope);
    closeAndFocus();
  }

  return (
    <div className="whiteboard-viewport-tools" data-canvas-toolbar-obstacle="">
      <div
        ref={setAnchor}
        className="whiteboard-viewport-tools__zoom"
        data-canvas-toolbar-layers=""
      >
        <button type="button" aria-label="缩小白板" title="缩小" onClick={zoomOut}>
          <Minus size={20} />
        </button>
        <button
          className="whiteboard-viewport-tools__zoom-value"
          type="button"
          aria-label="缩放菜单"
          aria-haspopup="menu"
          aria-expanded={open}
          title="缩放与视图"
          onClick={handleToggleViews}
        >
          <ZoomReadout feed={viewportFeed} />
        </button>
        <button type="button" aria-label="放大白板" title="放大" onClick={zoomIn}>
          <Plus size={20} />
        </button>
        <button
          type="button"
          className="whiteboard-viewport-tools__views"
          aria-label="视图菜单"
          title="缩放与视图"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={handleToggleViews}
        >
          <ChevronDown size={20} />
        </button>
        <AnchoredPopover
          open={open}
          anchor={anchor}
          placement="top"
          align="end"
          onRequestClose={(reason) => {
            if (reason === 'escape') {
              closeAndFocus();
              return;
            }

            setOpen(false);
          }}
        >
          <div className="whiteboard-viewport-tools__menu" role="menu" aria-label="缩放与视图">
            <div className="whiteboard-viewport-tools__steps">
              <button type="button" aria-label="缩小" onClick={zoomOut}>
                <Minus size={16} />
              </button>
              <span>
                <ZoomReadout feed={viewportFeed} />
              </span>
              <button type="button" aria-label="放大" onClick={zoomIn}>
                <Plus size={16} />
              </button>
            </div>
            {zoomPresets.map((value) => (
              <button key={value} type="button" role="menuitem" onClick={() => chooseZoom(value)}>
                {value}%
              </button>
            ))}
            <button type="button" role="menuitem" onClick={() => fit('board')}>
              <Maximize size={15} />
              适应白板
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!hasSelection}
              onClick={() => fit('selection')}
            >
              <Maximize size={15} />
              适应选区
            </button>
            <hr />
            <HistoryButtons menu history={history} />
            <ViewSettings {...settings} />
          </div>
        </AnchoredPopover>
      </div>
    </div>
  );
}
