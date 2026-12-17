import { memo, useId, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import {
  ArrowLeft,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Tags,
  Trash2,
} from 'lucide-react';
import {
  catalogWorkKey,
  catalogWorkSummary,
  catalogWorkLabels,
  type CatalogFolder,
  type CatalogFolderItem,
  type CatalogProject,
  type CatalogWork,
} from '../../data/catalog/index.js';
import { WorkListHeader } from './WorkbenchCards.js';
import { FolderPageStatus, FolderPath } from './WorkbenchFolders.js';
import { WorkbenchMenu, useActionMenu } from './WorkbenchMenu.js';
import { useLibraryPage, workbenchLibraryName, type FolderLibrary } from './folder-library.js';
import type { WorkbenchLayout } from './preferences.js';
import type { WorkFolderDrag } from './useBoardFolderMove.js';
import {
  ambiguousProjectNames,
  creationOptions,
  editorPress,
  projectDisplayName,
  workKindIcons,
  type EditorModules,
  type WorkCreators,
} from './work.js';
import './workbench-spaces.css';

export interface WorkbenchFolderNavigation {
  readonly projectId?: string;
  readonly unassignedOnly?: boolean;
  readonly selectedFolderId?: string;
  readonly expandedFolderIds: ReadonlySet<string | undefined>;
}

export const initialFolderNavigation: WorkbenchFolderNavigation = {
  expandedFolderIds: new Set<string | undefined>(),
};

export interface FolderTreeProps {
  readonly editorModules?: EditorModules;
  readonly currentProjectId?: string;
  readonly selectedProject?: CatalogProject;
  readonly active: boolean;
  readonly library: FolderLibrary;
  readonly navigation: WorkbenchFolderNavigation;
  readonly actions: FolderActions;
  readonly blocked: boolean;
  readonly drag: WorkFolderDrag;
  readonly onOpenWork: (work: CatalogWork) => void;
}

interface FolderActions {
  readonly select: (folderId?: string, folderIdsToExpand?: readonly (string | undefined)[]) => void;
  readonly toggle: (folderId?: string) => void;
  readonly creators: WorkCreators;
  readonly createFolder: (folderId: string | undefined, trigger: HTMLButtonElement) => void;
  readonly openUnassigned?: () => void;
  readonly manageTags?: (projectId: string, trigger: HTMLButtonElement) => void;
  readonly deleteFolder?: (folder: CatalogFolder, trigger: HTMLButtonElement) => void;
  readonly rename: (folder: CatalogFolder, trigger: HTMLButtonElement) => void;
}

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
  const { trigger, menu, activate, item } = useActionMenu(blocked);
  const label = (isProject ? '管理项目：' : '管理文件夹：') + name;
  const tagProjectId = isProject ? folder?.projectId : undefined;

  return (
    <>
      <button
        type="button"
        className="studio-workbench-icon-button studio-workbench-directory-menu"
        aria-label={label}
        title={label}
        {...trigger}
      >
        <MoreHorizontal size={17} />
      </button>
      {menu && (
        <WorkbenchMenu {...menu} label={label}>
          {creationOptions(actions.creators, folder?.folderId).map(
            ({ kind, label: text, Icon, create }) => (
              <button
                type="button"
                key={kind}
                role="menuitem"
                data-work-kind={kind}
                disabled={blocked}
                onClick={() => activate(create)}
              >
                <Icon className="studio-work-type-icon" size={16} aria-hidden="true" />
                {text}
              </button>
            ),
          )}
          {item('新建子文件夹', FolderPlus, (button) =>
            actions.createFolder(folder?.folderId, button),
          )}
          {tagProjectId &&
            actions.manageTags &&
            item('管理标签', Tags, (button) => actions.manageTags?.(tagProjectId, button))}
          {folder &&
            !isProject &&
            item('重命名', Pencil, (button) => actions.rename(folder, button))}
          {folder &&
            !isProject &&
            actions.deleteFolder &&
            item('删除文件夹', Trash2, (button) => actions.deleteFolder?.(folder, button))}
        </WorkbenchMenu>
      )}
    </>
  );
}

