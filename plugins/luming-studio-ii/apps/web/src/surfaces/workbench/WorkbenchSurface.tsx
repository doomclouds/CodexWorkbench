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
  type ReactNode,
} from 'react';
import { AlertCircle, ArrowLeft, LayoutGrid, Loader2, Plus } from 'lucide-react';
import {
  createCatalogDirectory,
  type BoardCatalogService,
  type CatalogBoardSummary,
  type CatalogDirectory,
  type CatalogDirectorySnapshot,
  type CatalogDocumentActions,
  type CatalogFolder,
  type CatalogFolderService,
  type CatalogHtmlPageActions,
  type CatalogWorkbookActions,
  catalogWorkSummary,
  catalogWorkLabels,
  type CatalogManagementService,
  type CatalogPurpose,
  type CatalogWork,
} from '../../data/catalog/index.js';
import { Button, OperationNotice } from '../../ui/base/index.js';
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
import { ManagementStatus, RenameWorkDialog } from './WorkbenchManagement.js';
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
import { useCopyBoardLink, type BoardLinkNotice, type CopyBoardLink } from './useCopyBoardLink.js';
import {
  useWorkbenchWorkActions,
  type CreateWorkbenchHtmlPage,
  type CreateWorkbenchDocument,
  type CreateWorkbenchWorkbook,
} from './useWorkbenchWorkActions.js';
import {
  shareProjectReads,
  useWorkbenchFilters,
  useWorkbenchProject,
} from './useWorkbenchProject.js';
import { ambiguousProjectNames, projectDisplayName, workKey } from './work.js';
import './workbench.css';

interface WorkbenchArchiveImport {
  readonly busy: boolean;
  readonly catalogRefresh: number;
  readonly onFile: (file: File) => void;
}

