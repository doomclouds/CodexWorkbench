import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Share2,
} from 'lucide-react';
import type { CatalogFolder, CatalogWork } from '../../data/catalog/index.js';
import { NewWorkCards } from './WorkbenchCards.js';
import { FolderPageStatus, FolderPath } from './WorkbenchFolders.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import { useLibraryPage, workbenchLibraryName, type FolderLibrary } from './folder-library.js';
import type { WorkbenchLayout } from './preferences.js';
import type { WorkFolderDrag } from './useBoardFolderMove.js';
import { workKey } from './work.js';

export interface WorkbenchFolderNavigation {
  readonly selectedFolderId?: string;
  readonly expandedFolderIds: ReadonlySet<string | undefined>;
}

export const initialFolderNavigation: WorkbenchFolderNavigation = {
  expandedFolderIds: new Set([undefined]),
};

interface FolderTreeProps {
  readonly library: FolderLibrary;
  readonly navigation: WorkbenchFolderNavigation;
  readonly actions: FolderActions;
  readonly layout: WorkbenchLayout;
  readonly blocked: boolean;
  readonly drag: WorkFolderDrag;
  readonly renderWork: (work: CatalogWork, folderId?: string) => ReactNode;
}

interface FolderActions {
  readonly select: (folderId?: string, folderIdsToExpand?: readonly (string | undefined)[]) => void;
  readonly toggle: (folderId?: string) => void;
  readonly createBoard: (folderId?: string) => void;
  readonly createHtmlPage?: (folderId?: string) => void;
  readonly createFolder: (folderId: string | undefined, trigger: HTMLButtonElement) => void;
  readonly rename: (folder: CatalogFolder, trigger: HTMLButtonElement) => void;
}

type FolderMenuAnchor = { readonly button: HTMLButtonElement; readonly focus: 'first' | 'last' };

function FolderMenu({
  folder,
  name,
  actions,
  blocked,
}: Pick<FolderTreeProps, 'actions' | 'blocked'> & {
  readonly folder?: CatalogFolder;
  readonly name: string;
}) {
  const menuId = useId();
  const [anchor, setAnchor] = useState<FolderMenuAnchor>();
  const label = '管理文件夹：' + name;

  function closeMenu() {
    setAnchor(undefined);
  }

  function handleMenuKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setAnchor({
        button: event.currentTarget,
        focus: event.key === 'ArrowDown' ? 'first' : 'last',
      });
    }
  }

  function activate(action: (trigger: HTMLButtonElement) => void) {
    if (anchor && !blocked) {
      closeMenu();
      anchor.button.focus();
      action(anchor.button);
    }
  }

  return (
    <>
      <button
        type="button"
        className="studio-workbench-icon-button studio-workbench-directory-menu"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== undefined}
        aria-controls={anchor ? menuId : undefined}
        disabled={blocked}
        onClick={(event) => {
          const button = event.currentTarget;
          setAnchor((current) => (current ? undefined : { button, focus: 'first' }));
        }}
        onKeyDown={handleMenuKey}
      >
        <MoreHorizontal size={17} />
      </button>
      {anchor && (
        <WorkbenchMenu
          anchor={anchor.button}
          id={menuId}
          label={label}
          initialFocus={anchor.focus}
          onClose={closeMenu}
        >
          <button
            type="button"
            role="menuitem"
            disabled={blocked}
            onClick={() => activate(() => actions.createBoard(folder?.folderId))}
          >
            <Share2 size={16} />
            新建白板
          </button>
          {actions.createHtmlPage && (
            <button
              type="button"
              role="menuitem"
              disabled={blocked}
              onClick={() => activate(() => actions.createHtmlPage?.(folder?.folderId))}
            >
              <FileCode2 size={16} />
              新建 HTML 页面
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={blocked}
            onClick={() => activate((trigger) => actions.createFolder(folder?.folderId, trigger))}
          >
            <FolderPlus size={16} />
            新建子文件夹
          </button>
          {folder && (
            <button
              type="button"
              role="menuitem"
              disabled={blocked}
              onClick={() => activate((trigger) => actions.rename(folder, trigger))}
            >
              <Pencil size={16} />
              重命名
            </button>
          )}
        </WorkbenchMenu>
      )}
    </>
  );
}

