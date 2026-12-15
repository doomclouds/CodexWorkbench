import { FolderDeleteDialog, FolderDeleteNotice } from './FolderDeleteDialog.js';
import type { FolderDeleteResult } from '../../data/catalog/index.js';
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
} from 'react';
import { AlertCircle, ArrowLeft, LayoutGrid, Loader2, Plus } from 'lucide-react';
import {
  createCatalogDirectory,
  type BoardCatalogService,
  type CatalogBoardSummary,
  type CatalogDirectory,
  type CatalogFolder,
  catalogWorkId,
  catalogWorkKey,
  catalogWorkSummary,
  catalogWorkLabels,
  type CatalogManagementService,
  type CatalogPurpose,
  type CatalogWork,
} from '../../data/catalog/index.js';
import { Button } from '../../ui/base/index.js';
import {
  WorkCard,
  NewWorkCards,
  type RenderWorkbenchThumbnail,
  type RenderHtmlThumbnail,
  type WorkbenchBoardAction,
} from './WorkbenchCards.js';
import { WorkbenchFilterConditions } from './WorkbenchFilters.js';
import { FolderNameDialog, MoveWorkDialog } from './WorkbenchFolders.js';
import {
  WorkbenchLibrary,
  initialFolderNavigation,
  type WorkbenchFolderNavigation,
} from './WorkbenchLibrary.js';
import {
  ActionNotice,
  type BoardCreation,
  CommandStatus,
  RenameWorkDialog,
} from './WorkbenchManagement.js';
import { EditWorkTags, ProjectTags, type TagDialogTarget } from './WorkbenchTags.js';
import { WorkbenchScrollArea } from './WorkbenchScrollArea.js';
import {
  WorkbenchToolbar,
  type WorkbenchScope,
  type WorkbenchSearchExpansion,
} from './WorkbenchToolbar.js';
import { createFolderLibrary, useLibraryPage, type FolderLibrary } from './folder-library.js';
import type { WorkbenchPreferences } from './preferences.js';
import { useBoardFolderMove, useWorkFolderDrag } from './useBoardFolderMove.js';
import { useBoardManagement } from './useBoardManagement.js';
import { useCopyBoardLink, type CopyBoardLink } from './useCopyBoardLink.js';
import {
  useWorkbenchWorkActions,
  type NamedCreation,
  type WorkActionsOptions,
} from './useWorkbenchWorkActions.js';
import { shareProjectReads, useWorkbenchFilters } from './useWorkbenchProject.js';
import { ambiguousProjectNames, projectDisplayName } from './work.js';
import './workbench.css';

interface WorkbenchArchiveImport {
  readonly busy: boolean;
  readonly catalogRefresh: number;
  readonly onFile: (file: File) => void;
}

export interface WorkbenchSurfaceProps extends WorkActionsOptions {
  readonly currentProjectId?: string;
  readonly catalog: BoardCatalogService;
  readonly directory?: CatalogDirectory;
  readonly onOpenBoard: (boardId: string) => void;
  readonly onOpenHtmlPage?: (pageId: string) => void;
  readonly onOpenWorkbook?: (workbookId: string) => void;
  readonly onOpenDocument?: (documentId: string) => void;
  readonly creation: BoardCreation;
  readonly preferences: WorkbenchPreferences;
  readonly searchExpansion?: WorkbenchSearchExpansion;
  readonly folderNavigation?: WorkbenchFolderNavigation;
  readonly onFolderNavigationChange?: (navigation: WorkbenchFolderNavigation) => void;
  readonly archiveImport?: WorkbenchArchiveImport;
  readonly management?: CatalogManagementService;
  readonly onOpenTrash?: () => void;
  readonly copyBoardLink?: CopyBoardLink;
  readonly onOpenSharing?: (boardId: string) => void;
  readonly renderHtmlThumbnail?: RenderHtmlThumbnail;
  readonly renderThumbnail?: RenderWorkbenchThumbnail;
}

interface WorkTarget {
  readonly work: CatalogWork;
  readonly trigger: HTMLButtonElement;
}

interface FolderNameTarget {
  readonly folder?: CatalogFolder;
  readonly parentFolderId?: string;
  readonly trigger: HTMLButtonElement;
}