export interface WorkbenchSurfaceProps {
  readonly currentProjectId?: string;
  readonly catalog: BoardCatalogService;
  readonly directory?: CatalogDirectory;
  readonly createCommandId: () => string;
  readonly onOpenBoard: (boardId: string) => void;
  readonly onOpenHtmlPage?: (pageId: string) => void;
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly createHtmlPage?: CreateWorkbenchHtmlPage;
  readonly createWorkbook?: CreateWorkbenchWorkbook;
  readonly onOpenWorkbook?: (workbookId: string) => void;
  readonly workbooks?: CatalogWorkbookActions;
  readonly documents?: CatalogDocumentActions;
  readonly createDocument?: CreateWorkbenchDocument;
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

type CreationAction = 'create' | 'duplicate';

interface BoardCreation {
  readonly state:
    | { readonly kind: 'idle' }
    | { readonly kind: 'creating' | 'checking'; readonly action: CreationAction }
    | {
        readonly kind: 'rejected' | 'unknown';
        readonly action: CreationAction;
        readonly detail: string;
      };
  readonly createBusy: boolean;
  readonly blocked: boolean;
  readonly create: (folderId?: string) => void;
  readonly duplicate: (sourceBoardId: string) => void;
  readonly retry: () => void;
  readonly query: () => void;
}

interface CatalogResultsProps {
  readonly snapshot: CatalogDirectorySnapshot;
  readonly directory: CatalogDirectory;
  readonly layout: WorkbenchPreferences['layout'];
  readonly createBlocked: boolean;
  readonly onCreate: () => void;
  readonly showProjectLabels: boolean;
  readonly filterConditions: ReactNode;
  readonly renderWork: (work: CatalogWork, projectLabel?: string) => ReactNode;
}

interface RenameTarget {
  readonly work: CatalogWork;
  readonly trigger: HTMLButtonElement;
}

interface FolderNameTarget {
  readonly folder?: CatalogFolder;
  readonly parentFolderId?: string;
  readonly trigger: HTMLButtonElement;
}

interface MoveTarget {
  readonly work: CatalogWork;
  readonly trigger: HTMLButtonElement;
}

function useFolderBrowser(
  service: CatalogFolderService | undefined,
  providedNavigation: WorkbenchFolderNavigation | undefined,
  onNavigationChange: WorkbenchSurfaceProps['onFolderNavigationChange'],
  pinnedOnly: boolean,
  includeHtmlPages: boolean,
  includeWorkbooks: boolean,
  includeDocuments: boolean,
  currentProjectId?: string,
) {
  const [localScope, setScope] = useState<WorkbenchScope>('all');
  const [localNavigation, setLocalNavigation] = useState<WorkbenchFolderNavigation>();
  const defaultNavigation = currentProjectId
    ? {
        selectedFolderId: currentProjectId,
        projectId: currentProjectId,
        expandedFolderIds: new Set([undefined, currentProjectId]),
      }
    : initialFolderNavigation;
  const navigation = providedNavigation ?? localNavigation ?? defaultNavigation;
  const update = onNavigationChange ?? setLocalNavigation;
  const library = useMemo(
    () =>
      service
        ? createFolderLibrary(service, includeHtmlPages, includeWorkbooks, includeDocuments)
        : undefined,
    [service, includeHtmlPages, includeWorkbooks, includeDocuments],
  );
  const legacyScope = pinnedOnly ? 'pinned' : 'recent';
  const scope = library ? localScope : legacyScope;

  function expand(folderId?: string) {
    if (!navigation.expandedFolderIds.has(folderId)) {
      const expandedFolderIds = new Set(navigation.expandedFolderIds).add(folderId);
      update({ ...navigation, expandedFolderIds });
    }
  }

  function toggle(folderId?: string) {
    const expandedFolderIds = new Set(navigation.expandedFolderIds);
    if (expandedFolderIds.has(folderId)) {
      expandedFolderIds.delete(folderId);
    } else {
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
    library,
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
  const page = useLibraryPage(library, folderId, folderId !== undefined);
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

function CreationStatus({ creation }: { readonly creation: BoardCreation }) {
  const { state } = creation;
  const queryButton = useRef<HTMLButtonElement>(null);
  const copying = state.kind !== 'idle' && state.action === 'duplicate';
  const unknownCopy = state.kind === 'unknown' && copying ? state : undefined;
  useEffect(() => {
    if (unknownCopy) {
      queryButton.current?.focus();
    }
  }, [unknownCopy]);

  if (state.kind === 'creating' || state.kind === 'checking') {
    const message = copying ? copyProgressMessages[state.kind] : createProgressMessages[state.kind];

    return (
      <div
        className={copying ? 'studio-workbench-copy-progress' : 'studio-workbench-sr-only'}
        role="status"
      >
        {copying && <Loader2 size={16} className="studio-workbench-spin" />}
        <span>{message}</span>
      </div>
    );
  }
  if (state.kind === 'rejected') {
    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>
          {copying ? '作品未复制。' : '白板未创建。'}
          {state.detail}
        </span>
      </div>
    );
  }
  if (state.kind === 'unknown') {
    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>
          {copying ? '复制结果未知。' : '创建结果未知。'}
          {state.detail}
        </span>
        <button type="button" ref={queryButton} onClick={creation.query}>
          查询回执
        </button>
        <button type="button" onClick={creation.retry}>
          {copying ? '重试原复制' : '重试原创建'}
        </button>
      </div>
    );
  }

  return null;
}

const createProgressMessages = { creating: '正在创建白板', checking: '正在查询创建回执' };
const copyProgressMessages = { creating: '正在复制作品', checking: '正在查询复制回执' };

function LinkCopyStatus({
  notice,
  dismiss,
}: {
  readonly notice?: BoardLinkNotice;
  readonly dismiss: () => void;
}) {
  const close = useEffectEvent(dismiss);

  useEffect(() => {
    if (!notice || notice.error) {
      return;
    }

    const timer = setTimeout(close, 6_000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) {
    return null;
  }
  if (notice.error) {
    return (
      <div className="studio-workbench-error" role="alert">
        {notice.message}
      </div>
    );
  }

  return (
    <div className="studio-workbench-management-notice">
      <OperationNotice
        id="workbench-copied-link"
        level="success"
        message={notice.message}
        presentation="toast"
        dismissible
        onDismiss={dismiss}
      />
    </div>
  );
}

function EmptyBoards({
  hasQuery,
  pinnedOnly,
  createBlocked,
  onCreate,
}: {
  readonly hasQuery: boolean;
  readonly pinnedOnly: boolean;
  readonly createBlocked: boolean;
  readonly onCreate: () => void;
}) {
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
          disabled={createBlocked}
          onActivate={onCreate}
        />
      )}
    </div>
  );
}

function CatalogResults({
  snapshot,
  directory,
  layout,
  createBlocked,
  onCreate,
  showProjectLabels,
  filterConditions,
  renderWork,
}: CatalogResultsProps) {
  const { kind, works, error, query, nextCursor, loadingMore, pinnedOnly } = snapshot;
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
      {filterConditions}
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
      {empty && (
        <EmptyBoards
          hasQuery={Boolean(query.trim() || snapshot.tagFilter || snapshot.workKind)}
          pinnedOnly={pinnedOnly}
          createBlocked={createBlocked}
          onCreate={onCreate}
        />
      )}
      {works.length > 0 && (
        <div
          className={'studio-workbench-cards studio-workbench-cards-' + layout}
          aria-busy={kind === 'loading' || loadingMore}
        >
          {works.map((work) => renderWork(work, projectLabel(work)))}
        </div>
      )}
      {nextCursor && (
        <div className="studio-workbench-load-more">
          <Button
            label="加载更多"
            icon={loadingMore ? <Loader2 size={16} className="studio-workbench-spin" /> : undefined}
            disabled={loadingMore}
            onActivate={directory.loadMore}
          />
        </div>
      )}
    </section>
  );
}

