import { catalogWorkLabels } from '../../data/catalog/index.js';
import { FileCode2, FileText, Share2, Table2, Trash2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CatalogThumbnailRequest, CatalogWorkItem } from '../../data/catalog/index.js';
import { Checkbox, DocumentCover } from '../../ui/base/index.js';
import type { RecycleTarget } from './recycle-bin-commands.js';
import { toRecycleTarget } from './recycle-bin-commands.js';
import type { RecycleBinPreferences } from './RecycleBinToolbar.js';
import {
  describeRecycleWork,
  RecycleRowActions,
  RecycleRowTime,
  recycleDate,
  recycleWorkTime,
} from './RecycleRows.js';

export type DeleteRecycleTargets = (
  targets: readonly RecycleTarget[],
  trigger: HTMLButtonElement,
) => void;
export type RenderRecycleThumbnail = (request: CatalogThumbnailRequest) => ReactNode;

interface RecycleSelectionProps {
  readonly visible: readonly RecycleTarget[];
  readonly selected: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onSelect: (targets: readonly RecycleTarget[], checked: boolean) => void;
  readonly onClear: () => void;
  readonly onDelete: (trigger: HTMLButtonElement) => void;
}

interface RecycleCardsProps {
  readonly works: readonly CatalogWorkItem[];
  readonly matchingDetails: ReadonlySet<string>;
  readonly selected: ReadonlySet<string>;
  readonly layout: RecycleBinPreferences['layout'];
  readonly busy: boolean;
  readonly onSelect: RecycleSelectionProps['onSelect'];
  readonly onRestore: (target: RecycleTarget) => void;
  readonly onDelete: DeleteRecycleTargets;
  readonly renderThumbnail?: RenderRecycleThumbnail;
}

interface RecycleCardProps extends Omit<
  RecycleCardsProps,
  'works' | 'matchingDetails' | 'selected'
> {
  readonly item: CatalogWorkItem;
  readonly target: RecycleTarget;
  readonly showId: boolean;
  readonly checked: boolean;
}