function useFolderBrowser(props: WorkbenchSurfaceProps) {
  const { catalog, directory: providedDirectory, currentProjectId } = props;
  const service = catalog.folders;
  const includeHtmlPages = Boolean(props.htmlPages || props.createHtmlPage);
  const includeWorkbooks = Boolean(props.workbooks || props.createWorkbook);
  const includeDocuments = Boolean(props.documents);
  const directory = useMemo(
    () =>
      providedDirectory ??
      createCatalogDirectory(catalog, false, includeHtmlPages, includeWorkbooks, includeDocuments),
    [catalog, providedDirectory, includeHtmlPages, includeWorkbooks, includeDocuments],
  );
  const snapshot = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
  const [localScope, setScope] = useState<WorkbenchScope>('all');
  const [localNavigation, setLocalNavigation] = useState<WorkbenchFolderNavigation>();
  const defaultNavigation = currentProjectId
    ? {
        selectedFolderId: currentProjectId,
        projectId: currentProjectId,
        expandedFolderIds: new Set([undefined, currentProjectId]),
      }
    : initialFolderNavigation;
  const navigation = props.folderNavigation ?? localNavigation ?? defaultNavigation;
  const update = props.onFolderNavigationChange ?? setLocalNavigation;
  const library = useMemo(
    () =>
      service
        ? createFolderLibrary(service, includeHtmlPages, includeWorkbooks, includeDocuments)
        : undefined,
    [service, includeHtmlPages, includeWorkbooks, includeDocuments],
  );
  const legacyScope = snapshot.pinnedOnly ? 'pinned' : 'recent';
  const scope = library ? localScope : legacyScope;

  function expand(folderId?: string) {
    if (!navigation.expandedFolderIds.has(folderId)) {
      toggle(folderId);
    }
  }

  function toggle(folderId?: string) {
    const expandedFolderIds = new Set(navigation.expandedFolderIds);
    if (!expandedFolderIds.delete(folderId)) {
      expandedFolderIds.add(folderId);
    }

    update({ ...navigation, expandedFolderIds });
  }

  function select(folderId?: string, folderIdsToExpand: readonly (string | undefined)[] = []) {
    const expandedFolderIds =
      folderIdsToExpand.length > 0
        ? new Set([...navigation.expandedFolderIds, ...folderIdsToExpand])
        : navigation.expandedFolderIds;
    const projectId =
      library?.projectFor(folderId) ??
      (folderId !== undefined && folderId === navigation.selectedFolderId
        ? navigation.projectId
        : undefined);
    update({ selectedFolderId: folderId, expandedFolderIds, projectId });
  }

  function openUnassigned() {
    update({ ...initialFolderNavigation, unassignedOnly: true });
  }

  function selectProject(projectId: string) {
    update({
      selectedFolderId: projectId,
      projectId,
      expandedFolderIds: new Set([...navigation.expandedFolderIds, undefined, projectId]),
    });
  }

  return {
    directory,
    snapshot,
    library,
    includesNonBoardWorks: includeHtmlPages || includeWorkbooks || includeDocuments,
    navigation,
    scope,
    setScope,
    select,
    selectProject,
    expand,
    toggle,
    openUnassigned,
  };
}

function useSelectedFolderRecovery(
  library: FolderLibrary | undefined,
  folderId: string | undefined,
  onSelect: (ancestorId: string | undefined, path: readonly CatalogFolder[]) => void,
) {
  const page = useLibraryPage(folderId === undefined ? undefined : library, folderId);
  const recover = useEffectEvent(onSelect);

  useEffect(() => {
    const removed = page.removed && !page.loading;
    if (!library || !folderId || !removed) {
      return;
    }

    const controller = new AbortController();
    library
      .findReadableAncestor(folderId, controller.signal)
      .then((ancestor) => {
        if (ancestor && !controller.signal.aborted) {
          recover(ancestor.folderId, ancestor.path);
        }
      })
      .catch((cause: unknown) => console.warn('无法定位仍可读取的上级文件夹。', cause));

    return () => controller.abort();
  }, [library, folderId, page]);
}

function renderActionError(
  { error, dismiss }: { error?: string; dismiss: () => void },
  hidden = false,
) {
  if (hidden || !error) {
    return null;
  }

  return (
    <div className="studio-workbench-error" role="alert">
      <AlertCircle size={16} />
      <span>{error}</span>
      <button type="button" onClick={dismiss}>
        关闭提示
      </button>
    </div>
  );
}

