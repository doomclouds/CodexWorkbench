import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  type ReactNode,
} from 'react';
import {
  Check,
  ChevronDown,
  Folder,
  House,
  Import,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Menu,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { CatalogDirectory, CatalogWork } from '../../data/catalog/index.js';
import { WorkbenchTagMenu, type WorkbenchFilters } from './WorkbenchFilters.js';
import { WorkbenchScrollArea } from './WorkbenchScrollArea.js';
import { NewWorkCards } from './WorkbenchCards.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import type { WorkbenchPreferences } from './preferences.js';
import { creationOptions, workKindIcons, type WorkCreators } from './work.js';

export type WorkbenchScope = 'all' | 'catalog' | 'recent' | 'pinned';

type ToolbarMenu = 'filter' | 'create';

interface OpenMenu {
  readonly kind: ToolbarMenu;
  readonly anchor: HTMLButtonElement;
  readonly keepTriggerFocus?: boolean;
}

export interface WorkbenchSearchExpansion {
  readonly expanded: boolean;
  readonly onExpandedChange: (expanded: boolean) => void;
}

interface WorkbenchToolbarProps {
  readonly heading: ReactNode;
  readonly conditions: ReactNode;
  readonly kinds: Readonly<Record<CatalogWork['kind'], boolean>>;
  readonly renderDirectory: (search: string, createButton: ReactNode) => ReactNode;
  readonly inSpace: boolean;
  readonly rangeControl?: ReactNode;
  readonly searchPlaceholder?: string;
  readonly onNewFolder?: (trigger: HTMLButtonElement) => void;
  readonly inFolder: boolean;
  readonly creationDisplay: { readonly featured: boolean; readonly compact: boolean };
  readonly children: ReactNode;
  readonly query: string;
  readonly searchExpansion?: WorkbenchSearchExpansion;
  readonly scope: WorkbenchScope;
  readonly foldersAvailable: boolean;
  readonly preferences: WorkbenchPreferences;
  readonly createBusy: boolean;
  readonly createBlocked: boolean;
  readonly onQueryChange: CatalogDirectory['setQuery'];
  readonly onScopeChange: (scope: WorkbenchScope) => void;
  readonly creators: WorkCreators;
  readonly onCreateBoard: WorkCreators['board'];
  readonly folderId?: string;
  readonly onImport?: () => void;
  readonly onGlobal?: () => void;
  readonly workFormat?: Pick<WorkbenchFilters, 'workKind' | 'setWorkKind'>;
  readonly tagOptions?: WorkbenchFilters;
  readonly onOpenTrash?: () => void;
  readonly filterButton: RefObject<HTMLButtonElement | null>;
}

const formatOptions = [
  { kind: undefined, label: '全部形式' },
  { kind: 'board', label: '仅白板' },
  { kind: 'htmlPage', label: '仅 HTML 页面' },
  { kind: 'workbook', label: '仅表格工作簿' },
  { kind: 'document', label: '仅文档' },
] as const;
const unsupported = '当前阶段暂不支持';

function useWorkbenchSearch(query: string, expansion: WorkbenchSearchExpansion | undefined) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = expansion?.expanded ?? localOpen;
  const setOpen = expansion?.onExpandedChange ?? setLocalOpen;
  const input = useRef<HTMLInputElement>(null);
  const focusOnOpen = useRef(false);

  useEffect(() => {
    if (open && focusOnOpen.current) {
      focusOnOpen.current = false;
      input.current?.focus();
    }
  }, [open]);

  function expand() {
    focusOnOpen.current = true;
    setOpen(true);
  }

  return { searchVisible: open || !!query, searchInput: input, setSearchOpen: setOpen, expand };
}