function isProjectFolder(folder?: CatalogFolder) {
  return folder?.projectId !== undefined && folder.folderId === folder.projectId;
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

function FolderWorks({
  items,
  tree,
}: {
  items: readonly CatalogFolderItem[];
  tree: FolderTreeProps;
}) {
  return items.map((work) => {
    if (work.kind === 'folder') {
      return null;
    }

    const { title } = catalogWorkSummary(work);
    const Icon = workKindIcons[work.kind];
    return (
      <button
        key={catalogWorkKey(work)}
        type="button"
        className="studio-workbench-directory-work"
        data-work-kind={work.kind}
        aria-label={'打开目录中的' + catalogWorkLabels[work.kind] + '：' + title}
        title={title}
        onPointerDown={editorPress(work, tree.editorModules)}
        onClick={() => tree.onOpenWork(work)}
      >
        <Icon size={16} className="studio-work-type-icon" aria-hidden="true" />
        <span>{title}</span>
      </button>
    );
  });
}

function DirectoryRow({
  folder,
  tree,
  childrenId,
  removed,
  selected,
}: {
  readonly folder?: CatalogFolder;
  readonly tree: FolderTreeProps;
  readonly childrenId: string;
  readonly removed?: boolean;
  readonly selected: boolean;
}) {
  const { navigation, actions, blocked, drag } = tree;
  const folderId = folder?.folderId;
  const expanded = navigation.expandedFolderIds.has(folderId);
  const name = folder?.name ?? workbenchLibraryName;
  const unassigned = !folder && actions.openUnassigned;
  const displayName = unassigned ? '未归入项目' : name;
  const target = drag.target !== undefined && drag.target.folderId === folderId;
  const Caret = expanded ? ChevronDown : ChevronRight;
  const toggleLabel = (expanded ? '折叠文件夹：' : '展开文件夹：') + name;
  const unassignedToggle = expanded ? '收起未归入项目' : '展开未归入项目';

  return (
    <div
      className="studio-workbench-directory-row"
      data-selected={selected || undefined}
      {...drag.destination(folderId)}
    >
      <button
        type="button"
        className="studio-workbench-icon-button studio-workbench-directory-toggle"
        aria-label={toggleLabel}
        title={unassigned ? unassignedToggle : toggleLabel}
        aria-expanded={expanded}
        aria-controls={expanded ? childrenId : undefined}
        onClick={() => actions.toggle(folderId)}
      >
        <Caret size={15} />
      </button>
      <button
        type="button"
        className="studio-workbench-directory-open"
        aria-label={unassigned ? '查看未归入项目' : '打开文件夹：' + name}
        aria-current={selected ? 'page' : undefined}
        data-drop-target={target || undefined}
        title={displayName}
        onClick={unassigned || (() => actions.select(folderId, [folderId]))}
      >
        <Folder size={16} />
        <span>{displayName}</span>
      </button>
      {target && <span className="studio-workbench-directory-drop-label">移到此处</span>}
      <FolderMenu
        folder={folder}
        name={name}
        actions={actions}
        blocked={blocked || removed === true}
      />
    </div>
  );
}

function ChildFolders({
  items,
  tree,
}: {
  items: readonly CatalogFolderItem[];
  tree: FolderTreeProps;
}) {
  return items.map((item) =>
    item.kind === 'folder' && !isProjectFolder(item.folder) ? (
      <FolderBranch key={item.folder.folderId} folder={item.folder} tree={tree} />
    ) : null,
  );
}

const FolderBranch = memo(({ folder, tree }: { folder: CatalogFolder; tree: FolderTreeProps }) => {
  const { library, navigation } = tree;
  const { folderId } = folder;
  const expanded = navigation.expandedFolderIds.has(folderId);
  const contents = useLibraryPage(library, folderId, expanded);
  const childrenId = useId();
  const { page } = contents;
  const items = page?.items ?? [];
  const empty = page && items.length === 0 && page.nextOffset === undefined;

  return (
    <div className="studio-workbench-directory-branch">
      <DirectoryRow
        folder={folder}
        tree={tree}
        childrenId={childrenId}
        removed={contents.removed}
        selected={tree.active && navigation.selectedFolderId === folderId}
      />
      {expanded && (
        <div id={childrenId} className="studio-workbench-directory-children">
          <ChildFolders items={items} tree={tree} />
          <FolderWorks items={items} tree={tree} />
          {empty && <p className="studio-workbench-folder-message">此文件夹为空</p>}
          <FolderPageStatus
            contents={contents}
            library={library}
            folderId={folderId}
            moreLabel="加载更多目录项"
          />
        </div>
      )}
    </div>
  );
});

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

function SpaceRow({
  tree,
  folder,
  label,
  current,
  buttonRef,
  onOpen,
}: {
  tree: FolderTreeProps;
  folder: CatalogFolder;
  label: string;
  current?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onOpen: () => void;
}) {
  const { folderId, name } = folder;
  const target = tree.drag.target?.folderId === folderId;
  const selected = current && tree.active && tree.navigation.selectedFolderId === folderId;
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? '·';
  const hue = (initial.codePointAt(0) ?? 0) % 5;
  return (
    <div
      className="studio-workbench-directory-row studio-spaces-project"
      data-selected={selected || undefined}
      data-current={current || undefined}
      {...tree.drag.destination(folderId)}
    >
      <button
        type="button"
        ref={buttonRef}
        className="studio-workbench-directory-open"
        aria-label={'打开项目：' + label}
        aria-current={selected ? 'page' : undefined}
        data-drop-target={target || undefined}
        title={tree.currentProjectId === folderId ? label + ' · 当前项目' : label}
        onClick={onOpen}
      >
        <span className="studio-spaces-mark" data-hue={hue} aria-hidden="true">
          {initial}
        </span>
        <span>{label}</span>
        {!current && <ChevronRight size={16} aria-hidden="true" />}
      </button>
      {target && <span className="studio-workbench-directory-drop-label">移到此处</span>}
      <FolderMenu
        isProject
        folder={folder}
        name={label}
        actions={tree.actions}
        blocked={tree.blocked}
      />
    </div>
  );
}

function SpaceContents({
  tree,
  projectId,
  createButton,
}: {
  tree: FolderTreeProps;
  projectId: string;
  createButton: ReactNode;
}) {
  const { library } = tree;
  const contents = useLibraryPage(library, projectId);
  const items = contents.page?.items ?? [];
  const works = items.filter((item) => item.kind !== 'folder');
  return (
    <>
      <div className="studio-spaces-heading">空间目录{createButton}</div>
      <div className="studio-spaces-folders">
        <ChildFolders items={items} tree={tree} />
        {contents.page &&
          !items.some((item) => item.kind === 'folder') &&
          contents.page.nextOffset === undefined && (
            <p className="studio-workbench-folder-message">暂无文件夹</p>
          )}
      </div>
      {works.length > 0 && (
        <div className="studio-spaces-direct">
          <div className="studio-spaces-heading">项目直属作品</div>
          <FolderWorks items={works} tree={tree} />
        </div>
      )}
      <FolderPageStatus
        contents={contents}
        library={library}
        folderId={projectId}
        moreLabel="加载更多目录项"
      />
    </>
  );
}

interface DirectoryProps {
  readonly tree: FolderTreeProps;
  readonly search: string;
  readonly onBack: () => void;
  readonly inSpace: boolean;
  readonly onShowAll: () => void;
  readonly allActive: boolean;
  readonly createButton: ReactNode;
}

function RootDirectory({
  tree,
  allActive,
  contents,
}: Pick<DirectoryProps, 'tree' | 'allActive'> & { contents: ReturnType<typeof useLibraryPage> }) {
  const id = useId();
  const items = contents.page?.items ?? [];
  const expanded = tree.navigation.expandedFolderIds.has(undefined);
  return (
    <>
      <DirectoryRow
        tree={tree}
        childrenId={id}
        selected={Boolean(
          tree.navigation.unassignedOnly ||
          (tree.active && !allActive && !tree.navigation.selectedFolderId),
        )}
      />
      {expanded && (
        <div id={id} className="studio-spaces-root-children studio-workbench-directory-children">
          <ChildFolders items={items} tree={tree} />
          <FolderWorks items={items} tree={tree} />
        </div>
      )}
    </>
  );
}

export function WorkbenchDirectory({
  tree,
  search,
  onBack,
  inSpace,
  onShowAll,
  allActive,
  createButton,
}: DirectoryProps) {
  const { library, navigation } = tree;
  const contents = useLibraryPage(library, undefined);
  const items = contents.page?.items ?? [];
  const fallback = unlistedProject(tree.selectedProject, contents);
  const projects = items.flatMap((item) =>
    item.kind === 'folder' && isProjectFolder(item.folder) ? [item.folder] : [],
  );

  if (fallback) {
    projects.unshift({
      folderId: fallback.projectId,
      name: fallback.name,
      projectId: fallback.projectId,
    });
  }

  const names = projectNames(items, fallback);
  const label = (folder: CatalogFolder) => projectDisplayName(folder.name, folder.projectId, names);
  const currentId = inSpace ? navigation.projectId : undefined;
  const activeProject = projects.find((item) => item.folderId === currentId);
  const previous = useRef(currentId);
  const all = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const entries = useRef(new Map<string, HTMLButtonElement>());
  useLayoutEffect(() => {
    if (previous.current !== currentId) {
      if (currentId) {
        back.current?.focus();
      } else if (previous.current) {
        (entries.current.get(previous.current) ?? all.current)?.focus();
      }
      previous.current = currentId;
    }
  }, [currentId]);

  const needle = search.trim().toLocaleLowerCase();
  const filtered = projects.filter((folder) => label(folder).toLocaleLowerCase().includes(needle));
  return (
    <nav
      className="studio-workbench-directory studio-spaces"
      aria-label={workbenchLibraryName + '目录'}
    >
      {currentId ? (
        <>
          <button
            ref={back}
            type="button"
            className="studio-workbench-nav-link studio-spaces-back"
            onClick={onBack}
          >
            <ArrowLeft size={18} />
            所有空间
          </button>
          {activeProject && (
            <SpaceRow
              tree={tree}
              folder={activeProject}
              label={label(activeProject)}
              current
              onOpen={() => tree.actions.select(currentId, [currentId])}
            />
          )}
          <SpaceContents tree={tree} projectId={currentId} createButton={createButton} />
        </>
      ) : (
        <>
          <button
            ref={all}
            type="button"
            className="studio-workbench-nav-link studio-spaces-all"
            aria-current={allActive ? 'page' : undefined}
            onClick={onShowAll}
          >
            <LayoutGrid size={18} />
            全部作品
          </button>
          {(projects.length > 0 || needle) && <div className="studio-spaces-heading">项目空间</div>}
          {filtered.map((project) => (
            <SpaceRow
              key={project.folderId}
              tree={tree}
              folder={project}
              label={label(project)}
              buttonRef={(button) => {
                if (button) {
                  entries.current.set(project.folderId, button);
                } else {
                  entries.current.delete(project.folderId);
                }
              }}
              onOpen={() => tree.actions.select(project.folderId, [project.folderId])}
            />
          ))}
          {!filtered.length && contents.page && needle && (
            <p className="studio-workbench-folder-message">
              {contents.page.nextOffset === undefined
                ? '没有找到匹配的空间'
                : '已加载的空间中没有匹配项'}
            </p>
          )}
          {!needle && (
            <div className="studio-spaces-locations">
              <RootDirectory tree={tree} allActive={allActive} contents={contents} />
            </div>
          )}
          <FolderPageStatus
            contents={contents}
            library={library}
            folderId={undefined}
            moreLabel="加载更多目录项"
          />
        </>
      )}
    </nav>
  );
}

function openFolder(tree: FolderTreeProps, folderId?: string) {
  const path = tree.library.getPage(tree.navigation.selectedFolderId).page?.path ?? [];
  const target = path.findIndex((folder) => folder.folderId === folderId);
  const ancestors = target === -1 ? path : path.slice(0, target);
  tree.actions.select(
    folderId,
    folderId === undefined
      ? []
      : [
          ...(tree.navigation.projectId ? [] : [undefined]),
          ...ancestors.map((folder) => folder.folderId),
          folderId,
        ],
  );
}

export function WorkbenchPath({ tree }: { readonly tree: FolderTreeProps }) {
  const { projectId, selectedFolderId } = tree.navigation;
  const contents = useLibraryPage(tree.library, selectedFolderId, false);
  const path =
    contents.page?.path ??
    (selectedFolderId ? tree.library.knownPath(selectedFolderId) : undefined) ??
    [];

  if (projectId && selectedFolderId) {
    const current =
      path.at(-1)?.name ??
      (selectedFolderId === projectId ? tree.selectedProject?.name : undefined);

    return (
      <div className="studio-spaces-path">
        {projectId !== selectedFolderId && path.length > 0 && (
          <FolderPath
            label="文件夹路径"
            path={path}
            rootFolderId={projectId}
            folderId={selectedFolderId}
            onOpen={(id) => openFolder(tree, id)}
          />
        )}
        <h1 title={current}>{current ?? '正在加载…'}</h1>
      </div>
    );
  }
  return (
    <FolderPath
      label="文件夹路径"
      path={contents.page?.path ?? []}
      folderId={selectedFolderId}
      onOpen={(id) => openFolder(tree, id)}
    />
  );
}

export function FolderCards({
  tree,
  layout,
  renderWork,
  filteredWorks,
}: {
  readonly tree: FolderTreeProps;
  readonly layout: WorkbenchLayout;
  readonly renderWork: (work: CatalogWork, folderId?: string) => ReactNode;
  readonly filteredWorks: ReactNode;
}) {
  const { library, navigation, drag } = tree;
  const { selectedFolderId } = navigation;
  const contents = useLibraryPage(library, selectedFolderId);
  const { page } = contents;
  const section = useRef<HTMLElement>(null);
  const items = page?.items ?? [];
  const folders = items
    .filter((item) => item.kind === 'folder')
    .filter(({ folder }) => !navigation.unassignedOnly || !isProjectFolder(folder));
  const names = projectNames(folders);
  const works = items.filter((item) => item.kind !== 'folder');
  const empty =
    page !== undefined && folders.length + works.length === 0 && page.nextOffset === undefined;
  const browsingFolder = filteredWorks === undefined;

  return (
    <section
      ref={section}
      className="studio-workbench-folder-cards"
      aria-label="当前文件夹"
      tabIndex={-1}
    >
      {folders.length > 0 && browsingFolder && (
        <ul className="studio-workbench-child-folders" aria-label="子文件夹">
          {folders.map(({ folder }) => {
            const name = projectDisplayName(folder.name, folder.projectId, names);
            return (
              <li
                key={folder.folderId}
                data-drop-target={drag.target?.folderId === folder.folderId || undefined}
                {...drag.destination(folder.folderId)}
              >
                <button
                  type="button"
                  aria-label={(isProjectFolder(folder) ? '进入项目：' : '进入文件夹：') + name}
                  title={name}
                  onClick={() => {
                    section.current?.focus({ preventScroll: true });
                    openFolder(tree, folder.folderId);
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
      {!contents.removed && filteredWorks}
      {filteredWorks === undefined && works.length > 0 && (
        <div className={'studio-workbench-cards studio-workbench-cards-' + layout}>
          {layout === 'list' && <WorkListHeader />}
          {works.map((work) => renderWork(work, selectedFolderId))}
        </div>
      )}
      {empty && filteredWorks === undefined && (
        <p className="studio-workbench-folder-message">此文件夹为空</p>
      )}
      {(browsingFolder || contents.error) && (
        <FolderPageStatus contents={contents} library={library} folderId={selectedFolderId} />
      )}
    </section>
  );
}
