import { catalogWorkLabels, catalogWorkSummary } from '../../data/catalog/index.js';
import { useId, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  Copy,
  FileCode2,
  FileText,
  Table2,
  FolderInput,
  MoreHorizontal,
  Pin,
  Share2,
  Tags,
  Trash2,
} from 'lucide-react';
import type {
  CatalogBoardSummary,
  CatalogPurpose,
  CatalogThumbnailRequest,
  CatalogWork,
  CatalogWorkbookSummary,
} from '../../data/catalog/index.js';
import { DocumentCover } from '../../ui/base/index.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import { TagDot } from './WorkbenchTags.js';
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
  readonly projectLabel?: string;
  readonly onTagClick?: (tag: CatalogPurpose) => void;
  readonly renderEditTags?: (trigger: HTMLButtonElement, onClose: () => void) => ReactNode;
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
type CardMenuAction = WorkbenchBoardAction | 'duplicate' | 'copyLink' | 'move' | 'tags';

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
  onCreateBook,
  onCreateDoc,
}: {
  readonly disabled: boolean;
  readonly inFolder?: boolean;
  readonly onCreateBoard: () => void;
  readonly onCreateHtml?: () => void;
  readonly onCreateBook?: () => void;
  readonly onCreateDoc?: () => void;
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
        {onCreateBook && (
          <NewWorkCard
            disabled={disabled}
            label={location + '新建表格工作簿'}
            title="表格工作簿"
            kind="workbook"
            icon={<Table2 size={31} strokeWidth={1.55} />}
            onCreate={onCreateBook}
          />
        )}
        {onCreateDoc && (
          <NewWorkCard
            disabled={disabled}
            label={location + '新建文档'}
            title="文档"
            kind="document"
            icon={<FileText size={31} strokeWidth={1.55} />}
            onCreate={onCreateDoc}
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
> & {
  readonly onEditTags?: (trigger: HTMLButtonElement) => void;
  readonly tagEditorOpen?: boolean;
};

function WorkCardMenu({
  work,
  managementBlocked,
  onAction,
  onDuplicate,
  onCopyLink,
  onMove,
  onEditTags,
  tagEditorOpen,
}: WorkCardMenuProps) {
  const [anchor, setAnchor] = useState<CardMenuAnchor>();
  const menuId = useId();
  const { title, pinned, canManage } = catalogWorkSummary(work);
  const label = '管理作品：' + title;
  const actionsAvailable = canManage === true && onAction !== undefined;
  const options = [
    { label: pinned ? '取消固定' : '固定', icon: Pin, action: 'pin' },
    { label: '重命名', icon: FileCode2, action: 'rename' },
    { label: '复制链接', icon: Share2, action: 'copyLink' },
    { label: '复制作品', icon: Copy, action: 'duplicate' },
    { label: '编辑标签', icon: Tags, action: 'tags' },
    { label: '移动到', icon: FolderInput, action: 'move' },
  ] as const;

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!tagEditorOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setAnchor({ button: event.currentTarget, focus: event.key === 'ArrowUp' ? 'last' : 'first' });
    }
  }

  function actionAvailable(action: CardMenuAction) {
    if (action === 'tags') {
      return canManage === true && Boolean(onEditTags);
    }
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
    if (action === 'tags') {
      onEditTags?.(trigger);
      return;
    }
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
          aria-expanded={anchor !== undefined || Boolean(tagEditorOpen)}
          aria-controls={anchor ? menuId : undefined}
          disabled={managementBlocked}
          onClick={(event) => {
            if (tagEditorOpen) {
              return;
            }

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
            const hideMove = action === 'move' && !onMove;
            const hideTags = action === 'tags' && !onEditTags;
            if (hideMove || hideTags) {
              return null;
            }
            if (work.kind !== 'board' && (action === 'copyLink' || action === 'duplicate')) {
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

function WorkbookPreview({ preview }: { readonly preview: CatalogWorkbookSummary['preview'] }) {
  return (
    <div className="studio-workbench-preview" aria-hidden="true">
      {preview ? (
        <div className="studio-workbench-workbook-sample">
          <div className="studio-workbench-workbook-sheet">{preview.sheetName}</div>
          <div className="studio-workbench-workbook-row" data-sheet-header="">
            {preview.columns.map((name, index) => (
              <span key={index}>{name}</span>
            ))}
          </div>
          {preview.rows.some(({ values }) => values.some(Boolean)) ? (
            preview.rows.map(({ values }, row) => (
              <div className="studio-workbench-workbook-row" key={row}>
                {values.map((value, column) => (
                  <span key={column}>{value}</span>
                ))}
              </div>
            ))
          ) : (
            <div className="studio-workbench-workbook-empty">暂无数据</div>
          )}
        </div>
      ) : (
        <Table2 size={36} strokeWidth={1.4} />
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
  if (work.kind === 'workbook') {
    return <WorkbookPreview preview={work.workbook.preview} />;
  }
  if (work.kind === 'document') {
    return (
      <div className="studio-workbench-preview" aria-hidden="true">
        <DocumentCover title={work.documentEntry.title} lines={work.documentEntry.preview?.lines} />
      </div>
    );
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

function TagPills({
  tags,
  onTagClick,
}: {
  readonly tags: readonly CatalogPurpose[];
  readonly onTagClick?: (tag: CatalogPurpose) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const overflowId = useId();
  const visibleTags = tags.slice(0, 2);
  const additionalTags = tags.slice(2);

  function renderTag(tag: CatalogPurpose) {
    const content = (
      <>
        <TagDot color={tag.color} />
        <span>{tag.name}</span>
      </>
    );

    return onTagClick ? (
      <button
        type="button"
        className="studio-workbench-tag-pill"
        aria-label={'按标签筛选：' + tag.name}
        title={tag.name}
        key={tag.purposeId}
        onClick={() => onTagClick(tag)}
      >
        {content}
      </button>
    ) : (
      <span className="studio-workbench-tag-pill" title={tag.name} key={tag.purposeId}>
        {content}
      </span>
    );
  }

  return (
    <div className="studio-workbench-card-tags">
      <div className="studio-workbench-card-tags-line" role="group" aria-label="作品标签">
        {visibleTags.map(renderTag)}
        {additionalTags.length > 0 && (
          <button
            type="button"
            className="studio-workbench-tag-pill studio-workbench-tag-overflow"
            aria-label={(expanded ? '收起' : '查看') + '另外 ' + additionalTags.length + ' 个标签'}
            aria-expanded={expanded}
            aria-controls={overflowId}
            onClick={() => setExpanded(!expanded)}
          >
            +{additionalTags.length}
          </button>
        )}
      </div>
      <div id={overflowId} className="studio-workbench-card-tags-extra" hidden={!expanded}>
        {expanded && additionalTags.map(renderTag)}
      </div>
    </div>
  );
}

const workOpenLabels = {
  board: '打开白板：',
  htmlPage: '打开 HTML 页面：',
  workbook: '打开表格工作簿：',
  document: '打开文档：',
};
export const workIcons = {
  board: Share2,
  htmlPage: FileCode2,
  workbook: Table2,
  document: FileText,
};

function WorkCardOpen({
  work,
  layout,
  onOpen,
  projectLabel,
  renderThumbnail,
  renderHtmlThumbnail,
  drag,
  title,
  details,
  previewAttempt,
}: Pick<
  WorkCardProps,
  'work' | 'layout' | 'onOpen' | 'projectLabel' | 'renderThumbnail' | 'renderHtmlThumbnail' | 'drag'
> & {
  readonly title: string;
  readonly details?: string;
  readonly previewAttempt: number;
}) {
  const label = workOpenLabels[work.kind] + title;
  const Icon = workIcons[work.kind];

  return (
    <button
      type="button"
      className="studio-workbench-card-open"
      aria-label={label}
      aria-description={projectLabel}
      draggable={drag !== undefined}
      onDragStart={drag?.onStart}
      onDragEnd={drag?.onEnd}
      onClick={onOpen}
    >
      {layout === 'grid' && (
        <WorkPreview
          key={previewAttempt}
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
          {details && <p>{details}</p>}
        </div>
      </div>
    </button>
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
  renderEditTags,
  onTagClick,
  projectLabel,
  renderThumbnail,
  renderHtmlThumbnail,
  drag,
}: WorkCardProps) {
  const [attempt, setAttempt] = useState(0);
  const [tagAnchor, setTagAnchor] = useState<HTMLButtonElement>();
  const { title, updatedAtMillis, purposes } = catalogWorkSummary(work);
  const time = relativeTime(updatedAtMillis);
  const tags = purposes?.filter((tag) => !tag.retired) ?? [];
  const hasTags = tags.length > 0;
  const details = [projectLabel, work.kind !== 'board' && catalogWorkLabels[work.kind], time]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      className="studio-workbench-card"
      data-work-kind={work.kind}
      data-dragging={drag?.active || undefined}
      data-project-details={Boolean(projectLabel) || undefined}
      data-has-tags={hasTags || undefined}
      data-tag-editor-open={Boolean(tagAnchor) || undefined}
    >
      <WorkCardOpen
        work={work}
        layout={layout}
        onOpen={onOpen}
        projectLabel={projectLabel}
        renderThumbnail={renderThumbnail}
        renderHtmlThumbnail={renderHtmlThumbnail}
        drag={drag}
        title={title}
        details={hasTags ? undefined : details}
        previewAttempt={attempt}
      />
      {hasTags && (
        <div className="studio-workbench-card-tag-footer">
          <TagPills tags={tags} onTagClick={onTagClick} />
          {details && <p title={details}>{details}</p>}
        </div>
      )}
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
        onEditTags={renderEditTags && setTagAnchor}
        tagEditorOpen={Boolean(tagAnchor)}
      />
      {tagAnchor && renderEditTags?.(tagAnchor, () => setTagAnchor(undefined))}
    </article>
  );
}