export function WorkbenchToolbar({
  heading,
  conditions,
  kinds,
  renderDirectory,
  inSpace,
  rangeControl,
  searchPlaceholder = '搜索作品',
  onNewFolder,
  inFolder,
  creationDisplay,
  children,
  query,
  searchExpansion,
  scope,
  foldersAvailable,
  preferences,
  createBusy,
  createBlocked,
  onQueryChange,
  onScopeChange,
  creators,
  onCreateBoard,
  folderId,
  onImport,
  onOpenTrash,
  onGlobal,
  workFormat,
  tagOptions,
  filterButton,
}: WorkbenchToolbarProps) {
  const { searchVisible, searchInput, setSearchOpen, expand } = useWorkbenchSearch(
    query,
    searchExpansion,
  );
  const [menu, setMenu] = useState<OpenMenu>();
  const [navigationOpen, setNavigationOpen] = useState(true);
  const [spaceQuery, setSpaceQuery] = useState('');
  const navigationId = useId();
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchGroup = useRef<HTMLDivElement>(null);
  const { layout, resolvedTheme } = preferences;
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    content.current?.classList.add('studio-workbench-view-enter');
  }, [scope, layout]);

  const home = scope === 'recent';
  const themeAction = resolvedTheme === 'dark' ? '切换为明亮主题' : '切换为暗色主题';
  const showFilters = Boolean(workFormat || tagOptions);

  function closeMenu() {
    setMenu(undefined);
  }

  function finishMenuAction() {
    menu?.anchor.focus();
    closeMenu();
  }

  function menuTrigger(kind: ToolbarMenu) {
    return {
      'aria-haspopup': 'menu' as const,
      'aria-expanded': menu?.kind === kind,
      onClick(event: MouseEvent<HTMLButtonElement>) {
        const anchor = event.currentTarget;
        setMenu((current) => (current?.kind === kind ? undefined : { kind, anchor }));
      },
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setMenu({ kind, anchor: event.currentTarget, keepTriggerFocus: kind === 'filter' });
        }
      },
    };
  }

  function handleOpenSearch() {
    closeMenu();
    if (searchVisible) {
      searchInput.current?.focus();
      return;
    }

    expand();
  }

  function handleSearchBlur(event: FocusEvent<HTMLInputElement>) {
    if (!query && !searchGroup.current?.contains(event.relatedTarget)) {
      setSearchOpen(false);
    }
  }

  function handleClearSearch() {
    onQueryChange('');
    setSearchOpen(false);
    searchButton.current?.focus();
  }

  function handleSearchKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      onQueryChange(event.currentTarget.value, 'confirmed');
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleClearSearch();
    }
  }

  function layoutButton(next: 'grid' | 'list') {
    const label = next === 'grid' ? '卡片视图' : '列表视图';
    const selected = next === layout;
    return (
      <button
        type="button"
        className="studio-workbench-icon-button"
        aria-label={selected ? label : '切换为' + label}
        aria-pressed={selected}
        title={label}
        onClick={() => {
          closeMenu();
          if (!selected) {
            preferences.onLayoutChange(next);
          }
        }}
      >
        {next === 'grid' ? <LayoutGrid size={18} /> : <List size={19} />}
      </button>
    );
  }

  function handleSwitchTheme() {
    closeMenu();
    preferences.onThemeChange(resolvedTheme === 'dark' ? 'light' : 'dark');
  }

  function handleImport() {
    onImport?.();
    finishMenuAction();
  }

  function handleGlobalSearch() {
    onGlobal?.();
    handleOpenSearch();
  }

  function renderFilterButton() {
    const scopeActive = Boolean(
      workFormat?.workKind || tagOptions?.tags.length || tagOptions?.untaggedOnly,
    );

    return (
      <button
        ref={filterButton}
        type="button"
        className="studio-workbench-icon-button studio-workbench-filter"
        aria-label="筛选作品"
        title="筛选作品"
        aria-description={scopeActive ? '已应用筛选条件' : undefined}
        {...menuTrigger('filter')}
        data-active={scopeActive || undefined}
      >
        <SlidersHorizontal size={16} />
        <span>筛选</span>
        <ChevronDown size={14} />
        {scopeActive && <span className="studio-workbench-filter-dot" />}
      </button>
    );
  }

  function renderFormatOptions() {
    if (!workFormat) {
      return null;
    }

    const format = workFormat;
    function chooseFormat(kind?: CatalogWork['kind']) {
      format.setWorkKind(kind);
      finishMenuAction();
    }

    return (
      <div role="group" aria-label="作品形式">
        <p className="studio-workbench-filter-group-title">作品类型</p>
        {formatOptions
          .filter((option) => !option.kind || kinds[option.kind])
          .map(({ kind, label }) => {
            const checked = format.workKind === kind;
            const Icon = kind ? workKindIcons[kind] : Folder;

            return (
              <button
                type="button"
                role="menuitemradio"
                data-work-kind={kind}
                aria-checked={checked}
                key={label}
                onClick={() => chooseFormat(kind)}
              >
                <Icon
                  className={kind ? 'studio-work-type-icon' : undefined}
                  size={16}
                  aria-hidden="true"
                />
                <span>{label}</span>
                {checked && <Check size={14} />}
              </button>
            );
          })}
      </div>
    );
  }

  function renderFilterMenu(filter: OpenMenu) {
    return (
      <WorkbenchMenu
        anchor={filter.anchor}
        align="start"
        label="筛选作品"
        initialFocus={filter.keepTriggerFocus ? 'trigger' : undefined}
        toolbar
        onClose={closeMenu}
      >
        {renderFormatOptions()}
        {tagOptions && <WorkbenchTagMenu options={tagOptions} />}
      </WorkbenchMenu>
    );
  }

  function renderSidebar() {
    const createButton = (
      <button
        type="button"
        className="studio-workbench-icon-button studio-workbench-new"
        aria-label="新建作品"
        title="新建作品"
        {...menuTrigger('create')}
        disabled={createBlocked}
      >
        {createBusy ? <Loader2 className="studio-workbench-spin" size={19} /> : <Plus size={21} />}
      </button>
    );
    const Brand = scope === 'pinned' ? 'span' : 'h1';
    return (
      <div className="studio-workbench-sidebar" data-space={inSpace || undefined}>
        {!inSpace && (
          <header className="studio-workbench-brand">
            <Brand>Luming Studio II</Brand>
            {createButton}
          </header>
        )}
        <div
          className="studio-workbench-nav"
          id={navigationId}
          data-expanded={navigationOpen || undefined}
        >
          {foldersAvailable && !inSpace && (
            <div className="studio-space-search">
              <Search size={16} aria-hidden="true" />
              <input
                aria-label="搜索空间"
                placeholder="搜索空间"
                value={spaceQuery}
                onChange={(event) => setSpaceQuery(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                    setSpaceQuery('');
                  }
                }}
              />
              {spaceQuery && (
                <button type="button" aria-label="清除空间搜索" onClick={() => setSpaceQuery('')}>
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          {renderDirectory(spaceQuery, createButton)}
        </div>
      </div>
    );
  }

  function renderRail() {
    return (
      <nav aria-label="工作台" className="studio-space-rail">
        <span className="studio-space-logo" aria-hidden="true">
          L
        </span>
        <button
          type="button"
          title="首页"
          aria-label="首页"
          aria-current={home ? 'page' : undefined}
          onClick={() => onScopeChange('recent')}
        >
          <House size={21} />
        </button>
        <button
          type="button"
          title="已固定"
          aria-label="查看已固定"
          aria-current={scope === 'pinned' ? 'page' : undefined}
          onClick={() => onScopeChange('pinned')}
        >
          <Star size={21} />
        </button>
        {foldersAvailable && (
          <button
            type="button"
            title="全部作品"
            aria-label="全部作品视图"
            aria-current={scope === 'all' || scope === 'catalog' ? 'page' : undefined}
            onClick={() => onScopeChange('catalog')}
          >
            <Layers size={21} />
          </button>
        )}
        <span className="studio-space-spacer" />
        {onOpenTrash && (
          <button type="button" title="回收站" aria-label="打开回收站" onClick={onOpenTrash}>
            <Trash2 size={19} />
          </button>
        )}
        <button
          type="button"
          aria-label={themeAction}
          title={themeAction}
          onClick={handleSwitchTheme}
        >
          {resolvedTheme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <button
          type="button"
          className="studio-space-menu"
          aria-expanded={navigationOpen}
          aria-controls={navigationId}
          aria-label="工作台导航"
          onClick={() => setNavigationOpen(!navigationOpen)}
        >
          <Menu size={18} />
        </button>
      </nav>
    );
  }

  function renderRange() {
    if (rangeControl || !onGlobal) {
      return rangeControl;
    }

    return (
      <button
        type="button"
        className="studio-workbench-global-search"
        onClick={handleGlobalSearch}
        aria-label="搜索全部作品"
        title="在所有作品中搜索"
      >
        搜索全部作品
      </button>
    );
  }

  function renderNewFolder(anchor: HTMLButtonElement) {
    return (
      onNewFolder && (
        <button
          type="button"
          role="menuitem"
          disabled={createBlocked}
          onClick={() => {
            finishMenuAction();
            onNewFolder(anchor);
          }}
        >
          <Folder size={16} /> 新建子文件夹
        </button>
      )
    );
  }

  const creation = scope !== 'pinned' && (
    <NewWorkCards
      creators={{ ...creators, board: onCreateBoard }}
      disabled={createBlocked}
      folderId={folderId}
      inFolder={inFolder}
      {...creationDisplay}
    />
  );

  return (
    <section
      className="studio-workbench-library"
      aria-label="全部作品"
      data-home={home || undefined}
    >
      {renderRail()}
      <WorkbenchScrollArea
        className="studio-workbench-directory-pane"
        label="目录区域"
        scrollbarLabel="目录滚动条"
      >
        {renderSidebar()}
      </WorkbenchScrollArea>
      <WorkbenchScrollArea
        className="studio-workbench-content-pane"
        scope={scope === 'all' ? 'library' : 'works'}
        label="当前文件夹作品"
        scrollbarLabel="当前文件夹滚动条"
      >
        <div
          ref={content}
          className="studio-workbench-content"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) {
              event.currentTarget.classList.remove('studio-workbench-view-enter');
            }
          }}
        >
          {home && <div className="studio-workbench-welcome">继续你的创作</div>}
          {home && creation}
          <header className="studio-workbench-header">
            {heading}
            <div className="studio-workbench-controls" role="toolbar" aria-label="作品工具栏">
              <div
                ref={searchGroup}
                className="studio-workbench-search-group"
                role="search"
                aria-label="作品搜索"
                data-open={searchVisible}
              >
                <button
                  ref={(node) => {
                    searchButton.current = node;
                    if (!showFilters) {
                      filterButton.current = node;
                    }
                  }}
                  type="button"
                  className="studio-workbench-icon-button"
                  aria-label="搜索作品"
                  title="搜索作品"
                  aria-expanded={searchVisible}
                  onClick={handleOpenSearch}
                >
                  <Search size={16} />
                  {!searchVisible && <span>{searchPlaceholder}</span>}
                </button>
                {searchVisible && (
                  <div className="studio-workbench-search">
                    <input
                      ref={searchInput}
                      aria-label="搜索作品名称"
                      placeholder={searchPlaceholder}
                      value={query}
                      onChange={({ currentTarget, nativeEvent }) => {
                        const pasted =
                          nativeEvent instanceof InputEvent &&
                          nativeEvent.inputType === 'insertFromPaste' &&
                          !nativeEvent.isComposing;
                        onQueryChange(currentTarget.value, pasted ? 'confirmed' : undefined);
                      }}
                      onBlur={handleSearchBlur}
                      onKeyDown={handleSearchKeys}
                    />
                    <button
                      type="button"
                      className="studio-workbench-icon-button"
                      aria-label={query ? '清除搜索' : '收起搜索'}
                      onClick={handleClearSearch}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}
              </div>

              {renderRange()}
              {showFilters && renderFilterButton()}
              <div className="studio-workbench-display">
                {layoutButton('grid')}
                {layoutButton('list')}
              </div>
            </div>
          </header>
          {conditions}
          {!home && creation}
          {children}
        </div>
      </WorkbenchScrollArea>
      {menu?.kind === 'filter' && renderFilterMenu(menu)}
      {menu?.kind === 'create' && (
        <WorkbenchMenu anchor={menu.anchor} label="新建作品" align="start" onClose={closeMenu}>
          {creationOptions(creators, folderId).map(({ kind, title, Icon, create }) => (
            <button
              type="button"
              key={kind}
              role="menuitem"
              data-work-kind={kind}
              disabled={createBlocked}
              onClick={() => {
                if (kind === 'document') {
                  closeMenu();
                } else {
                  finishMenuAction();
                }
                create();
              }}
            >
              <Icon className="studio-work-type-icon" size={16} aria-hidden="true" />
              <span>{title}</span>
            </button>
          ))}
          {renderNewFolder(menu.anchor)}
          <div className="studio-workbench-menu-rule" role="separator" />
          <button
            type="button"
            role="menuitem"
            title={onImport ? undefined : unsupported}
            aria-label="导入作品"
            aria-description="导入到未归入项目"
            disabled={!onImport || createBlocked}
            onClick={handleImport}
          >
            <Import size={16} />
            <span>导入作品（未归入项目）</span>
          </button>
        </WorkbenchMenu>
      )}
    </section>
  );
}