function DirectoryRow({
  folder,
  tree,
  childrenId,
  showToggle,
  expanded,
}: {
  readonly folder?: CatalogFolder;
  readonly tree: FolderTreeProps;
  readonly childrenId: string;
  readonly showToggle: boolean;
  readonly expanded: boolean;
}) {
  const { navigation, actions, blocked, drag, layout } = tree;
  const folderId = folder?.folderId;
  const name = folder?.name ?? workbenchLibraryName;
  const selected = navigation.selectedFolderId === folderId;
  const target = drag.target !== undefined && drag.target.folderId === folderId;
  const Icon = expanded ? FolderOpen : Folder;
  const Caret = expanded ? ChevronDown : ChevronRight;
  const toggleLabel = (expanded ? '折叠文件夹：' : '展开文件夹：') + name;

  function handleFolderPress() {
    if (layout === 'grid') {
      actions.select(folderId);
    } else if (selected) {
      actions.toggle(folderId);
    } else {
      actions.select(folderId, [folderId]);
    }
  }

  return (
    <div
      className="studio-workbench-directory-row"
      data-selected={selected || undefined}
      onDragEnter={(event) => drag.over(event, folderId)}
      onDragOver={(event) => drag.over(event, folderId)}
      onDragLeave={(event) => drag.leave(event, folderId)}
      onDrop={(event) => drag.drop(event, folderId)}
    >
      {showToggle ? (
        <button
          type="button"
          className="studio-workbench-icon-button studio-workbench-directory-toggle"
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-expanded={expanded}
          aria-controls={expanded ? childrenId : undefined}
          onClick={() => actions.toggle(folderId)}
        >
          <Caret size={15} />
        </button>
      ) : (
        <span className="studio-workbench-directory-toggle-placeholder" aria-hidden="true" />
      )}
      <button
        type="button"
        className="studio-workbench-directory-open"
        aria-label={'打开文件夹：' + name}
        aria-current={selected ? 'page' : undefined}
        aria-expanded={layout === 'list' ? expanded : undefined}
        aria-controls={layout === 'list' && expanded ? childrenId : undefined}
        data-drop-target={target || undefined}
        title={name}
        onClick={handleFolderPress}
      >
        <Icon size={16} />
        <span>{name}</span>
      </button>
      {target && <span className="studio-workbench-directory-drop-label">移到此处</span>}
      <FolderMenu folder={folder} name={name} actions={actions} blocked={blocked} />
    </div>
  );
}

function FolderBranch({
  folder,
  tree,
  hasChildFolders,
}: {
  readonly folder?: CatalogFolder;
  readonly tree: FolderTreeProps;
  readonly hasChildFolders?: boolean;
}) {
  const { library, navigation, layout, renderWork } = tree;
  const folderId = folder?.folderId;
  const requestedExpansion = navigation.expandedFolderIds.has(folderId);
  const isGridRoot = layout === 'grid' && !folder;
  const canExpand = layout === 'list' || hasChildFolders === true;
  const contents = useLibraryPage(
    library,
    folderId,
    isGridRoot || (requestedExpansion && canExpand),
  );
  const childrenId = useId();
  const showPageStatus = layout === 'list' || navigation.selectedFolderId !== folderId;
  const items = contents.page?.items ?? [];
  const showToggle = isGridRoot ? items.some((item) => item.kind === 'folder') : canExpand;
  const expanded = requestedExpansion && (showToggle || (isGridRoot && !contents.page));
  const empty =
    contents.page !== undefined && items.length === 0 && contents.page.nextOffset === undefined;

  function renderWorkRow(work: CatalogWork) {
    return (
      <div
        className="studio-workbench-directory-board studio-workbench-cards-list"
        key={workKey(work)}
      >
        {renderWork(work, folderId)}
      </div>
    );
  }

  return (
    <div className="studio-workbench-directory-branch">
      <DirectoryRow
        folder={folder}
        tree={tree}
        childrenId={childrenId}
        showToggle={showToggle}
        expanded={showToggle && expanded}
      />
      {expanded && (
        <div id={childrenId} className="studio-workbench-directory-children">
          {items.map((item) => {
            if (item.kind === 'folder') {
              return (
                <FolderBranch
                  key={item.folder.folderId}
                  folder={item.folder}
                  tree={tree}
                  hasChildFolders={item.hasChildFolders}
                />
              );
            }

            return layout === 'list' ? renderWorkRow(item) : null;
          })}
          {empty && layout === 'list' && (
            <p className="studio-workbench-folder-message">此文件夹为空</p>
          )}
          {showPageStatus && (
            <FolderPageStatus
              contents={contents}
              onLoadMore={() => library.loadMore(folderId)}
              onRetry={() => library.retry(folderId)}
            />
          )}
        </div>
      )}
    </div>
  );
}

