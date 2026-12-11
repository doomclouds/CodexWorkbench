import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileText,
  Table2,
  Folder,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Share2,
  Tags,
  Trash2,
} from 'lucide-react';
import type {
  CatalogFolder,
  CatalogFolderItem,
  CatalogProject,
  CatalogWork,
} from '../../data/catalog/index.js';
import { NewWorkCards } from './WorkbenchCards.js';
import { FolderPageStatus, FolderPath } from './WorkbenchFolders.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import { WorkbenchScrollArea } from './WorkbenchScrollArea.js';
import { useLibraryPage, workbenchLibraryName, type FolderLibrary } from './folder-library.js';
import type { WorkbenchLayout } from './preferences.js';
import type { WorkFolderDrag } from './useBoardFolderMove.js';
import { ambiguousProjectNames, projectDisplayName, workKey } from './work.js';

export interface WorkbenchFolderNavigation {
  readonly projectId?: string;
  readonly unassignedOnly?: boolean;
  readonly selectedFolderId?: string;
  readonly expandedFolderIds: ReadonlySet<string | undefined>;
}

export const initialFolderNavigation: WorkbenchFolderNavigation = {
  expandedFolderIds: new Set([undefined]),
};

interface FolderTreeProps {
  readonly currentProjectId?: string;
  readonly selectedProject?: CatalogProject;
  readonly projectWorks?: ReactNode;
  readonly filterActive?: boolean;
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
  readonly createWorkbook?: (folderId?: string) => void;
  readonly createDocument?: (folderId?: string) => void;
  readonly createFolder: (folderId: string | undefined, trigger: HTMLButtonElement) => void;
  readonly manageTags?: (projectId: string, trigger: HTMLButtonElement) => void;
  readonly deleteFolder?: (folder: CatalogFolder, trigger: HTMLButtonElement) => void;
  readonly rename: (folder: CatalogFolder, trigger: HTMLButtonElement) => void;
}

type FolderMenuAnchor = { readonly button: HTMLButtonElement; readonly focus: 'first' | 'last' };

function FolderMenu({
  folder,
  isProject,
  name,
  actions,
  blocked,
}: Pick<FolderTreeProps, 'actions' | 'blocked'> & {
  readonly folder?: CatalogFolder;
  readonly name: string;
  readonly isProject?: boolean;
}) {
  const menuId = useId();
  const [anchor, setAnchor] = useState<FolderMenuAnchor>();
  const label = (isProject ? '管理项目：' : '管理文件夹：') + name;
  const tagProjectId = isProject ? folder?.projectId : undefined;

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
            data-work-kind="board"
            disabled={blocked}
            onClick={() => activate(() => actions.createBoard(folder?.folderId))}
          >
            <Share2 className="studio-work-type-icon" size={16} aria-hidden="true" />
            新建白板
          </button>
          {actions.createHtmlPage && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="htmlPage"
              disabled={blocked}
              onClick={() => activate(() => actions.createHtmlPage?.(folder?.folderId))}
            >
              <FileCode2 className="studio-work-type-icon" size={16} aria-hidden="true" />
              新建 HTML 页面
            </button>
          )}
          {actions.createWorkbook && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="workbook"
              disabled={blocked}
              onClick={() => activate(() => actions.createWorkbook?.(folder?.folderId))}
            >
              <Table2 className="studio-work-type-icon" size={16} aria-hidden="true" />
              新建表格工作簿
            </button>
          )}
          {actions.createDocument && (
            <button
              type="button"
              role="menuitem"
              data-work-kind="document"
              disabled={blocked}
              onClick={() => activate(() => actions.createDocument?.(folder?.folderId))}
            >
              <FileText className="studio-work-type-icon" size={16} aria-hidden="true" />
              新建文档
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
          {tagProjectId && actions.manageTags && (
            <button
              type="button"
              role="menuitem"
              disabled={blocked}
              onClick={() => activate((trigger) => actions.manageTags?.(tagProjectId, trigger))}
            >
              <Tags size={16} />
              管理标签
            </button>
          )}
          {folder && !isProject && (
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
          {folder && !isProject && actions.deleteFolder && (
            <button
              type="button"
              role="menuitem"
              disabled={blocked}
              onClick={() => activate((trigger) => actions.deleteFolder?.(folder, trigger))}
            >
              <Trash2 size={16} />
              删除文件夹
            </button>
          )}
        </WorkbenchMenu>
      )}
    </>
  );
}

