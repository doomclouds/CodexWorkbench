import { catalogWorkLabels } from '../../data/catalog/index.js';
import { FileCode2, FileText, Share2, Table2, Trash2, X } from 'lucide-react';
import { memo, type ReactNode } from 'react';
import type { CatalogThumbnailRequest, CatalogWorkItem } from '../../data/catalog/index.js';
import { Checkbox, DocumentCover } from '../../ui/base/index.js';
import type { RecycleTarget } from './recycle-bin-commands.js';
import type { useRecycleBinActions } from './useRecycleBinActions.js';
import type { useRecycleBinDirectory } from './useRecycleBinDirectory.js';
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

type Actions = ReturnType<typeof useRecycleBinActions>;

interface RecycleCardsProps {
  readonly targets: ReturnType<typeof useRecycleBinDirectory>['targets'];
  readonly matchingDetails: ReadonlySet<string>;
  readonly actions: Actions;
  readonly layout: RecycleBinPreferences['layout'];
  readonly busy: boolean;
  readonly onDelete: DeleteRecycleTargets;
  readonly renderThumbnail?: RenderRecycleThumbnail;
}

export function RecycleSelection({
  actions,
  busy,
  onDelete,
}: Pick<RecycleCardsProps, 'actions' | 'busy' | 'onDelete'>) {
  const { visible, selected, selectedTargets, toggleSelection, clearSelection } = actions;
  const visibleSelected = selectedTargets.length;
  const allVisible = visible.length > 0 && visibleSelected === visible.length;

  return (
    <div className="studio-recycle-selection" role="group" aria-label="回收站选择">
      <Checkbox
        label="全选当前页"
        checked={allVisible}
        indeterminate={visibleSelected > 0 && !allVisible}
        disabled={busy || visible.length === 0}
        onCheckedChange={(checked) => toggleSelection(visible, checked)}
      />
      <span>已加载 {visible.length} 项作品</span>
      <span>{selected.size} 项已选</span>
      <button
        type="button"
        className="studio-recycle-icon"
        data-tone="danger"
        aria-label="永久删除所选作品"
        title="永久删除所选作品"
        disabled={busy || selected.size === 0}
        onClick={(event) => onDelete(selectedTargets, event.currentTarget)}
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
          onClick={clearSelection}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

const workIcons = { board: Share2, htmlPage: FileCode2, workbook: Table2, document: FileText };

const RecyclePreview = memo(
  ({
    item,
    renderThumbnail,
  }: {
    item: CatalogWorkItem;
    renderThumbnail?: RenderRecycleThumbnail;
  }) => {
    if (item.kind === 'document') {
      return (
        <DocumentCover title={item.documentEntry.title} lines={item.documentEntry.preview?.lines} />
      );
    }

    if (item.kind !== 'board') {
      const Icon = workIcons[item.kind];
      return <Icon size={28} />;
    }

    const { boardId, previewRevision } = item.board;

    return (
      <>
        <div className="studio-recycle-preview-paper">
          <span />
          <span />
          <span />
        </div>
        <span>暂无预览</span>
        {previewRevision !== undefined &&
          renderThumbnail?.({ boardId, revision: previewRevision, trashed: true })}
      </>
    );
  },
);

export function RecycleBinCards({
  targets,
  matchingDetails,
  actions,
  layout,
  busy,
  onDelete,
  renderThumbnail,
}: RecycleCardsProps) {
  function renderCard(target: RecycleCardsProps['targets'][number]) {
    const { item } = target;
    const showId = matchingDetails.has(target.key);
    const checked = actions.selected.has(target.key);
    const { title, projectName, canManage } = target;
    const prefix = item.kind === 'htmlPage' ? '打开 ' : '打开';
    const openLabel = prefix + catalogWorkLabels[item.kind] + '：';
    const Icon = workIcons[item.kind];
    const date = recycleDate(target.trashedAtMillis);
    const when = date && recycleWorkTime(date);
    const locationSummary = projectName
      ? '所属项目：' + projectName + ' · 原路径未记录'
      : undefined;
    const description = describeRecycleWork(target, showId);

    return (
      <article
        key={target.key}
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
            onChange={(event) => actions.toggleSelection([target], event.currentTarget.checked)}
          />
        </label>
        <button
          type="button"
          className="studio-recycle-card-open"
          aria-label={openLabel + title}
          disabled
        >
          {layout === 'grid' && (
            <div className="studio-recycle-preview" aria-hidden="true">
              <RecyclePreview
                item={item}
                renderThumbnail={canManage ? renderThumbnail : undefined}
              />
            </div>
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
          onRestore={() => actions.restore(target)}
          onPurge={(trigger) => onDelete([target], trigger)}
        />
      </article>
    );
  }

  return (
    <div className="studio-recycle-cards" data-layout={layout}>
      {targets.map(renderCard)}
    </div>
  );
}