function FolderCards({ tree }: { readonly tree: FolderTreeProps }) {
  const { library, navigation, actions, blocked, drag, renderWork } = tree;
  const { selectedFolderId } = navigation;
  const contents = useLibraryPage(library, selectedFolderId);
  const { page } = contents;
  const path = page?.path ?? [];
  const section = useRef<HTMLElement>(null);
  const items = page?.items ?? [];
  const folders = items.filter((item) => item.kind === 'folder');
  const works = items.filter((item) => item.kind !== 'folder');
  const empty = page !== undefined && items.length === 0 && page.nextOffset === undefined;
  const inFolder = selectedFolderId !== undefined;

  function handleOpenFolder(folderId?: string) {
    const target = path.findIndex((folder) => folder.folderId === folderId);
    const ancestors = target === -1 ? path : path.slice(0, target);
    actions.select(
      folderId,
      folderId === undefined ? [] : [undefined, ...ancestors.map((folder) => folder.folderId)],
    );
  }

  return (
    <section
      ref={section}
      className="studio-workbench-folder-cards"
      aria-label="当前文件夹"
      tabIndex={-1}
    >
      <div className="studio-workbench-folder-header">
        <FolderPath
          label="文件夹路径"
          path={path}
          folderId={selectedFolderId}
          onOpen={handleOpenFolder}
        />
        <NewWorkCards
          disabled={blocked || (inFolder && !page)}
          inFolder={inFolder}
          onCreateBoard={() => actions.createBoard(selectedFolderId)}
          onCreateHtml={
            actions.createHtmlPage && (() => actions.createHtmlPage?.(selectedFolderId))
          }
        />
      </div>
      {folders.length > 0 && (
        <ul className="studio-workbench-child-folders" aria-label="子文件夹">
          {folders.map(({ folder }) => (
            <li
              key={folder.folderId}
              data-drop-target={drag.target?.folderId === folder.folderId || undefined}
              onDragEnter={(event) => drag.over(event, folder.folderId)}
              onDragOver={(event) => drag.over(event, folder.folderId)}
              onDragLeave={(event) => drag.leave(event, folder.folderId)}
              onDrop={(event) => drag.drop(event, folder.folderId)}
            >
              <button
                type="button"
                aria-label={'进入文件夹：' + folder.name}
                title={folder.name}
                onClick={() => {
                  section.current?.focus({ preventScroll: true });
                  handleOpenFolder(folder.folderId);
                }}
              >
                <Folder size={20} />
                <span>{folder.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {works.length > 0 && (
        <div className="studio-workbench-cards studio-workbench-cards-grid">
          {works.map((work) => renderWork(work, selectedFolderId))}
        </div>
      )}
      {empty && <p className="studio-workbench-folder-message">此文件夹为空</p>}
      <FolderPageStatus
        contents={contents}
        onLoadMore={() => library.loadMore(selectedFolderId)}
        onRetry={() => library.retry(selectedFolderId)}
      />
    </section>
  );
}

export function WorkbenchLibrary(tree: FolderTreeProps) {
  return (
    <section className="studio-workbench-library" data-layout={tree.layout} aria-label="全部作品">
      <nav className="studio-workbench-directory" aria-label={workbenchLibraryName + '目录'}>
        <FolderBranch tree={tree} />
      </nav>
      {tree.layout === 'grid' && <FolderCards tree={tree} />}
    </section>
  );
}
