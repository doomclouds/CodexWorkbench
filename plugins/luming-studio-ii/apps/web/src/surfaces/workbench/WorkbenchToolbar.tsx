import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
} from 'react';
import {
  Check,
  Clock3,
  FileCode2,
  FileText,
  Folder,
  Import,
  LayoutGrid,
  List,
  Loader2,
  Moon,
  Pin,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Table2,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { CatalogWork } from '../../data/catalog/index.js';
import { WorkbenchTagMenu, type WorkbenchTagOptions } from './WorkbenchFilters.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import type { WorkbenchPreferences } from './preferences.js';
import { workKindIcons } from './work.js';

export type WorkbenchScope = 'all' | 'recent' | 'pinned';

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
  readonly query: string;
  readonly searchExpansion?: WorkbenchSearchExpansion;
  readonly scope: WorkbenchScope;
  readonly foldersAvailable: boolean;
  readonly preferences: WorkbenchPreferences;
  readonly createBusy: boolean;
  readonly createBlocked: boolean;
  readonly onQueryChange: (query: string) => void;
  readonly onScopeChange: (scope: WorkbenchScope) => void;
  readonly onCreate: () => void;
  readonly onCreateHtml?: () => void;
  readonly onCreateBook?: () => void;
  readonly onCreateDoc?: () => void;
  readonly onImport?: () => void;
  readonly onUnassigned?: () => void;
  readonly onGlobal?: () => void;
  readonly unassignedOnly?: boolean;
  readonly workFormat?: {
    readonly kind?: CatalogWork['kind'];
    readonly onChange: (kind?: CatalogWork['kind']) => void;
  };
  readonly tagOptions?: WorkbenchTagOptions;
  readonly onOpenTrash?: () => void;
  readonly filterButton?: Ref<HTMLButtonElement>;
}

