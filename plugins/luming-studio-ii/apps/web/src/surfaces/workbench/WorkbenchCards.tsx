import { catalogWorkLabels, catalogWorkSummary } from '../../data/catalog/index.js';
import { memo, useId, useState, type DragEvent, type ReactNode } from 'react';
import {
  Copy,
  FileCode2,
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
import { WorkbenchMenu, useActionMenu } from './WorkbenchMenu.js';
import {
  creationOptions,
  editorPress,
  workKindIcons,
  type EditorModules,
  type WorkCreators,
} from './work.js';
import { TagDot } from './WorkbenchTags.js';
import type { WorkbenchLayout } from './preferences.js';

export type RenderWorkbenchThumbnail = (request: CatalogThumbnailRequest) => ReactNode;

export type RenderHtmlThumbnail = (request: { pageId: string; revision: bigint }) => ReactNode;

interface WorkCardProps {
  readonly editorModules?: EditorModules;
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

function CreationSketch({ kind }: { readonly kind: CatalogWork['kind'] }) {
  const sheet = 'var(--studio-ui-surface)';
  const muted = 'var(--studio-ui-muted)';
  const blue = 'var(--studio-ui-document-ink)';
  const green = 'var(--studio-ui-workbook-ink)';
  const violet = 'var(--studio-ui-html-ink)';
  return (
    <svg viewBox="0 0 160 100" fill="none" aria-hidden="true">
      {kind === 'board' && (
        <>
          <path
            d="M47 50h11m-4-3 4 3-4 3m34-3h6q7 0 7-7V34q0-7 7-7h6m-4-3 4 3-4 3M94 50q7 0 7 7v9q0 7 7 7h6m-4-3 4 3-4 3"
            stroke="var(--studio-ui-text)"
            strokeWidth="1.3"
          />
          <rect x="10" y="40" width="37" height="20" rx="4" fill={violet} opacity=".25" />
          <path d="M73 35l15 15-15 15-15-15z" fill="var(--studio-ui-board-ink)" opacity=".3" />
          <g fill="var(--studio-ui-danger)" opacity=".24">
            <rect x="115" y="17" width="35" height="20" rx="4" />
            <rect x="115" y="63" width="35" height="20" rx="4" />
          </g>
        </>
      )}
      {kind === 'document' && (
        <>
          <path d="M22 22h46" stroke={blue} strokeWidth="7" strokeLinecap="round" />
          <path
            d="M22 38h115M22 49h98M22 60h111M22 71h89M22 82h68"
            stroke={muted}
            strokeWidth="4"
            strokeLinecap="round"
            opacity=".34"
          />
        </>
      )}
      {kind === 'workbook' && (
        <>
          <rect x="12" y="18" width="135" height="12" fill={green} opacity=".32" />
          <path d="M12 30h21v52H12z" fill={green} opacity=".1" />
          <path
            d="M12 18h135v64H12zM12 30h135M12 43h135M12 56h135M12 69h135M33 18v64M54 18v64M75 18v64M96 18v64M117 18v64"
            stroke={muted}
            opacity=".24"
          />
          <rect
            x="98"
            y="38"
            width="53"
            height="46"
            rx="3"
            fill={sheet}
            stroke="var(--studio-ui-border)"
          />
          <path
            d="M109 75V61M119 75V52M129 75V57M139 75V45"
            stroke={green}
            opacity=".48"
            strokeWidth="6"
          />
        </>
      )}
      {kind === 'htmlPage' && (
        <>
          <rect x="9" y="10" width="142" height="80" rx="5" stroke="var(--studio-ui-border)" />
          <path d="M10 11h140v12H10z" fill={blue} opacity=".12" />
          <path d="M18 17h.1m6 0h.1m6 0h.1" stroke={blue} strokeWidth="4" strokeLinecap="round" />
          <rect x="18" y="32" width="64" height="49" rx="4" fill={violet} opacity=".26" />
          <circle cx="65" cy="45" r="6" fill={sheet} opacity=".65" />
          <path d="M22 76 44 48l14 18 8-8 12 18z" fill={sheet} opacity=".65" />
          <path
            d="M94 38h45M94 47h45M94 56h30"
            stroke={muted}
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".34"
          />
          <rect x="92" y="66" width="36" height="10" rx="5" fill={blue} />
        </>
      )}
    </svg>
  );
}

export function NewWorkCards({
  disabled,
  inFolder = false,
  featured = false,
  creators,
  folderId,
}: {
  readonly disabled: boolean;
  readonly inFolder?: boolean;
  readonly featured?: boolean;
  readonly creators: WorkCreators;
  readonly folderId?: string;
}) {
  const location = inFolder ? '在当前文件夹' : '';

  return (
    <section
      className="studio-workbench-create"
      aria-label="新建作品"
      data-featured={featured || undefined}
    >
      <h2>{featured ? '新建作品' : '新建'}</h2>
      <div className="studio-workbench-create-cards">
        {creationOptions(creators, folderId).map(({ kind, label, title, Icon, create }) => (
          <button
            key={kind}
            type="button"
            className="studio-workbench-create-card"
            data-work-kind={kind}
            aria-label={location + label}
            disabled={disabled}
            onClick={create}
          >
            <span className="studio-workbench-create-art">
              <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
              {featured && <CreationSketch kind={kind} />}
            </span>
            <span className="studio-workbench-create-label">{title}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const BoardPreview = memo(
  ({
    boardId,
    previewRevision,
    renderThumbnail,
  }: Pick<CatalogBoardSummary, 'boardId' | 'previewRevision'> & {
    readonly renderThumbnail?: RenderWorkbenchThumbnail;
  }) => (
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
  ),
);

const HtmlPreview = memo(
  ({
    pageId,
    revision,
    renderHtmlThumbnail,
  }: {
    readonly pageId: string;
    readonly revision?: bigint;
    readonly renderHtmlThumbnail?: RenderHtmlThumbnail;
  }) => (
    <div className="studio-workbench-preview studio-workbench-html-preview" aria-hidden="true">
      <FileCode2 size={36} strokeWidth={1.4} />
      {revision !== undefined && renderHtmlThumbnail?.({ pageId, revision })}
    </div>
  ),
);

type WorkCardMenuProps = Pick<
  WorkCardProps,
  'work' | 'managementBlocked' | 'onAction' | 'onDuplicate' | 'onCopyLink' | 'onMove'
> & {
  readonly onEditTags?: (trigger: HTMLButtonElement) => void;
  readonly tagEditorOpen?: boolean;
};

const menuIcon = <MoreHorizontal size={20} />;
const cardIcons = {
  board: <workKindIcons.board size={19} />,
  document: <workKindIcons.document size={19} />,
  htmlPage: <workKindIcons.htmlPage size={19} />,
  workbook: <workKindIcons.workbook size={19} />,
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
  const { title, pinned, canManage } = catalogWorkSummary(work);
  const { trigger, menu, item } = useActionMenu(managementBlocked, {
    editorOpen: tagEditorOpen,
    actionsEnabled: canManage === true,
  });
  const label = '管理作品：' + title;

  function manage(action: WorkbenchBoardAction) {
    return onAction && ((button: HTMLButtonElement) => onAction(action, button));
  }

  return (
    <div className="studio-workbench-card-actions">
      {pinned && <Pin size={15} className="studio-workbench-pin-mark" aria-label="已固定" />}
      {canManage !== false && (
        <button
          type="button"
          className="studio-workbench-icon-button"
          aria-label={label}
          {...trigger}
        >
          {menuIcon}
        </button>
      )}
      {menu && canManage !== false && (
        <WorkbenchMenu {...menu} label={label}>
          {item(pinned ? '取消固定' : '固定', Pin, manage('pin'))}
          {item('重命名', FileCode2, manage('rename'))}
          {work.kind === 'board' && item('复制链接', Share2, onCopyLink && (() => onCopyLink()))}
          {work.kind === 'board' && item('复制作品', Copy, onDuplicate)}
          {onEditTags && item('编辑标签', Tags, onEditTags)}
          {onMove && item('移动到', FolderInput, onMove)}
          <div className="studio-workbench-menu-rule" role="separator" />
          {item('移入回收站', Trash2, manage('trash'), true)}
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

const WorkPreview = memo(
  ({
    work,
    renderThumbnail,
    renderHtmlThumbnail,
  }: Pick<WorkCardProps, 'work' | 'renderThumbnail' | 'renderHtmlThumbnail'>) => {
    if (work.kind === 'board') {
      return (
        <BoardPreview
          boardId={work.board.boardId}
          previewRevision={work.board.previewRevision}
          renderThumbnail={renderThumbnail}
        />
      );
    }
    if (work.kind === 'workbook') {
      return <WorkbookPreview preview={work.workbook.preview} />;
    }
    if (work.kind === 'document') {
      return (
        <div className="studio-workbench-preview" aria-hidden="true">
          <DocumentCover
            title={work.documentEntry.title}
            lines={work.documentEntry.preview?.lines}
          />
        </div>
      );
    }

    return (
      <HtmlPreview
        pageId={work.page.pageId}
        revision={work.page.canManage ? work.page.headRevision : undefined}
        renderHtmlThumbnail={renderHtmlThumbnail}
      />
    );
  },
);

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

export function WorkListHeader({
  showProject,
  projectHeading = '所属项目',
}: {
  readonly showProject?: boolean;
  readonly projectHeading?: string;
}) {
  return (
    <div
      className="studio-workbench-list-heading"
      aria-hidden="true"
      data-project-details={showProject || undefined}
    >
      <span>名称</span>
      {showProject && <span>{projectHeading}</span>}
      <span>类型</span>
      <span>修改时间</span>
      <span className="studio-workbench-list-tag-heading">标签</span>
    </div>
  );
}

const WorkCardDetails = memo(
  ({
    layout,
    kind,
    title,
    projectLabel,
    time,
  }: Pick<WorkCardProps, 'layout' | 'projectLabel'> & {
    readonly kind: CatalogWork['kind'];
    readonly title: string;
    readonly time: string;
  }) => {
    const details = [projectLabel, kind !== 'board' && catalogWorkLabels[kind], time]
      .filter(Boolean)
      .join(' · ');

    return (
      <div className="studio-workbench-card-details">
        <span className="studio-workbench-card-icon">{cardIcons[kind]}</span>
        <div className="studio-workbench-card-copy">
          <h3 title={title}>{title}</h3>
          {layout === 'list' ? (
            <>
              {projectLabel && <p title={projectLabel}>{projectLabel}</p>}
              <p>{catalogWorkLabels[kind]}</p>
              <p>{time}</p>
            </>
          ) : (
            details && <p title={details}>{details}</p>
          )}
        </div>
      </div>
    );
  },
);

export function WorkCard(props: WorkCardProps) {
  const { work, layout, projectLabel, drag, renderHtmlThumbnail, renderEditTags, onTagClick } =
    props;
  const [attempt, setAttempt] = useState(0);
  const [tagAnchor, setTagAnchor] = useState<HTMLButtonElement>();
  const { title, updatedAtMillis, purposes } = catalogWorkSummary(work);
  const time = relativeTime(updatedAtMillis);
  const tags = purposes?.filter((tag) => !tag.retired) ?? [];
  const hasTags = tags.length > 0;

  function renderOpen() {
    const prefix = work.kind === 'htmlPage' ? '打开 ' : '打开';
    const label = prefix + catalogWorkLabels[work.kind] + '：' + title;

    return (
      <button
        type="button"
        className="studio-workbench-card-open"
        aria-label={label}
        aria-description={projectLabel}
        draggable={drag !== undefined}
        onDragStart={drag?.onStart}
        onDragEnd={drag?.onEnd}
        onPointerDown={editorPress(work, props.editorModules)}
        onClick={props.onOpen}
      >
        {layout === 'grid' && (
          <div className="studio-workbench-cover">
            <WorkPreview
              key={attempt}
              work={work}
              renderThumbnail={props.renderThumbnail}
              renderHtmlThumbnail={renderHtmlThumbnail}
            />
          </div>
        )}
        <WorkCardDetails
          layout={layout}
          kind={work.kind}
          title={title}
          projectLabel={projectLabel}
          time={time}
        />
      </button>
    );
  }

  return (
    <article
      className="studio-workbench-card"
      data-work-kind={work.kind}
      data-dragging={drag?.active || undefined}
      data-project-details={Boolean(projectLabel) || undefined}
      data-has-tags={hasTags || undefined}
      data-tag-editor-open={Boolean(tagAnchor) || undefined}
    >
      {renderOpen()}
      {hasTags && (
        <div className="studio-workbench-card-tag-footer">
          <TagPills tags={tags} onTagClick={onTagClick} />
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
        {...props}
        onEditTags={renderEditTags && setTagAnchor}
        tagEditorOpen={Boolean(tagAnchor)}
      />
      {tagAnchor && renderEditTags?.(tagAnchor, () => setTagAnchor(undefined))}
    </article>
  );
}
