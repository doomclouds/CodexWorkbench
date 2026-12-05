import { useId, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Copy, FileCode2, FolderInput, MoreHorizontal, Pin, Share2, Trash2 } from 'lucide-react';
import type {
  CatalogBoardSummary,
  CatalogThumbnailRequest,
  CatalogWork,
} from '../../data/catalog/index.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import type { WorkbenchLayout } from './preferences.js';

export type RenderWorkbenchThumbnail = (request: CatalogThumbnailRequest) => ReactNode;

export type RenderHtmlThumbnail = (request: { pageId: string; revision: bigint }) => ReactNode;

interface WorkCardProps {
  readonly renderHtmlThumbnail?: RenderHtmlThumbnail;
  readonly work: CatalogWork;
  readonly layout: WorkbenchLayout;
  readonly onOpen: () => void;
  readonly managementBlocked: boolean;
  readonly onAction?: (action: WorkbenchBoardAction, trigger: HTMLButtonElement) => void;
  readonly onDuplicate?: (trigger: HTMLButtonElement) => void;
  readonly onMove?: (trigger: HTMLButtonElement) => void;
  readonly onCopyLink?: () => void;
  readonly renderThumbnail?: RenderWorkbenchThumbnail;
  readonly drag?: {
    readonly active: boolean;
    readonly onStart: (event: DragEvent<HTMLButtonElement>) => void;
    readonly onEnd: () => void;
  };
}

export type WorkbenchBoardAction = 'rename' | 'pin' | 'trash';
type CardMenuAction = WorkbenchBoardAction | 'duplicate' | 'copyLink' | 'move';

interface CardMenuAnchor {
  readonly button: HTMLButtonElement;
  readonly focus: 'first' | 'last';
}

const unsupported = '当前阶段暂不支持';
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
const minute = 60_000;
const hourMinutes = 60;
const dayMinutes = hourMinutes * 24;
const recentDays = 7;

function relativeTime(updatedAt?: bigint): string {
  const stamp = Number(updatedAt);
  if (!Number.isSafeInteger(stamp)) {
    return '';
  }

  const elapsed = Math.max(0, Math.floor((Date.now() - stamp) / minute));
  if (elapsed < 1) {
    return '刚刚修改';
  }
  if (elapsed < hourMinutes) {
    return elapsed + ' 分钟前修改';
  }
  if (elapsed < dayMinutes) {
    return Math.floor(elapsed / hourMinutes) + ' 小时前修改';
  }
  if (elapsed < dayMinutes * recentDays) {
    return Math.floor(elapsed / dayMinutes) + ' 天前修改';
  }

  const date = new Date(stamp);

  return Number.isNaN(date.getTime()) ? '' : shortDate.format(date);
}

function NewWorkCard({
  disabled,
  label,
  title,
  kind,
  icon,
  onCreate,
}: {
  readonly disabled: boolean;
  readonly label: string;
  readonly title: string;
  readonly kind: CatalogWork['kind'];
  readonly icon: ReactNode;
  readonly onCreate: () => void;
}) {
  return (
    <button
      type="button"
      className="studio-workbench-create-card"
      data-work-kind={kind}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCreate()}
    >
      <span className="studio-workbench-create-art">{icon}</span>
      <span className="studio-workbench-create-label">{title}</span>
    </button>
  );
}

export function NewWorkCards({
  disabled,
  inFolder = false,
  onCreateBoard,
  onCreateHtml,
}: {
  readonly disabled: boolean;
  readonly inFolder?: boolean;
  readonly onCreateBoard: () => void;
  readonly onCreateHtml?: () => void;
}) {
  const location = inFolder ? '在当前文件夹' : '';

  return (
    <section className="studio-workbench-create" aria-label="新建作品">
      <h2>新建</h2>
      <div className="studio-workbench-create-cards">
        <NewWorkCard
          disabled={disabled}
          label={location + '新建白板'}
          title="白板"
          kind="board"
          icon={<Share2 size={31} strokeWidth={1.55} />}
          onCreate={onCreateBoard}
        />
        {onCreateHtml && (
          <NewWorkCard
            disabled={disabled}
            label={location + '新建 HTML 页面'}
            title="HTML 页面"
            kind="htmlPage"
            icon={<FileCode2 size={31} strokeWidth={1.55} />}
            onCreate={onCreateHtml}
          />
        )}
      </div>
    </section>
  );
}