const scopeOptions = [
  { scope: 'all', label: '全部作品', icon: Folder },
  { scope: 'recent', label: '最近作品', icon: Clock3 },
  { scope: 'pinned', label: '已固定', icon: Pin },
] as const;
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
  query,
  searchExpansion,
  scope,
  foldersAvailable,
  preferences,
  createBusy,
  createBlocked,
  onQueryChange,
  onScopeChange,
  onCreate,
  onCreateHtml,
  onCreateBook,
  onCreateDoc,
  onImport,
  onOpenTrash,
  onUnassigned,
  onGlobal,
  unassignedOnly,
  workFormat,
  tagOptions,
  filterButton,
}: WorkbenchToolbarProps) {
  const { searchVisible, searchInput, setSearchOpen, expand } = useWorkbenchSearch(
    query,
    searchExpansion,
  );
  const [menu, setMenu] = useState<OpenMenu>();
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchGroup = useRef<HTMLDivElement>(null);
  const { layout, resolvedTheme } = preferences;
  const layoutAction = layout === 'grid' ? '切换为列表视图' : '切换为卡片视图';
  const themeAction = resolvedTheme === 'dark' ? '切换为明亮主题' : '切换为暗色主题';
  const defaultScope = foldersAvailable ? 'all' : 'recent';

  function closeMenu() {
    setMenu(undefined);
  }

  function finishMenuAction() {
    menu?.anchor.focus();
    closeMenu();
  }

  function switchMenu(event: MouseEvent<HTMLButtonElement>, kind: ToolbarMenu) {
    const anchor = event.currentTarget;
    setMenu((current) => (current?.kind === kind ? undefined : { kind, anchor }));
  }

  function openMenuFromKeyboard(event: KeyboardEvent<HTMLButtonElement>, kind: ToolbarMenu) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setMenu({ kind, anchor: event.currentTarget, keepTriggerFocus: kind === 'filter' });
    }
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
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleClearSearch();
    }
  }

  function handleSwitchLayout() {
    closeMenu();
    preferences.onLayoutChange(layout === 'grid' ? 'list' : 'grid');
  }

  function handleSwitchTheme() {
    closeMenu();
    preferences.onThemeChange(resolvedTheme === 'dark' ? 'light' : 'dark');
  }

  function chooseScope(next: WorkbenchScope) {
    onScopeChange(next);
    finishMenuAction();
  }

  function handleCreateBoard() {
    finishMenuAction();
    onCreate();
  }

  function handleCreateHtmlPage() {
    finishMenuAction();
    onCreateHtml?.();
  }

  function handleCreateWorkbook() {
    finishMenuAction();
    onCreateBook?.();
  }

  function handleCreateDocument() {
    closeMenu();
    onCreateDoc?.();
  }

  function handleImport() {
    onImport?.();
    finishMenuAction();
  }

  function handleOpenTrash() {
    finishMenuAction();
    onOpenTrash?.();
  }

  function handleGlobalSearch() {
    onGlobal?.();
    handleOpenSearch();
  }

  function renderFilterButton() {
    const scopeActive =
      unassignedOnly ||
      scope !== defaultScope ||
      Boolean(workFormat?.kind || tagOptions?.selected.length || tagOptions?.untaggedOnly);

    return (
      <button
        ref={filterButton}
        type="button"
        className="studio-workbench-icon-button"
        aria-label="筛选作品"
        title="筛选作品"
        aria-haspopup="menu"
        aria-expanded={menu?.kind === 'filter'}
        data-active={scopeActive || undefined}
        onClick={(event) => switchMenu(event, 'filter')}
        onKeyDown={(event) => openMenuFromKeyboard(event, 'filter')}
      >
        <SlidersHorizontal size={18} />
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
      format.onChange(kind);
      finishMenuAction();
    }

    return (
      <div role="group" aria-label="作品形式">
        <div className="studio-workbench-menu-rule" role="separator" />
        {formatOptions
          .filter((option) => option.kind !== 'workbook' || onCreateBook)
          .filter((option) => option.kind !== 'document' || onCreateDoc)
          .map(({ kind, label }) => {
            const checked = format.kind === kind;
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
        label="筛选作品"
        initialFocus={filter.keepTriggerFocus ? 'trigger' : undefined}
        toolbar
        onClose={closeMenu}
      >
        {scopeOptions.map(({ scope: candidate, label, icon: Icon }) => {
          if (candidate === 'all' && !foldersAvailable) {
            return null;
          }

          const checked = !unassignedOnly && scope === candidate;

          return (
            <button
              type="button"
              key={label}
              role="menuitemradio"
              aria-checked={checked}
              onClick={() => chooseScope(candidate)}
            >
              <Icon size={16} />
              <span>{label}</span>
              {checked && <Check size={14} />}
            </button>
          );
        })}
        {onGlobal && (
          <button type="button" role="menuitem" onClick={handleGlobalSearch}>
            <Folder size={16} />
            <span>全部项目</span>
          </button>
        )}
        {onUnassigned && (
          <button
            type="button"
            role="menuitemradio"
            aria-checked={Boolean(unassignedOnly)}
            onClick={() => {
              finishMenuAction();
              onUnassigned();
            }}
          >
            <Folder size={16} />
            未归入项目
          </button>
        )}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={false}
          title={onOpenTrash ? undefined : unsupported}
          disabled={!onOpenTrash}
          onClick={handleOpenTrash}
        >
          <Trash2 size={16} />
          <span>回收站</span>
        </button>
        {renderFormatOptions()}
        {tagOptions && <WorkbenchTagMenu options={tagOptions} />}
      </WorkbenchMenu>
    );
  }

  return (
    <div className="studio-workbench-controls" role="toolbar" aria-label="作品工具栏">
      <div
        ref={searchGroup}
        className="studio-workbench-search-group"
        role="search"
        aria-label="作品搜索"
        data-open={searchVisible}
      >
        <button
          ref={searchButton}
          type="button"
          className="studio-workbench-icon-button"
          aria-label="搜索作品"
          title="搜索作品"
          aria-expanded={searchVisible}
          onClick={handleOpenSearch}
        >
          <Search size={18} />
        </button>
        {searchVisible && (
          <div className="studio-workbench-search">
            <input
              ref={searchInput}
              aria-label="搜索作品名称"
              placeholder="搜索作品"
              value={query}
              onChange={(event) => onQueryChange(event.currentTarget.value)}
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
      {renderFilterButton()}
      <button
        type="button"
        className="studio-workbench-icon-button"
        aria-label={layoutAction}
        title={layoutAction}
        onClick={handleSwitchLayout}
      >
        {layout === 'grid' ? <List size={19} /> : <LayoutGrid size={18} />}
      </button>
      <button
        type="button"
        className="studio-workbench-icon-button"
        aria-label={themeAction}
        title={themeAction}
        onClick={handleSwitchTheme}
      >
        {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <button
        type="button"
        className="studio-workbench-icon-button"
        aria-label="新建作品"
        title="新建作品"
        aria-haspopup="menu"
        aria-expanded={menu?.kind === 'create'}
        disabled={createBlocked}
        onClick={(event) => switchMenu(event, 'create')}
        onKeyDown={(event) => openMenuFromKeyboard(event, 'create')}
      >
        {createBusy ? <Loader2 className="studio-workbench-spin" size={19} /> : <Plus size={21} />}
      </button>
      {menu?.kind === 'filter' && renderFilterMenu(menu)}
      {menu?.kind === 'create' && (
        <WorkbenchMenu anchor={menu.anchor} label="新建作品" onClose={closeMenu}>
          <button
            type="button"
            role="menuitem"
            data-work-kind="board"
            disabled={createBlocked}
            onClick={handleCreateBoard}
          >
            <Share2 className="studio-work-type-icon" size={16} aria-hidden="true" />
            <span>白板</span>
          </button>
          {onCreateHtml && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="htmlPage"
              disabled={createBlocked}
              onClick={handleCreateHtmlPage}
            >
              <FileCode2 className="studio-work-type-icon" size={16} aria-hidden="true" />
              <span>HTML 页面</span>
            </button>
          )}
          {onCreateBook && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="workbook"
              disabled={createBlocked}
              onClick={handleCreateWorkbook}
            >
              <Table2 className="studio-work-type-icon" size={16} aria-hidden="true" />
              <span>表格工作簿</span>
            </button>
          )}
          {onCreateDoc && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="document"
              disabled={createBlocked}
              onClick={handleCreateDocument}
            >
              <FileText className="studio-work-type-icon" size={16} aria-hidden="true" />
              <span>文档</span>
            </button>
          )}
          <div className="studio-workbench-menu-rule" role="separator" />
          <button
            type="button"
            role="menuitem"
            title={onImport ? undefined : unsupported}
            disabled={!onImport || createBlocked}
            onClick={handleImport}
          >
            <Import size={16} />
            <span>导入作品</span>
          </button>
        </WorkbenchMenu>
      )}
    </div>
  );
}