function DirectoryToggle({
  id,
  label,
  expanded,
  onToggle,
}: {
  readonly id: string;
  readonly label: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}) {
  const Caret = expanded ? ChevronDown : ChevronRight;

  return (
    <button
      type="button"
      className="studio-workbench-icon-button studio-workbench-directory-toggle"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      aria-controls={expanded ? id : undefined}
      onClick={onToggle}
    >
      <Caret size={15} />
    </button>
  );
}

function projectMark(tree: FolderTreeProps, folder: CatalogFolder | undefined) {
  if (!isProjectFolder(folder)) {
    return undefined;
  }

  const projectId = folder?.projectId;

  if (tree.currentProjectId === projectId) {
    return '当前项目';
  }

  return tree.navigation.projectId === projectId ? '所选项目' : undefined;
}

function isProjectFolder(folder?: CatalogFolder) {
  return folder?.projectId !== undefined && folder.folderId === folder.projectId;
}

function DirectoryRow({
  folder,
  displayName,
  tree,
  childrenId,
  showToggle,
  expanded,
  removed,
}: {
  readonly folder?: CatalogFolder;
  readonly displayName?: string;
  readonly tree: FolderTreeProps;
  readonly childrenId: string;
  readonly showToggle: boolean;
  readonly expanded: boolean;
  readonly removed?: boolean;
}) {
  const { navigation, actions, blocked, drag, layout } = tree;
  const folderId = folder?.folderId;
  const name = displayName ?? workbenchLibraryName;
  const selected = navigation.selectedFolderId === folderId;
  const target = drag.target !== undefined && drag.target.folderId === folderId;
  const isProject = isProjectFolder(folder);
  const FolderIcon = expanded ? FolderOpen : Folder;
  const Icon = isProject ? BriefcaseBusiness : FolderIcon;
  const directoryKind = isProject ? '项目' : '文件夹';
  const toggleLabel = (expanded ? '折叠' : '展开') + directoryKind + '：' + name;
  const marker = projectMark(tree, folder);

  function handleFolderPress() {
    if (layout === 'grid') {
      actions.select(folderId, isProject ? [folderId] : undefined);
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
        <DirectoryToggle
          id={childrenId}
          label={toggleLabel}
          expanded={expanded}
          onToggle={() => actions.toggle(folderId)}
        />
      ) : (
        <span className="studio-workbench-directory-toggle-placeholder" aria-hidden="true" />
      )}
      <button
        type="button"
        className="studio-workbench-directory-open"
        aria-label={'打开' + directoryKind + '：' + name}
        aria-current={selected ? 'page' : undefined}
        aria-expanded={layout === 'list' ? expanded : undefined}
        aria-controls={layout === 'list' && expanded ? childrenId : undefined}
        data-drop-target={target || undefined}
        title={name}
        onClick={handleFolderPress}
      >
        <Icon size={16} />
        <span>{name}</span>
        {marker && <small className="studio-workbench-project-mark">{marker}</small>}
      </button>
      {target && <span className="studio-workbench-directory-drop-label">移到此处</span>}
      <FolderMenu
        isProject={isProject}
        folder={folder}
        name={name}
        actions={actions}
        blocked={blocked || removed === true}
      />
    </div>
  );
}

function unlistedProject(
  project: CatalogProject | undefined,
  contents: ReturnType<typeof useLibraryPage>,
) {
  const found = contents.page?.items.some(
    (item) => item.kind === 'folder' && item.folder.folderId === project?.projectId,
  );

  return found ? undefined : project;
}