export function RecycleSelection({
  visible,
  selected,
  busy,
  onSelect,
  onClear,
  onDelete,
}: RecycleSelectionProps) {
  const visibleSelected = visible.filter(({ key }) => selected.has(key)).length;
  const allVisible = visible.length > 0 && visibleSelected === visible.length;

  return (
    <div className="studio-recycle-selection" role="group" aria-label="回收站选择">
      <Checkbox
        label="全选当前页"
        checked={allVisible}
        indeterminate={visibleSelected > 0 && !allVisible}
        disabled={busy || visible.length === 0}
        onCheckedChange={(checked) => onSelect(visible, checked)}
      />
      <span>{selected.size} 项已选</span>
      <button
        type="button"
        className="studio-recycle-icon"
        data-tone="danger"
        aria-label="永久删除所选作品"
        title="永久删除所选作品"
        disabled={busy || selected.size === 0}
        onClick={(event) => onDelete(event.currentTarget)}
      >
        <Trash2 size={17} />
      </button>
      {selected.size > 0 && (
        <button
          type="button"
          className="studio-recycle-icon"
          aria-label="清除选择"
          title="清除选择"
          disabled={busy}
          onClick={onClear}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

const workOpenLabels = {
  board: '打开白板：',
  htmlPage: '打开 HTML 页面：',
  workbook: '打开表格工作簿：',
  document: '打开文档：',
};
const workIcons = { board: Share2, htmlPage: FileCode2, workbook: Table2, document: FileText };

function RecyclePreview({
  item,
  renderThumbnail,
}: Pick<RecycleCardProps, 'item' | 'renderThumbnail'>) {
  if (item.kind === 'document') {
    return (
      <div className="studio-recycle-preview" aria-hidden="true">
        <DocumentCover title={item.documentEntry.title} lines={item.documentEntry.preview?.lines} />
      </div>
    );
  }

  if (item.kind !== 'board') {
    const Icon = workIcons[item.kind];
    return (
      <div className="studio-recycle-preview" aria-hidden="true">
        <Icon size={28} />
      </div>
    );
  }

  const { boardId, previewRevision } = item.board;

  return (
    <div className="studio-recycle-preview" aria-hidden="true">
      <div className="studio-recycle-preview-paper">
        <span />
        <span />
        <span />
      </div>
      <span>暂无预览</span>
      {previewRevision !== undefined &&
        renderThumbnail?.({ boardId, revision: previewRevision, trashed: true })}
    </div>
  );
}

function RecycleCard({
  item,
  target,
  showId,
  checked,
  layout,
  busy,
  onSelect,
  onRestore,
  onDelete,
  renderThumbnail,
}: RecycleCardProps) {
  const { title, projectName, canManage } = target;
  const openLabel = workOpenLabels[item.kind];
  const Icon = workIcons[item.kind];
  const date = recycleDate(target.trashedAtMillis);
  const when = date && recycleWorkTime(date);
  const locationSummary = projectName ? '所属项目：' + projectName + ' · 原路径未记录' : undefined;
  const description = describeRecycleWork(target, showId);

  return (
    <article
      className={
        layout === 'list' ? 'studio-recycle-card studio-recycle-list-row' : 'studio-recycle-card'
      }
      data-selected={checked || undefined}
      data-work-kind={item.kind}
    >
      <label className="studio-recycle-row-select">
        <input
          type="checkbox"
          aria-label={'选择作品：' + title}
          aria-description={description}
          checked={checked}
          disabled={busy || !canManage}
          onChange={(event) => onSelect([target], event.currentTarget.checked)}
        />
      </label>
      <button
        type="button"
        className="studio-recycle-card-open"
        aria-label={openLabel + title}
        disabled
      >
        {layout === 'grid' && (
          <RecyclePreview item={item} renderThumbnail={canManage ? renderThumbnail : undefined} />
        )}
        <div className="studio-recycle-card-details">
          <span className="studio-recycle-card-icon" aria-hidden="true">
            <Icon size={19} />
          </span>
          <div className="studio-recycle-card-copy">
            <h3 title={title}>{title}</h3>
            <p className="studio-recycle-card-context">
              {layout === 'grid' && item.kind !== 'board' && (
                <span>{catalogWorkLabels[item.kind]}</span>
              )}
              {projectName && <span title={projectName}>{projectName}</span>}
              {date && (
                <span>
                  移入时间 <time dateTime={date.toISOString()}>{when}</time>
                </span>
              )}
            </p>
            {showId && <p className="studio-recycle-card-identity">作品 ID：{target.id}</p>}
          </div>
        </div>
      </button>
      {layout === 'list' && (
        <>
          <span className="studio-recycle-list-location" title={locationSummary}>
            {projectName ? projectName + ' / …' : <span aria-label="原位置未记录">—</span>}
          </span>
          <RecycleRowTime date={date} label={when} />
        </>
      )}
      <RecycleRowActions
        name={title}
        restoreLabel={'恢复作品：' + title}
        purgeLabel={'永久删除作品：' + title}
        description={description}
        disabled={busy || !canManage}
        onRestore={() => onRestore(target)}
        onPurge={(trigger) => onDelete([target], trigger)}
      />
    </article>
  );
}

export function RecycleBinCards({
  works,
  matchingDetails,
  selected,
  layout,
  busy,
  onSelect,
  onRestore,
  onDelete,
  renderThumbnail,
}: RecycleCardsProps) {
  return (
    <div className="studio-recycle-cards" data-layout={layout}>
      {works.map((item) => {
        const target = toRecycleTarget(item);
        return (
          <RecycleCard
            key={target.key}
            item={item}
            target={target}
            showId={matchingDetails.has(target.key)}
            checked={selected.has(target.key)}
            layout={layout}
            busy={busy}
            onSelect={onSelect}
            onRestore={onRestore}
            onDelete={onDelete}
            renderThumbnail={renderThumbnail}
          />
        );
      })}
    </div>
  );
}