function BoardPreview({
  board,
  renderThumbnail,
}: {
  readonly board: CatalogBoardSummary;
  readonly renderThumbnail?: RenderWorkbenchThumbnail;
}) {
  const { boardId, previewRevision } = board;

  return (
    <div className="studio-workbench-preview studio-workbench-blank-preview" aria-hidden="true">
      <div className="studio-workbench-preview-paper">
        <span />
        <span />
        <span />
      </div>
      <span className="studio-workbench-preview-placeholder">暂无预览</span>
      {previewRevision !== undefined &&
        renderThumbnail?.({ boardId, revision: previewRevision, trashed: false })}
    </div>
  );
}

type WorkCardMenuProps = Pick<
  WorkCardProps,
  'work' | 'managementBlocked' | 'onAction' | 'onDuplicate' | 'onCopyLink' | 'onMove'
>;

function WorkCardMenu({
  work,
  managementBlocked,
  onAction,
  onDuplicate,
  onCopyLink,
  onMove,
}: WorkCardMenuProps) {
  const [anchor, setAnchor] = useState<CardMenuAnchor>();
  const menuId = useId();
  const { title, pinned, canManage } = work.kind === 'board' ? work.board : work.page;
  const label = '管理作品：' + title;
  const actionsAvailable = canManage === true && onAction !== undefined;
  const options = [
    { label: pinned ? '取消固定' : '固定', icon: Pin, action: 'pin' },
    { label: '重命名', icon: FileCode2, action: 'rename' },
    { label: '复制链接', icon: Share2, action: 'copyLink' },
    { label: '复制作品', icon: Copy, action: 'duplicate' },
    { label: '移动到', icon: FolderInput, action: 'move' },
  ] as const;

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setAnchor({ button: event.currentTarget, focus: event.key === 'ArrowUp' ? 'last' : 'first' });
    }
  }

  function actionAvailable(action: CardMenuAction) {
    if (action === 'duplicate') {
      return canManage === true && onDuplicate !== undefined;
    }
    if (action === 'copyLink') {
      return canManage === true && onCopyLink !== undefined;
    }
    if (action === 'move') {
      return canManage === true && onMove !== undefined;
    }

    return actionsAvailable;
  }

  function runAction(action: CardMenuAction) {
    const blocked = !actionAvailable(action) || managementBlocked;
    if (!anchor || blocked) {
      return;
    }

    const trigger = anchor.button;
    setAnchor(undefined);
    trigger.focus();
    if (action === 'duplicate') {
      onDuplicate?.(trigger);
      return;
    }
    if (action === 'copyLink') {
      onCopyLink?.();
      return;
    }
    if (action === 'move') {
      onMove?.(trigger);
      return;
    }

    onAction?.(action, trigger);
  }

  return (
    <div className="studio-workbench-card-actions">
      {pinned && <Pin size={15} className="studio-workbench-pin-mark" aria-label="已固定" />}
      {canManage !== false && (
        <button
          type="button"
          className="studio-workbench-icon-button"
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={anchor !== undefined}
          aria-controls={anchor ? menuId : undefined}
          disabled={managementBlocked}
          onClick={(event) => {
            const button = event.currentTarget;
            setAnchor((current) => (current ? undefined : { button, focus: 'first' }));
          }}
          onKeyDown={handleKey}
        >
          <MoreHorizontal size={20} />
        </button>
      )}
      {anchor && canManage !== false && (
        <WorkbenchMenu
          anchor={anchor.button}
          id={menuId}
          label={label}
          initialFocus={anchor.focus}
          onClose={() => setAnchor(undefined)}
        >
          {options.map(({ action, label: text, icon: Icon }) => {
            if (action === 'move' && !onMove) {
              return null;
            }
            if (work.kind === 'htmlPage' && (action === 'copyLink' || action === 'duplicate')) {
              return null;
            }

            const enabled = actionAvailable(action);

            return (
              <button
                type="button"
                key={text}
                role="menuitem"
                title={enabled ? undefined : unsupported}
                disabled={!enabled || managementBlocked}
                onClick={() => runAction(action)}
              >
                <Icon size={16} />
                {text}
              </button>
            );
          })}
          <div className="studio-workbench-menu-rule" role="separator" />
          <button
            type="button"
            role="menuitem"
            data-tone="danger"
            title={actionsAvailable ? undefined : unsupported}
            disabled={!actionsAvailable || managementBlocked}
            onClick={() => runAction('trash')}
          >
            <Trash2 size={16} />
            移入回收站
          </button>
        </WorkbenchMenu>
      )}
    </div>
  );
}