function FolderBranch({
  folder,
  tree,
  hasChildFolders,
  parentProjectId,
  ambiguousNames,
}: {
  readonly folder?: CatalogFolder;
  readonly tree: FolderTreeProps;
  readonly hasChildFolders?: boolean;
  readonly parentProjectId?: string;
  readonly ambiguousNames?: ReadonlySet<string>;
}) {
  const { library, navigation, layout } = tree;
  const folderId = folder?.folderId;
  const branchProjectId = folder?.projectId ?? parentProjectId;
  const requestedExpansion = navigation.expandedFolderIds.has(folderId);
  const isGridRoot = layout === 'grid' && !folder;
  const canExpand = layout === 'list' || hasChildFolders === true;
  const contents = useLibraryPage(
    library,
    folderId,
    isGridRoot || (requestedExpansion && canExpand),
  );
  const childrenId = useId();
  const items = contents.page?.items ?? [];
  const fallback = folder ? undefined : unlistedProject(tree.selectedProject, contents);
  const showToggle = isGridRoot
    ? Boolean(fallback || items.some((item) => item.kind === 'folder'))
    : canExpand;
  const expanded = requestedExpansion && (showToggle || (isGridRoot && !contents.page));

  return (
    <div className="studio-workbench-directory-branch">
      <DirectoryRow
        folder={folder}
        displayName={folder && projectDisplayName(folder.name, folder.projectId, ambiguousNames)}
        tree={tree}
        childrenId={childrenId}
        showToggle={showToggle}
        expanded={showToggle && expanded}
        removed={contents.removed}
      />
      {expanded && (
        <div id={childrenId} className="studio-workbench-directory-children">
          {fallback && (
            <FolderBranch
              folder={{
                folderId: fallback.projectId,
                name: fallback.name,
                projectId: fallback.projectId,
              }}
              tree={tree}
              hasChildFolders
              ambiguousNames={projectNames(items, fallback)}
            />
          )}
          <FolderBranchContents
            folderId={folderId}
            tree={tree}
            branchProjectId={branchProjectId}
            contents={contents}
            unlistedProject={fallback}
          />
        </div>
      )}
    </div>
  );
}

function projectNames(items: readonly CatalogFolderItem[], fallback?: CatalogProject) {
  const locations = items.flatMap((item) =>
    item.kind === 'folder' && isProjectFolder(item.folder)
      ? [{ projectId: item.folder.projectId, projectName: item.folder.name }]
      : [],
  );

  if (fallback) {
    locations.push({ projectId: fallback.projectId, projectName: fallback.name });
  }

  return ambiguousProjectNames(locations);
}

function FolderBranchContents({
  folderId,
  tree,
  branchProjectId,
  contents,
  unlistedProject,
}: {
  readonly folderId?: string;
  readonly tree: FolderTreeProps;
  readonly branchProjectId?: string;
  readonly contents: ReturnType<typeof useLibraryPage>;
  readonly unlistedProject?: CatalogProject;
}) {
  const { layout, library, navigation, renderWork } = tree;
  const { page } = contents;
  const projectSelected = navigation.projectId !== undefined;
  const projectOverview =
    projectSelected && (navigation.selectedFolderId === navigation.projectId || tree.filterActive);
  const selectedProjectRow = projectOverview && folderId === navigation.projectId;
  const showProjectOverview = layout === 'list' && !tree.filterActive && selectedProjectRow;
  const inSelectedScope = !projectSelected || branchProjectId === navigation.projectId;
  const showWorkRows = layout === 'list' && !projectOverview && inSelectedScope;
  const empty = page !== undefined && page.items.length === 0 && page.nextOffset === undefined;
  const showPageStatus = layout === 'list' || navigation.selectedFolderId !== folderId;
  const names = projectNames(page?.items ?? [], unlistedProject);

  return (
    <>
      {page?.items.map((item) => {
        if (item.kind === 'folder') {
          return (
            <FolderBranch
              key={item.folder.folderId}
              folder={item.folder}
              tree={tree}
              parentProjectId={branchProjectId}
              hasChildFolders={item.hasChildFolders}
              ambiguousNames={names}
            />
          );
        }

        return showWorkRows ? (
          <div
            className="studio-workbench-directory-board studio-workbench-cards-list"
            key={workKey(item)}
          >
            {renderWork(item, folderId)}
          </div>
        ) : null;
      })}
      {showProjectOverview && tree.projectWorks}
      {empty && showWorkRows && <p className="studio-workbench-folder-message">此文件夹为空</p>}
      {showPageStatus && (
        <FolderPageStatus
          contents={contents}
          onLoadMore={() => library.loadMore(folderId)}
          onRetry={() => library.retry(folderId)}
        />
      )}
    </>
  );
}