function WorkbenchTitle({
  pinnedOnly,
  showBack,
  busy,
  onBack,
}: {
  readonly pinnedOnly: boolean;
  readonly showBack: boolean;
  readonly busy: boolean;
  readonly onBack: () => void;
}) {
  const title = pinnedOnly ? '已固定' : 'Luming Studio II';

  return (
    <div className="studio-workbench-title">
      {showBack && (
        <button
          type="button"
          className="studio-workbench-icon-button"
          aria-label="返回 Luming Studio II"
          title="返回 Luming Studio II"
          disabled={busy}
          onClick={onBack}
        >
          <ArrowLeft size={21} />
        </button>
      )}
      <h1>{title}</h1>
    </div>
  );
}

export function WorkbenchSurface({
  currentProjectId,
  catalog,
  directory: providedDirectory,
  createCommandId,
  onOpenBoard,
  onOpenHtmlPage,
  htmlPages,
  createHtmlPage: createPage,
  createWorkbook,
  onOpenWorkbook,
  workbooks,
  documents,
  createDocument,
  onOpenDocument,
  creation,
  preferences,
  searchExpansion,
  folderNavigation,
  onFolderNavigationChange,
  archiveImport,
  management,
  onOpenTrash,
  copyBoardLink,
  onOpenSharing,
  renderThumbnail,
  renderHtmlThumbnail,
}: WorkbenchSurfaceProps) {
  const includeHtmlPages = Boolean(htmlPages || createPage);
  const includeWorkbooks = Boolean(workbooks || createWorkbook);
  const includeDocuments = Boolean(documents);
  const directory = useMemo(
    () =>
      providedDirectory ??
      createCatalogDirectory(catalog, false, includeHtmlPages, includeWorkbooks, includeDocuments),
    [catalog, providedDirectory, includeHtmlPages, includeWorkbooks, includeDocuments],
  );
  const snapshot = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
  const archiveInput = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const duplicateTrigger = useRef<HTMLButtonElement | undefined>(undefined);
  const [documentTarget, setDocumentTarget] = useState<{
    folderId?: string;
    template: 'blank' | 'plan';
  }>();
  const [workbookTarget, setWorkbookTarget] = useState<{ folderId?: string }>();
  const [rename, setRename] = useState<RenameTarget>();
  const [deleteTarget, setDeleteTarget] = useState<{
    folder: CatalogFolder;
    trigger: HTMLButtonElement;
  }>();
  const [deletedFolder, setDeletedFolder] = useState<FolderDeleteResult>();
  const [folderNameTarget, setFolderNameTarget] = useState<FolderNameTarget>();
  const [moveTarget, setMoveTarget] = useState<MoveTarget>();
  const folderService = catalog.folders;
  const browser = useFolderBrowser(
    folderService,
    folderNavigation,
    onFolderNavigationChange,
    snapshot.pinnedOnly,
    includeHtmlPages,
    includeWorkbooks,
    includeDocuments,
    currentProjectId,
  );
  const { projectId, selectedFolderId, unassignedOnly } = browser.navigation;
  const { library } = browser;
  const projectService = useMemo(
    () => (catalog.projects ? shareProjectReads(catalog.projects) : undefined),
    [catalog.projects],
  );
  const project = useWorkbenchProject(projectService, directory, projectId);
  const filters = useWorkbenchFilters(directory, projectId, unassignedOnly, project.info);
  useSelectedFolderRecovery(library, selectedFolderId, (folderId, path) => {
    const nextProject = library?.projectFor(folderId);
    if (nextProject !== projectId) {
      filters.changeProject(nextProject, true);
    }

    browser.select(folderId, [undefined, ...path.map((entry) => entry.folderId)]);
  });
  const { workKind, tags, untaggedOnly } = filters;
  const [tagTarget, setTagTarget] = useState<TagDialogTarget>();
  const controls = useBoardManagement(management, createCommandId, handleManaged, refreshResults);
  const linkCopy = useCopyBoardLink(copyBoardLink, onOpenSharing);
  const moves = useBoardFolderMove(folderService, refreshResults);
  const pageActions = useWorkbenchWorkActions({
    service: htmlPages,
    createPage,
    createWorkbook,
    workbooks,
    documents,
    createDocument,
    createCommandId,
    onChanged: refreshResults,
  });
  const catalogBusy =
    creation.blocked || archiveImport?.busy === true || controls.blocked || pageActions.busy;
  const createBlocked = catalogBusy || moves.busy;
  const createHereBlocked = !canCreateInFolder(selectedFolderId);
  const onCreateHtml = createPage && onOpenHtmlPage ? handleCreateHtmlPage : undefined;
  const onCreateDocument = documents ? handleCreateDocument : undefined;
  const onCreateBook = createWorkbook && onOpenWorkbook ? handleCreateWorkbook : undefined;
  const drag = useWorkFolderDrag(createBlocked, moveWork, (folderId) =>
    browser.library?.projectFor(folderId),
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
    browser.library?.refresh();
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

  function handleMove(work: CatalogWork, trigger: HTMLButtonElement) {
    moves.dismiss();
    pageActions.dismiss();
    setMoveTarget({ work, trigger });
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
      filters.changeProject(browser.library?.projectFor(folderId));
      directory.setQuery('');
    }

    browser.select(folderId, expand);
  }

  function handleFolderSaved() {
    if (!folderNameTarget?.folder) {
      browser.expand(folderNameTarget?.parentFolderId);
    }

    setFolderNameTarget(undefined);
    browser.library?.refresh();
  }

  function handleMoveClosed() {
    moves.dismiss();
    pageActions.dismiss();
    setMoveTarget(undefined);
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

  function handleCreateWorkbook(folderId?: string) {
    if (canCreateInFolder(folderId)) {
      pageActions.dismiss();
      setWorkbookTarget({ folderId });
    }
  }

  function handleSaveWorkbook(title: string) {
    if (workbookTarget && onOpenWorkbook) {
      const { folderId } = workbookTarget;
      pageActions.createBook(folderId, title, (id) => {
        browser.select(folderId, [folderId]);
        setWorkbookTarget(undefined);
        onOpenWorkbook(id);
      });
    }
  }

  function handleCreateDocument(folderId?: string) {
    if (canCreateInFolder(folderId)) {
      pageActions.dismiss();
      setDocumentTarget({ folderId, template: 'blank' });
    }
  }

  function handleSaveDocument(title: string) {
    if (documentTarget && onOpenDocument) {
      const { folderId, template } = documentTarget;
      pageActions.createDoc(folderId, title, template, (id) => {
        browser.select(folderId, [folderId]);
        setDocumentTarget(undefined);
        onOpenDocument(id);
      });
    }
  }

  function openWork(work: CatalogWork) {
    if (work.kind === 'document') {
      onOpenDocument?.(work.documentEntry.documentId);
      return;
    }

    if (work.kind === 'board') {
      onOpenBoard(work.board.boardId);
      return;
    }

    if (work.kind === 'workbook') {
      onOpenWorkbook?.(work.workbook.workbookId);
    } else {
      onOpenHtmlPage?.(work.page.pageId);
    }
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
    const services = {
      board: Boolean(management),
      workbook: Boolean(workbooks),
      htmlPage: Boolean(htmlPages),
      document: Boolean(documents),
    };
    const canManage = services[work.kind];
    const key = workKey(work);

    return (
      <WorkCard
        key={key}
        work={work}
        layout={preferences.layout}
        onOpen={() => openWork(work)}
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
          workProjectId && catalog.projects && entry.canManage
            ? (trigger, onClose) => renderWorkTags(workProjectId, work, trigger, onClose)
            : undefined
        }
        onMove={folderService ? (trigger) => handleMove(work, trigger) : undefined}
        renderHtmlThumbnail={renderHtmlThumbnail}
        renderThumbnail={renderThumbnail}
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
    const createHtmlHere = onCreateHtml && (() => onCreateHtml(selectedFolderId));
    const newWorks = (
      <NewWorkCards
        disabled={createHereBlocked}
        onCreateBoard={handleCreateHere}
        onCreateHtml={createHtmlHere}
        onCreateBook={onCreateBook && (() => onCreateBook(selectedFolderId))}
        onCreateDoc={onCreateDocument && (() => onCreateDocument(selectedFolderId))}
      />
    );

    const results = renderCatalogResults(handleCreateHere);
    const hasTagFilter = tags.length > 0 || untaggedOnly;
    const filterActive = Boolean(snapshot.query.trim() || workKind || hasTagFilter);
    const inLibraryScope = browser.scope === 'all' && !unassignedOnly;
    const hasDirectoryView = !filterActive || projectId;
    if (browser.library && inLibraryScope && hasDirectoryView) {
      return (
        <>
          {preferences.layout === 'list' && newWorks}
          <WorkbenchLibrary
            currentProjectId={currentProjectId}
            selectedProject={project.info?.project}
            projectWorks={projectId ? results : undefined}
            filterActive={filterActive}
            library={browser.library}
            navigation={browser.navigation}
            layout={preferences.layout}
            blocked={createBlocked}
            drag={drag}
            actions={{
              select: handleFolderSelection,
              toggle: browser.toggle,
              createBoard: handleCreateInFolder,
              createHtmlPage: onCreateHtml,
              createWorkbook: onCreateBook,
              createDocument: onCreateDocument,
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
        </>
      );
    }

    return (
      <>
        {newWorks}
        {unassignedOnly && <h2>未归入项目</h2>}
        {results}
      </>
    );
  }

  function filterScopeName() {
    if (projectId) {
      return project.info?.project?.name ?? '当前项目';
    }

    return unassignedOnly ? '未归入项目' : '全部项目';
  }

  function renderCatalogResults(createBoard: () => void) {
    if (!filters.matches(snapshot)) {
      return null;
    }

    return (
      <CatalogResults
        snapshot={snapshot}
        directory={directory}
        layout={preferences.layout}
        createBlocked={createHereBlocked}
        onCreate={createBoard}
        showProjectLabels={Boolean(catalog.projects && !projectId && !unassignedOnly)}
        filterConditions={
          <WorkbenchFilterConditions
            scopeName={catalog.projects ? filterScopeName() : undefined}
            query={snapshot.query}
            workKind={workKind}
            tags={tags}
            match={filters.match}
            untaggedOnly={untaggedOnly}
            clearQuery={() => directory.setQuery('')}
            clearWorkKind={() => filters.setWorkKind()}
            removeTag={filters.removeTag}
            clearTags={filters.clearTags}
            restoreFocus={() => filterButton.current?.focus()}
          />
        }
        renderWork={(work, label) => renderWork(work, projectId ? {} : undefined, label)}
      />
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

    project.reload();
    refreshResults();
  }

  function renderWorkTags(
    workProjectId: string,
    work: CatalogWork,
    trigger: HTMLButtonElement,
    onClose: () => void,
  ) {
    const service = projectService;
    return (
      service && (
        <EditWorkTags
          projectId={workProjectId}
          work={work}
          service={service}
          trigger={trigger}
          onClose={onClose}
          restoreFocus={() => restoreActionFocus(trigger)}
          onChanged={handleTagsChanged}
          observeChanges={directory.subscribeChanges}
          createCommandId={createCommandId}
        />
      )
    );
  }

  function renderTagPanel() {
    if (!tagTarget || !projectService) {
      return null;
    }

    const { projectId: tagProjectId, trigger } = tagTarget;
    return (
      <ProjectTags
        key={tagProjectId}
        projectId={tagProjectId}
        trigger={trigger}
        service={projectService}
        freshProjectService={catalog.projects}
        onClose={() => setTagTarget(undefined)}
        restoreFocus={() => restoreActionFocus(trigger)}
        onChanged={handleTagsChanged}
        observeChanges={directory.subscribeChanges}
        createCommandId={createCommandId}
      />
    );
  }

  function renderDocumentCreateDialog() {
    if (!documentTarget) {
      return null;
    }

    return (
      <RenameWorkDialog
        dialogTitle="新建文档"
        submitLabel="创建"
        initialTitle=""
        blocked={createBlocked}
        busy={pageActions.busy}
        status={htmlPageError()}
        dismissStatus={pageActions.dismiss}
        onClose={() => setDocumentTarget(undefined)}
        onSave={handleSaveDocument}
        restoreFocus={() => filterButton.current?.focus()}
        fields={
          <label className="studio-workbench-rename-label">
            模板
            <select
              className="studio-workbench-rename-field"
              disabled={pageActions.busy}
              value={documentTarget.template}
              onChange={(event) => {
                const template = event.currentTarget.value === 'plan' ? 'plan' : 'blank';
                setDocumentTarget({ ...documentTarget, template });
                pageActions.dismiss();
              }}
            >
              <option value="blank">空白文档</option>
              <option value="plan">实施方案</option>
            </select>
          </label>
        }
      />
    );
  }

  function renderWorkbookCreateDialog() {
    return (
      workbookTarget && (
        <RenameWorkDialog
          dialogTitle="新建表格工作簿"
          submitLabel="创建"
          initialTitle=""
          blocked={createBlocked}
          busy={pageActions.busy}
          status={htmlPageError()}
          dismissStatus={pageActions.dismiss}
          onClose={() => setWorkbookTarget(undefined)}
          onSave={handleSaveWorkbook}
          restoreFocus={() => filterButton.current?.focus()}
        />
      )
    );
  }

  function renderWorkRename(target: RenameTarget) {
    if (target.work.kind !== 'board') {
      const work = target.work;

      function closeRename() {
        setRename(undefined);
      }

      function saveTitle(title: string) {
        pageActions.manage(work, { kind: 'title', title }, closeRename);
      }

      function restoreFocus() {
        if (target.trigger.isConnected) {
          target.trigger.focus();
        }
      }

      return (
        <RenameWorkDialog
          initialTitle={catalogWorkSummary(work).title}
          blocked={createBlocked}
          busy={pageActions.busy}
          status={htmlPageError()}
          dismissStatus={pageActions.dismiss}
          onClose={closeRename}
          onSave={saveTitle}
          restoreFocus={restoreFocus}
        />
      );
    }

    const entry = target.work.board;
    const known = snapshot.works.find(
      (work) => work.kind === 'board' && work.board.boardId === entry.boardId,
    );
    const board =
      (known?.kind === 'board' ? known.board : undefined) ??
      browser.library?.findBoard(entry.boardId);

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
        status={<ManagementStatus management={controls} />}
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

            const library = browser.library;
            const currentPath = library?.getPage(browser.navigation.selectedFolderId).page?.path;
            const parent =
              library?.getPage(id).page?.path.at(-1) ??
              currentPath?.find((entry) => entry.folderId === id);

            return parent ? '「' + parent.name + '」' : '上一级文件夹';
          }}
          restoreFocus={() => restoreActionFocus(deleteTarget.trigger)}
          onClose={() => setDeleteTarget(undefined)}
          onDeleted={(result) => {
            if (!('purgedBatchId' in result)) {
              const selected = browser.navigation.selectedFolderId;
              const path = browser.library?.getPage(selected).page?.path;
              if (
                selected === result.folder.folderId ||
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
          onClose={handleMoveClosed}
          onMove={(folderId) => moveWork(work, folderId, handleMoveClosed)}
          busy={isBoard ? moves.busy : pageActions.busy}
          error={isBoard ? moves.error : pageActions.error}
          restoreFocus={() => restoreActionFocus(trigger)}
        />
      );
    }

    return null;
  }

  function renderMoveError() {
    if (!moves.error || moveTarget) {
      return null;
    }

    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>{moves.error}</span>
        <button type="button" onClick={moves.dismiss}>
          关闭提示
        </button>
      </div>
    );
  }

  function renderWorkActionError() {
    if (workbookTarget || (rename && rename.work.kind !== 'board')) {
      return null;
    }

    return moveTarget && moveTarget.work.kind !== 'board' ? null : htmlPageError();
  }

  function htmlPageError() {
    if (!pageActions.error) {
      return null;
    }

    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>{pageActions.error}</span>
        <button type="button" onClick={pageActions.dismiss}>
          关闭提示
        </button>
      </div>
    );
  }

  function renderHeader() {
    const includesNonBoardWorks = includeHtmlPages || includeWorkbooks || includeDocuments;
    const pinnedOnly = browser.scope === 'pinned';
    const foldersAvailable = browser.library !== undefined;
    const showBack = pinnedOnly || (foldersAvailable && browser.scope !== 'all');
    const canSearchAll = catalog.projects && (projectId || unassignedOnly || pinnedOnly);

    return (
      <header className="studio-workbench-header">
        <WorkbenchTitle
          pinnedOnly={pinnedOnly}
          showBack={showBack}
          busy={createBlocked}
          onBack={handleBack}
        />
        <WorkbenchToolbar
          query={snapshot.query}
          searchExpansion={searchExpansion}
          scope={browser.scope}
          foldersAvailable={foldersAvailable}
          preferences={preferences}
          createBusy={creation.createBusy}
          createBlocked={createHereBlocked}
          onQueryChange={directory.setQuery}
          unassignedOnly={unassignedOnly}
          workFormat={
            catalog.projects && includesNonBoardWorks
              ? { kind: workKind, onChange: filters.setWorkKind }
              : undefined
          }
          tagOptions={
            projectId && catalog.projects
              ? {
                  scopeName: filterScopeName(),
                  available: filters.availableTags,
                  selected: filters.tags,
                  untaggedOnly,
                  match: filters.match,
                  error: project.info?.error,
                  retry: project.reload,
                  toggleTag: filters.toggleTag,
                  toggleUntagged: filters.toggleUntagged,
                  setMatch: filters.setMatch,
                }
              : undefined
          }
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
          onCreate={handleCreateHere}
          onCreateHtml={onCreateHtml && (() => onCreateHtml(selectedFolderId))}
          onCreateBook={onCreateBook && (() => onCreateBook(selectedFolderId))}
          onCreateDoc={onCreateDocument && (() => onCreateDocument(selectedFolderId))}
          onImport={archiveImport ? openArchivePicker : undefined}
          onOpenTrash={onOpenTrash}
          filterButton={filterButton}
        />
      </header>
    );
  }

  return (
    <div className="studio-workbench" data-studio-theme={preferences.resolvedTheme}>
      {renderHeader()}
      <CreationStatus creation={creation} />
      {!rename && <ManagementStatus management={controls} />}
      <LinkCopyStatus notice={linkCopy.notice} dismiss={linkCopy.dismiss} />
      {renderWorkActionError()}
      {renderMoveError()}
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
      {renderWorkbookCreateDialog()}
      {renderDocumentCreateDialog()}
      {renderTagPanel()}
      {rename && renderWorkRename(rename)}
      {renderFolderDeleteNotice()}
      {renderFolderDialogs()}
    </div>
  );
}
