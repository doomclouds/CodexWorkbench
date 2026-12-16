import { Check, Circle, CircleDot, Tag, X } from 'lucide-react';
import {
  catalogWorkLabels,
  type CatalogPurpose,
  type CatalogWork,
} from '../../data/catalog/index.js';
import { workKindIcons } from './work.js';
import { TagDot } from './WorkbenchTags.js';
import type { useWorkbenchFilters } from './useWorkbenchProject.js';

export type WorkbenchFilters = ReturnType<typeof useWorkbenchFilters>;

const matchOptions = [
  { match: 'all', label: '全部匹配' },
  { match: 'any', label: '任一匹配' },
] as const;

function tagLabel(tag: CatalogPurpose) {
  return tag.retired ? tag.name + '（已停用）' : tag.name;
}

export function WorkbenchTagMenu({ options }: { readonly options: WorkbenchFilters }) {
  const { availableTags: available, tags: selected, untaggedOnly, match } = options;

  return (
    <div role="group" aria-label="标签">
      <div className="studio-workbench-menu-rule" role="separator" />
      <p className="studio-workbench-filter-group-title">标签 · {options.scopeName}</p>
      {options.error ? (
        <>
          <p className="studio-workbench-filter-group-title" role="alert">
            {options.error}
          </p>
          <button type="button" role="menuitem" onClick={options.retry}>
            重试读取标签
          </button>
        </>
      ) : (
        !available && (
          <p className="studio-workbench-filter-group-title" role="status">
            正在读取标签
          </p>
        )
      )}
      {[...(available ?? []), ...selected.filter((tag) => tag.retired)].map((tag) => {
        const checked = selected.some((item) => item.purposeId === tag.purposeId);
        return (
          <button
            key={tag.purposeId}
            type="button"
            role="menuitemcheckbox"
            aria-checked={checked}
            onClick={() => options.toggleTag(tag)}
          >
            <Tag size={15} color={tag.color} />
            <span>{tagLabel(tag)}</span>
            {checked && <Check size={14} />}
          </button>
        );
      })}
      <button
        type="button"
        role="menuitemcheckbox"
        aria-checked={untaggedOnly}
        onClick={options.toggleUntagged}
      >
        <Tag size={15} />
        <span>无标签</span>
        {untaggedOnly && <Check size={14} />}
      </button>
      {selected.length > 1 && (
        <div className="studio-workbench-filter-match" role="group" aria-label="标签匹配方式">
          {matchOptions.map(({ match: choice, label }) => {
            const checked = match === choice;
            const Icon = checked ? CircleDot : Circle;
            return (
              <button
                key={choice}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => options.setMatch(choice)}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function WorkbenchFilterConditions({
  scopeName,
  projectWide,
  count,
  query,
  filters,
  restoreFocus,
}: {
  readonly scopeName?: string;
  readonly projectWide: boolean;
  readonly count?: number;
  readonly query: string;
  readonly filters: WorkbenchFilters;
  readonly restoreFocus: () => void;
}) {
  const { tags, workKind, match, untaggedOnly, removeTag, clearQuery, clearTags } = filters;
  const keyword = query.trim();
  if (!keyword && !filters.active) {
    return null;
  }

  function condition(
    label: string,
    value: string,
    remove: () => void,
    options?: { readonly tag?: CatalogPurpose; readonly kind?: CatalogWork['kind'] },
  ) {
    const Icon = options?.kind ? workKindIcons[options.kind] : undefined;

    return (
      <button
        key={options?.tag?.purposeId}
        type="button"
        data-work-kind={options?.kind}
        aria-label={label}
        title={label}
        onClick={() => {
          remove();
          restoreFocus();
        }}
      >
        {Icon && <Icon className="studio-work-type-icon" size={14} aria-hidden="true" />}
        {options?.tag && <TagDot color={options.tag.color} />}
        <span>{value}</span>
        <X size={12} />
      </button>
    );
  }

  return (
    <div className="studio-workbench-filter-conditions" role="group" aria-label="筛选条件">
      {scopeName && <span className="studio-workbench-filter-scope">范围：{scopeName}</span>}
      {projectWide && <span className="studio-workbench-filter-scope">含子目录</span>}
      {keyword && condition('清除关键词', keyword, clearQuery)}
      {workKind &&
        condition('移除作品形式', catalogWorkLabels[workKind], () => filters.setWorkKind(), {
          kind: workKind,
        })}
      {tags.length > 0 && (
        <span className="studio-space-tag-title">
          <Tag size={15} aria-hidden="true" />
          标签
        </span>
      )}
      {tags.map((tag) => {
        const label = tagLabel(tag);
        return condition('移除标签：' + label, label, () => removeTag(tag.purposeId), {
          tag,
        });
      })}
      {tags.length > 1 && (
        <span className="studio-workbench-filter-scope">
          {match === 'all' ? '全部匹配' : '任一匹配'}
        </span>
      )}
      {untaggedOnly && condition('移除无标签条件', '无标签', clearTags)}
      <button
        type="button"
        className="studio-workbench-clear-all"
        aria-label="清除全部条件"
        onClick={() => {
          filters.clearAll();
          restoreFocus();
        }}
      >
        清除
      </button>
      {count !== undefined && <span className="studio-space-count">{count} 件作品</span>}
    </div>
  );
}