function FolderCreateCards({
  actions,
  blocked,
  folderId,
}: {
  readonly actions: FolderTreeProps['actions'];
  readonly blocked: boolean;
  readonly folderId?: string;
}) {
  const { createBoard, createHtmlPage, createWorkbook, createDocument } = actions;

  return (
    <NewWorkCards
      disabled={blocked}
      inFolder={folderId !== undefined}
      onCreateBoard={() => createBoard(folderId)}
      onCreateHtml={createHtmlPage && (() => createHtmlPage(folderId))}
      onCreateBook={createWorkbook && (() => createWorkbook(folderId))}
      onCreateDoc={createDocument && (() => createDocument(folderId))}
    />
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
  const names = projectNames(folders);
  const works = items.filter((item) => item.kind !== 'folder');
  const empty = page !== undefined && items.length === 0 && page.nextOffset === undefined;
  const inFolder = selectedFolderId !== undefined;
  const projectOverview =
    navigation.projectId !== undefined &&
    (selectedFolderId === navigation.projectId || tree.filterActive);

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
        <FolderCreateCards
          actions={actions}
          blocked={blocked || (inFolder && !page)}
          folderId={selectedFolderId}
        />
      </div>
      {folders.length > 0 && !tree.filterActive && (
        <ul className="studio-workbench-child-folders" aria-label="子文件夹">
          {folders.map(({ folder }) => {
            const name = projectDisplayName(folder.name, folder.projectId, names);
            return (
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
                  aria-label={(isProjectFolder(folder) ? '进入项目：' : '进入文件夹：') + name}
                  title={name}
                  onClick={() => {
                    section.current?.focus({ preventScroll: true });
                    handleOpenFolder(folder.folderId);
                  }}
                >
                  {isProjectFolder(folder) ? <BriefcaseBusiness size={20} /> : <Folder size={20} />}
                  <span>{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!contents.removed && projectOverview && tree.projectWorks}
      {!projectOverview && works.length > 0 && (
        <div className="studio-workbench-cards studio-workbench-cards-grid">
          {works.map((work) => renderWork(work, selectedFolderId))}
        </div>
      )}
      {empty && !projectOverview && <p className="studio-workbench-folder-message">此文件夹为空</p>}
      <FolderPageStatus
        contents={contents}
        onLoadMore={() => library.loadMore(selectedFolderId)}
        onRetry={() => library.retry(selectedFolderId)}
      />
    </section>
  );
}

export function WorkbenchLibrary(tree: FolderTreeProps) {
  const directory = (
    <nav className="studio-workbench-directory" aria-label={workbenchLibraryName + '目录'}>
      <FolderBranch tree={tree} />
    </nav>
  );

  return (
    <section className="studio-workbench-library" data-layout={tree.layout} aria-label="全部作品">
      {tree.layout === 'grid' ? (
        <>
          <WorkbenchScrollArea
            className="studio-workbench-directory-pane"
            label="目录区域"
            scrollbarLabel="目录滚动条"
          >
            {directory}
          </WorkbenchScrollArea>
          <WorkbenchScrollArea label="当前文件夹作品" scrollbarLabel="当前文件夹滚动条">
            <FolderCards tree={tree} />
          </WorkbenchScrollArea>
        </>
      ) : (
        <>
          {directory}
          {tree.filterActive && tree.projectWorks}
        </>
      )}
    </section>
  );
}