export function WorkbenchSurface(props: WorkbenchSurfaceProps) {
  const {
    catalog,
    createCommandId,
    onOpenHtmlPage,
    htmlPages,
    createHtmlPage,
    createWorkbook,
    onOpenWorkbook,
    workbooks,
    documents,
    creation,
    preferences,
    archiveImport,
    management,
  } = props;
  const browser = useFolderBrowser(props);
  const { directory, snapshot, library } = browser;
  const archiveInput = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const duplicateTrigger = useRef<HTMLButtonElement | undefined>(undefined);
  const [creationTarget, setCreationTarget] = useState<NamedCreation>();
  const [rename, setRename] = useState<WorkTarget>();
  const [deleteTarget, setDeleteTarget] = useState<{
    folder: CatalogFolder;
    trigger: HTMLButtonElement;
  }>();
  const [deletedFolder, setDeletedFolder] = useState<FolderDeleteResult>();
  const [folderNameTarget, setFolderNameTarget] = useState<FolderNameTarget>();
  const [moveTarget, setMoveTarget] = useState<WorkTarget>();
  const folderService = catalog.folders;
  const { projectId, selectedFolderId, unassignedOnly } = browser.navigation;
  const projectService = useMemo(
    () => (catalog.projects ? shareProjectReads(catalog.projects) : undefined),
    [catalog.projects],
  );
  const filters = useWorkbenchFilters(directory, projectId, unassignedOnly, projectService);
  useSelectedFolderRecovery(library, selectedFolderId, (folderId, path) => {
    const nextProject = library?.projectFor(folderId);
    if (nextProject !== projectId) {
      filters.changeProject(nextProject, true);
    }

    browser.select(folderId, [undefined, ...path.map((entry) => entry.folderId)]);
  });
  const [tagTarget, setTagTarget] = useState<TagDialogTarget>();
  const controls = useBoardManagement(management, createCommandId, handleManaged, refreshResults);
  const linkCopy = useCopyBoardLink(props.copyBoardLink, props.onOpenSharing);
  const moves = useBoardFolderMove(folderService, refreshResults);
  const pageActions = useWorkbenchWorkActions(props, refreshResults);
  const openWork = {
    board: props.onOpenBoard,
    htmlPage: onOpenHtmlPage,
    workbook: onOpenWorkbook,
    document: props.onOpenDocument,
  };
  const managementServices = {
    board: management,
    htmlPage: htmlPages,
    workbook: workbooks,
    document: documents,
  };
  const catalogBusy =
    creation.blocked || archiveImport?.busy === true || controls.blocked || pageActions.busy;
  const createBlocked = catalogBusy || moves.busy;
  const createHereBlocked = !canCreateInFolder(selectedFolderId);
  const creators = {
    board: handleCreateInFolder,
    htmlPage: createHtmlPage && onOpenHtmlPage ? handleCreateHtmlPage : undefined,
    workbook:
      createWorkbook && onOpenWorkbook
        ? (folderId?: string) => beginCreation({ kind: 'workbook', folderId })
        : undefined,
    document: documents
      ? (folderId?: string) => beginCreation({ kind: 'document', folderId, template: 'blank' })
      : undefined,
  };
  const createHere = { ...creators, board: handleCreateHere };
  const drag = useWorkFolderDrag(createBlocked, moveWork, (folderId) =>
    library?.projectFor(folderId),
  );
  const catalogRefresh = archiveImport?.catalogRefresh ?? 0;
  const observedRefresh = useRef(catalogRefresh);
  const refreshAfterImport = useEffectEvent(refreshResults);
  const duplicateRejected =
    creation.state.kind === 'rejected' && creation.state.action === 'duplicate'
      ? creation.state
      : undefined;

  useEffect(() => directory.open(), [directory]);

  useEffect(() => {
    if (library) {
      return directory.subscribeChanges?.(() => library.refresh());
    }
  }, [directory, library]);

  useEffect(() => {
    if (!duplicateRejected) {
      return;
    }

    const trigger = duplicateTrigger.current;
    duplicateTrigger.current = undefined;
    if (trigger?.isConnected && !trigger.disabled) {
      trigger.focus();
    } else {
      filterButton.current?.focus();
    }
  }, [duplicateRejected]);

  useEffect(() => {
    if (observedRefresh.current !== catalogRefresh) {
      observedRefresh.current = catalogRefresh;
      refreshAfterImport();
    }
  }, [catalogRefresh, directory]);

  function openArchivePicker() {
    archiveInput.current?.click();
  }

  function handleScopeChange(scope: WorkbenchScope) {
    if (unassignedOnly) {
      browser.select();
    }

    setScope(scope, scope === 'all');
  }

  function setScope(scope: WorkbenchScope, clearQuery = false) {
    const pinnedOnly = scope === 'pinned';
    browser.setScope(scope);
    directory.setPinnedOnly(pinnedOnly, clearQuery);
    preferences.onPinnedOnlyChange?.(pinnedOnly);
  }

  function handleBack() {
    handleScopeChange('all');
    filterButton.current?.focus();
  }

  function refreshResults() {
    directory.reload();
    library?.refresh();
  }

  function handleArchiveInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (file && !createBlocked) {
      archiveImport?.onFile(file);
    }
  }

  function handleManaged() {
    filterButton.current?.focus();
    refreshResults();
    setRename(undefined);
  }

  function handleManage(
    work: CatalogWork,
    action: WorkbenchBoardAction,
    trigger: HTMLButtonElement,
  ) {
    const entry = catalogWorkSummary(work);
    if (createBlocked || entry.canManage !== true) {
      return;
    }

    if (action === 'rename') {
      controls.dismiss();
      pageActions.dismiss();
      setRename({ work, trigger });

      return;
    }

    if (work.kind !== 'board') {
      pageActions.manage(
        work,
        action === 'pin' ? { kind: 'pinned', pinned: !entry.pinned } : { kind: 'trash' },
      );

      return;
    }

    controls.manage(
      work.board,
      action === 'pin' ? { kind: 'pin', pinned: !entry.pinned } : { kind: 'trash' },
    );
  }

  function handleDuplicate(board: CatalogBoardSummary, trigger: HTMLButtonElement) {
    if (!createBlocked && board.canManage === true) {
      duplicateTrigger.current = trigger;
      creation.duplicate(board.boardId);
    }
  }

  function handleMoveTarget(target?: WorkTarget) {
    moves.dismiss();
    pageActions.dismiss();
    setMoveTarget(target);
  }

  function moveWork(work: CatalogWork, folderId?: string, onSaved?: () => void) {
    if (work.kind === 'board') {
      moves.move(work.board.boardId, folderId, onSaved);
      return;
    }

    pageActions.manage(work, { kind: 'move', folderId }, onSaved);
  }

  function handleWorkTagClick(workProjectId: string, tag: CatalogPurpose) {
    if (workProjectId !== projectId) {
      browser.selectProject(workProjectId);
    }
    filters.selectWorkTag(workProjectId, tag);
    filterButton.current?.focus();
  }

  function handleFolderSelection(folderId?: string, expand?: readonly (string | undefined)[]) {
    if (folderId !== projectId) {
      filters.changeProject(library?.projectFor(folderId));
      directory.setQuery('');
    }

    browser.select(folderId, expand);
  }

  function handleFolderSaved() {
    if (!folderNameTarget?.folder) {
      browser.expand(folderNameTarget?.parentFolderId);
    }

    setFolderNameTarget(undefined);
    library?.refresh();
  }

  function handleCreateInFolder(folderId?: string) {
    if (!canCreateInFolder(folderId)) {
      return;
    }

    browser.select(folderId, [folderId]);
    creation.create(folderId);
  }

  function canCreateInFolder(folderId?: string) {
    const target = library?.getPage(folderId);
    const needsConfirmedFolder = target && folderId !== undefined && folderId === selectedFolderId;
    return !createBlocked && !target?.removed && (!needsConfirmedFolder || Boolean(target.page));
  }

  function handleCreateHere() {
    if (canCreateInFolder(selectedFolderId)) {
      creation.create(selectedFolderId);
    }
  }

  function handleCreateHtmlPage(folderId?: string) {
    if (!canCreateInFolder(folderId) || !onOpenHtmlPage) {
      return;
    }

    browser.select(folderId, [folderId]);
    pageActions.createHtml(folderId, onOpenHtmlPage);
  }

  function beginCreation(target: NamedCreation) {
    if (canCreateInFolder(target.folderId)) {
      pageActions.dismiss();
      setCreationTarget(target);
    }
  }

  function handleOpenWork(work: CatalogWork) {
    const open = openWork[work.kind];
    open?.(catalogWorkId(work));
  }

  function renderWork(
    work: CatalogWork,
    source?: { readonly folderId?: string },
    projectLabel?: string,
  ) {
    const entry = catalogWorkSummary(work);
    const board = work.kind === 'board' ? work.board : undefined;
    const copyLink = linkCopy.copy;
    const canDrag = source && entry.canManage === true && !createBlocked;
    const workProjectId = entry.projectId;
    const canManage = managementServices[work.kind];
    const key = catalogWorkKey(work);

    return (
      <WorkCard
        key={key}
        work={work}
        layout={preferences.layout}
        onOpen={() => handleOpenWork(work)}
        managementBlocked={createBlocked}
        onAction={canManage ? (action, trigger) => handleManage(work, action, trigger) : undefined}
        onDuplicate={
          board && catalog.duplicateBoard ? (trigger) => handleDuplicate(board, trigger) : undefined
        }
        onCopyLink={board && copyLink ? () => copyLink(board.boardId) : undefined}
        projectLabel={projectLabel}
        onTagClick={
          workProjectId && catalog.projects
            ? (tag) => handleWorkTagClick(workProjectId, tag)
            : undefined
        }
        renderEditTags={
          workProjectId && projectService && entry.canManage
            ? (trigger, onClose) => (
                <EditWorkTags
                  {...tagPanelProps(workProjectId, trigger, onClose)}
                  work={work}
                  service={projectService}
                />
              )
            : undefined
        }
        onMove={folderService ? (trigger) => handleMoveTarget({ work, trigger }) : undefined}
        renderHtmlThumbnail={props.renderHtmlThumbnail}
        renderThumbnail={props.renderThumbnail}
        drag={
          canDrag
            ? {
                active: drag.draggedWorkKey === key,
                onStart: (event) => drag.start(event, work, entry.folderId ?? source.folderId),
                onEnd: drag.finish,
              }
            : undefined
        }
      />
    );
  }

  function renderCatalog() {
    const filterActive = Boolean(snapshot.query.trim() || filters.active);
    const inLibraryScope = browser.scope === 'all' && !unassignedOnly;
    const hasDirectoryView = !filterActive || projectId;
    if (library && inLibraryScope && hasDirectoryView) {
      return (
        <WorkbenchLibrary
          currentProjectId={props.currentProjectId}
          selectedProject={filters.project}
          filterActive={filterActive}
          filteredWorks={filterActive ? renderCatalogResults() : null}
          library={library}
          navigation={browser.navigation}
          layout={preferences.layout}
          blocked={createBlocked}
          drag={drag}
          onOpenWork={handleOpenWork}
          actions={{
            select: handleFolderSelection,
            toggle: browser.toggle,
            creators,
            manageTags: catalog.projects
              ? (rowProjectId, trigger) => setTagTarget({ projectId: rowProjectId, trigger })
              : undefined,
            createFolder: (parentFolderId, trigger) => {
              if (canCreateInFolder(parentFolderId)) {
                setFolderNameTarget({ parentFolderId, trigger });
              }
            },
            deleteFolder: catalog.folderLifecycle
              ? (folder, trigger) => setDeleteTarget({ folder, trigger })
              : undefined,
            rename: (folder, trigger) => setFolderNameTarget({ folder, trigger }),
          }}
          renderWork={(work, folderId) => renderWork(work, { folderId })}
        />
      );
    }

    return (
      <>
        <NewWorkCards
          disabled={createHereBlocked}
          creators={createHere}
          folderId={selectedFolderId}
        />
        {unassignedOnly && <h2>未归入项目</h2>}
        {renderCatalogResults()}
      </>
    );
  }

  function renderEmptyBoards() {
    const { query, pinnedOnly } = snapshot;
    const hasQuery = Boolean(query.trim() || snapshot.tagFilter || snapshot.workKind);
    const title = pinnedOnly ? '还没有固定作品' : '从第一块白板开始';
    const detail = pinnedOnly
      ? '把常用作品固定在这里，方便再次打开。'
      : '先创建一块空白白板，再与 Codex 一起整理思路。';
    const canCreate = !hasQuery && !pinnedOnly;

    return (
      <div className="studio-workbench-empty">
        <LayoutGrid size={32} />
        <h3>{hasQuery ? '没有找到匹配的作品' : title}</h3>
        <p>{hasQuery ? '试试其他名称。' : detail}</p>
        {canCreate && (
          <Button
            label="新建白板"
            icon={<Plus size={16} />}
            disabled={createHereBlocked}
            onActivate={handleCreateHere}
          />
        )}
      </div>
    );
  }

  function renderCatalogResults() {
    if (!filters.matches(snapshot)) {
      return null;
    }

    const { kind, works, error, nextCursor, loadingMore } = snapshot;
    const showProjectLabels = catalog.projects && !projectId && !unassignedOnly;
    const waiting = kind === 'loading' && works.length === 0;
    const empty = kind === 'ready' && works.length === 0 && !error;
    const retry = nextCursor ? directory.loadMore : directory.reload;
    const names = showProjectLabels
      ? ambiguousProjectNames(works.map((work) => catalogWorkSummary(work)))
      : undefined;

    function projectLabel(work: CatalogWork) {
      if (!names) {
        return;
      }

      const { projectName, projectId } = catalogWorkSummary(work);
      return projectName ? projectDisplayName(projectName, projectId, names) : '未归入项目';
    }

    return (
      <section className="studio-workbench-works" aria-label="作品管理">
        <WorkbenchFilterConditions
          scopeName={catalog.projects ? filters.scopeName : undefined}
          query={snapshot.query}
          filters={filters}
          restoreFocus={() => filterButton.current?.focus()}
        />
        {error && (
          <div className="studio-workbench-error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
            <button type="button" onClick={retry}>
              重试
            </button>
          </div>
        )}
        {waiting && (
          <div className="studio-workbench-empty" role="status">
            <Loader2 size={26} className="studio-workbench-spin" />
            <p>正在读取作品</p>
          </div>
        )}
        {empty && renderEmptyBoards()}
        {works.length > 0 && (
          <div
            className={'studio-workbench-cards studio-workbench-cards-' + preferences.layout}
            aria-busy={kind === 'loading' || loadingMore}
          >
            {works.map((work) => renderWork(work, projectId ? {} : undefined, projectLabel(work)))}
          </div>
        )}
        {nextCursor && (
          <div className="studio-workbench-load-more">
            <Button
              label="加载更多"
              icon={
                loadingMore ? <Loader2 size={16} className="studio-workbench-spin" /> : undefined
              }
              disabled={loadingMore}
              onActivate={directory.loadMore}
            />
          </div>
        )}
      </section>
    );
  }

  function restoreActionFocus(trigger: HTMLButtonElement) {
    if (trigger.isConnected) {
      trigger.focus();
      return;
    }

    filterButton.current?.focus();
  }

  function handleTagsChanged(cursor?: string) {
    if (directory.refreshAfterChange) {
      directory.refreshAfterChange(cursor);
      return;
    }

    filters.retry();
    refreshResults();
  }

  function tagPanelProps(projectId: string, trigger: HTMLButtonElement, onClose: () => void) {
    return {
      projectId,
      trigger,
      onClose,
      restoreFocus: () => restoreActionFocus(trigger),
      onChanged: handleTagsChanged,
      observeChanges: directory.subscribeChanges,
      createCommandId,
    };
  }

  function renderTagPanel() {
    if (!tagTarget || !projectService) {
      return null;
    }

    return (
      <ProjectTags
        key={tagTarget.projectId}
        {...tagPanelProps(tagTarget.projectId, tagTarget.trigger, () => setTagTarget(undefined))}
        service={projectService}
        freshProjectService={catalog.projects}
      />
    );
  }

  function renderCreateDialog() {
    if (!creationTarget) {
      return null;
    }

    const target = creationTarget;
    const { folderId, kind } = target;
    const open = openWork[kind];

    function handleSave(title: string) {
      if (open) {
        pageActions.createNamed(target, title, (id) => {
          browser.select(folderId, [folderId]);
          setCreationTarget(undefined);
          open(id);
        });
      }
    }
    return (
      <RenameWorkDialog
        key={kind}
        dialogTitle={'新建' + catalogWorkLabels[kind]}
        submitLabel="创建"
        initialTitle=""
        blocked={createBlocked}
        busy={pageActions.busy}
        status={renderActionError(pageActions)}
        dismissStatus={pageActions.dismiss}
        onClose={() => setCreationTarget(undefined)}
        onSave={handleSave}
        restoreFocus={() => filterButton.current?.focus()}
        fields={
          target.kind === 'document' && (
            <label className="studio-workbench-rename-label">
              模板
              <select
                className="studio-workbench-rename-field"
                disabled={pageActions.busy}
                value={target.template}
                onChange={(event) => {
                  const template = event.currentTarget.value === 'plan' ? 'plan' : 'blank';
                  setCreationTarget({ ...target, template });
                  pageActions.dismiss();
                }}
              >
                <option value="blank">空白文档</option>
                <option value="plan">实施方案</option>
              </select>
            </label>
          )
        }
      />
    );
  }

  function renderWorkRename(target: WorkTarget) {
    if (target.work.kind !== 'board') {
      const work = target.work;

      const closeRename = () => setRename(undefined);
      return (
        <RenameWorkDialog
          initialTitle={catalogWorkSummary(work).title}
          blocked={createBlocked}
          busy={pageActions.busy}
          status={renderActionError(pageActions)}
          dismissStatus={pageActions.dismiss}
          onClose={closeRename}
          onSave={(title) => pageActions.manage(work, { kind: 'title', title }, closeRename)}
          restoreFocus={() => {
            if (target.trigger.isConnected) {
              target.trigger.focus();
            }
          }}
        />
      );
    }

    const entry = target.work.board;
    const known = snapshot.works.find(
      (work) => work.kind === 'board' && work.board.boardId === entry.boardId,
    );
    const board =
      (known?.kind === 'board' ? known.board : undefined) ?? library?.findBoard(entry.boardId);

    function handleSaveRename(title: string) {
      if (!createBlocked && board?.canManage === true) {
        controls.manage({ ...board, entryVersion: entry.entryVersion }, { kind: 'rename', title });
      }
    }

    return (
      <RenameWorkDialog
        initialTitle={entry.title}
        blocked={createBlocked || board?.canManage !== true}
        busy={controls.blocked}
        status={<CommandStatus command={controls} />}
        dismissStatus={controls.dismiss}
        onClose={() => setRename(undefined)}
        onSave={handleSaveRename}
        restoreFocus={() => restoreActionFocus(target.trigger)}
      />
    );
  }

  function renderFolderDeleteNotice() {
    if (!deletedFolder || !catalog.folderLifecycle) {
      return null;
    }
    if ('purgedBatchId' in deletedFolder) {
      return (
        <div className="studio-workbench-folder-notice">
          <span role="status">文件夹回收已完成，随后已永久删除。</span>
          <Button label="关闭提示" variant="ghost" onActivate={() => setDeletedFolder(undefined)} />
        </div>
      );
    }

    return (
      <FolderDeleteNotice
        key={deletedFolder.batchId}
        batch={deletedFolder}
        service={catalog.folderLifecycle}
        createCommandId={createCommandId}
        dismiss={() => setDeletedFolder(undefined)}
        onRestored={() => {
          setDeletedFolder(undefined);
          refreshResults();
        }}
      />
    );
  }

  function renderFolderDialogs() {
    if (!folderService) {
      return null;
    }
    if (deleteTarget && catalog.folderLifecycle) {
      return (
        <FolderDeleteDialog
          key={deleteTarget.folder.folderId}
          folder={deleteTarget.folder}
          service={catalog.folderLifecycle}
          createCommandId={createCommandId}
          parentName={(id) => {
            if (id === undefined) {
              return '「作品库」';
            }

            const currentPath = library?.getPage(selectedFolderId).page?.path;
            const parent =
              library?.getPage(id).page?.path.at(-1) ??
              currentPath?.find((entry) => entry.folderId === id);

            return parent ? '「' + parent.name + '」' : '上一级文件夹';
          }}
          restoreFocus={() => restoreActionFocus(deleteTarget.trigger)}
          onClose={() => setDeleteTarget(undefined)}
          onDeleted={(result) => {
            if (!('purgedBatchId' in result)) {
              const path = library?.getPage(selectedFolderId).page?.path;
              if (
                selectedFolderId === result.folder.folderId ||
                (result.recursive &&
                  path?.some((entry) => entry.folderId === result.folder.folderId))
              ) {
                browser.select(result.parentFolderId, [result.parentFolderId]);
              }
            }
            setDeleteTarget(undefined);
            setDeletedFolder(result);
            refreshResults();
          }}
        />
      );
    }

    if (folderNameTarget) {
      const targetId = folderNameTarget.folder?.folderId ?? folderNameTarget.parentFolderId;
      return (
        <FolderNameDialog
          service={folderService}
          folder={folderNameTarget.folder}
          parentFolderId={folderNameTarget.parentFolderId}
          removed={library?.getPage(targetId).removed}
          createCommandId={createCommandId}
          onClose={() => setFolderNameTarget(undefined)}
          onSaved={handleFolderSaved}
          restoreFocus={() => restoreActionFocus(folderNameTarget.trigger)}
        />
      );
    }

    if (moveTarget) {
      const { work, trigger } = moveTarget;
      const isBoard = work.kind === 'board';
      const entry = catalogWorkSummary(work);
      const startAtWorkFolder = !isBoard || Boolean(entry.projectId);

      return (
        <MoveWorkDialog
          service={folderService}
          title={entry.title}
          workType={catalogWorkLabels[work.kind]}
          initialFolderId={startAtWorkFolder ? entry.folderId : undefined}
          projectId={entry.projectId}
          onClose={handleMoveTarget}
          onMove={(folderId) => moveWork(work, folderId, handleMoveTarget)}
          busy={isBoard ? moves.busy : pageActions.busy}
          error={isBoard ? moves.error : pageActions.error}
          restoreFocus={() => restoreActionFocus(trigger)}
        />
      );
    }

    return null;
  }

  function renderWorkActionError() {
    if (creationTarget?.kind === 'workbook' || (rename && rename.work.kind !== 'board')) {
      return null;
    }

    return moveTarget && moveTarget.work.kind !== 'board' ? null : renderActionError(pageActions);
  }

  function renderHeader() {
    const pinnedOnly = browser.scope === 'pinned';
    const foldersAvailable = library !== undefined;
    const showBack = pinnedOnly || (foldersAvailable && browser.scope !== 'all');
    const canSearchAll = catalog.projects && (projectId || unassignedOnly || pinnedOnly);

    return (
      <header className="studio-workbench-header">
        <div className="studio-workbench-title">
          {showBack && (
            <button
              type="button"
              className="studio-workbench-icon-button"
              aria-label="返回 Luming Studio II"
              title="返回 Luming Studio II"
              disabled={createBlocked}
              onClick={handleBack}
            >
              <ArrowLeft size={21} />
            </button>
          )}
          <h1>{pinnedOnly ? '已固定' : 'Luming Studio II'}</h1>
        </div>
        <WorkbenchToolbar
          query={snapshot.query}
          searchExpansion={props.searchExpansion}
          scope={browser.scope}
          foldersAvailable={foldersAvailable}
          preferences={preferences}
          createBusy={creation.createBusy}
          createBlocked={createHereBlocked}
          onQueryChange={directory.setQuery}
          unassignedOnly={unassignedOnly}
          workFormat={catalog.projects && browser.includesNonBoardWorks ? filters : undefined}
          tagOptions={projectId && catalog.projects ? filters : undefined}
          onUnassigned={
            catalog.projects &&
            (() => {
              filters.changeProject(undefined, true);
              setScope('all');
              browser.openUnassigned();
            })
          }
          onGlobal={
            canSearchAll
              ? () => {
                  filters.changeProject(undefined, true);
                  browser.select();
                  setScope('all');
                }
              : undefined
          }
          onScopeChange={handleScopeChange}
          creators={createHere}
          folderId={selectedFolderId}
          onImport={archiveImport ? openArchivePicker : undefined}
          onOpenTrash={props.onOpenTrash}
          filterButton={filterButton}
        />
      </header>
    );
  }

  return (
    <div className="studio-workbench" data-studio-theme={preferences.resolvedTheme}>
      {renderHeader()}
      <CommandStatus command={creation} />
      {!rename && <CommandStatus command={controls} />}
      <ActionNotice
        id="workbench-copied-link"
        notice={linkCopy.notice}
        onDismiss={linkCopy.dismiss}
      />
      {renderWorkActionError()}
      {renderActionError(moves, Boolean(moveTarget))}
      <WorkbenchScrollArea>
        <main className="studio-workbench-main" aria-label="Luming Studio II">
          {archiveImport && (
            <input
              ref={archiveInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              aria-label="导入作品"
              onChange={handleArchiveInput}
            />
          )}
          {renderCatalog()}
        </main>
      </WorkbenchScrollArea>
      {renderCreateDialog()}
      {renderTagPanel()}
      {rename && renderWorkRename(rename)}
      {renderFolderDeleteNotice()}
      {renderFolderDialogs()}
    </div>
  );
}