function WorkPreview({
  work,
  renderThumbnail,
  renderHtmlThumbnail,
}: Pick<WorkCardProps, 'work' | 'renderThumbnail' | 'renderHtmlThumbnail'>) {
  if (work.kind === 'board') {
    return <BoardPreview board={work.board} renderThumbnail={renderThumbnail} />;
  }

  return (
    <div className="studio-workbench-preview studio-workbench-html-preview" aria-hidden="true">
      <FileCode2 size={36} strokeWidth={1.4} />
      {work.page.canManage &&
        work.page.headRevision !== undefined &&
        renderHtmlThumbnail?.({ pageId: work.page.pageId, revision: work.page.headRevision })}
    </div>
  );
}

export function WorkCard({
  work,
  layout,
  onOpen,
  managementBlocked,
  onAction,
  onDuplicate,
  onCopyLink,
  onMove,
  renderThumbnail,
  renderHtmlThumbnail,
  drag,
}: WorkCardProps) {
  const [attempt, setAttempt] = useState(0);
  const { title, updatedAtMillis } = work.kind === 'board' ? work.board : work.page;
  const openLabel = work.kind === 'board' ? '打开白板：' : '打开 HTML 页面：';
  const Icon = work.kind === 'board' ? Share2 : FileCode2;
  const time = relativeTime(updatedAtMillis);
  const details = work.kind === 'board' ? time : ['HTML 页面', time].filter(Boolean).join(' · ');

  return (
    <article
      className="studio-workbench-card"
      data-work-kind={work.kind}
      data-dragging={drag?.active || undefined}
    >
      <button
        type="button"
        className="studio-workbench-card-open"
        aria-label={openLabel + title}
        draggable={drag !== undefined}
        onDragStart={drag?.onStart}
        onDragEnd={drag?.onEnd}
        onClick={onOpen}
      >
        {layout === 'grid' && (
          <WorkPreview
            key={attempt}
            work={work}
            renderThumbnail={renderThumbnail}
            renderHtmlThumbnail={renderHtmlThumbnail}
          />
        )}
        <div className="studio-workbench-card-details">
          <span className="studio-workbench-card-icon">
            <Icon size={19} />
          </span>
          <div className="studio-workbench-card-copy">
            <h3 title={title}>{title}</h3>
            <p>{details}</p>
          </div>
        </div>
      </button>
      {layout === 'grid' && work.kind === 'htmlPage' && renderHtmlThumbnail && (
        <button
          type="button"
          className="studio-workbench-retry-thumbnail"
          aria-label={'重试生成缩略图：' + title}
          onClick={() => setAttempt((value) => value + 1)}
        >
          重试
        </button>
      )}
      <WorkCardMenu
        work={work}
        managementBlocked={managementBlocked}
        onAction={onAction}
        onDuplicate={onDuplicate}
        onCopyLink={onCopyLink}
        onMove={onMove}
      />
    </article>
  );
}
