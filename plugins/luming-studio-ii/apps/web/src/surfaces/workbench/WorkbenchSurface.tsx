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
  type CatalogFolder,
  type CatalogFolderService,
  type CatalogHtmlPageActions,
  type CatalogManagementService,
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
import { FolderNameDialog, MoveWorkDialog } from './WorkbenchFolders.js';
import {
  WorkbenchLibrary,
  initialFolderNavigation,
  type WorkbenchFolderNavigation,
} from './WorkbenchLibrary.js';
import { ManagementStatus, RenameWorkDialog } from './WorkbenchManagement.js';
import { WorkbenchScrollArea } from './WorkbenchScrollArea.js';
import {
  WorkbenchToolbar,
  type WorkbenchScope,
  type WorkbenchSearchExpansion,
} from './WorkbenchToolbar.js';
import { createFolderLibrary } from './folder-library.js';
import type { WorkbenchPreferences } from './preferences.js';
import { useBoardFolderMove, useWorkFolderDrag } from './useBoardFolderMove.js';
import { useBoardManagement } from './useBoardManagement.js';
import { useCopyBoardLink, type BoardLinkNotice, type CopyBoardLink } from './useCopyBoardLink.js';
import { useHtmlPageActions, type CreateWorkbenchHtmlPage } from './useHtmlPageActions.js';
import { workKey } from './work.js';
import './workbench.css';

interface WorkbenchArchiveImport {
  readonly busy: boolean;
  readonly catalogRefresh: number;
  readonly onFile: (file: File) => void;
}

export interface WorkbenchSurfaceProps {
  readonly catalog: BoardCatalogService;
  readonly directory?: CatalogDirectory;
  readonly createCommandId: () => string;
  readonly onOpenBoard: (boardId: string) => void;
  readonly onOpenHtmlPage?: (pageId: string) => void;
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly createHtmlPage?: CreateWorkbenchHtmlPage;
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
  readonly renderWork: (work: CatalogWork, showThumbnail: boolean) => ReactNode;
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
) {
  const [localScope, setScope] = useState<WorkbenchScope>('all');
  const [localNavigation, setLocalNavigation] = useState(initialFolderNavigation);
  const navigation = providedNavigation ?? localNavigation;
  const update = onNavigationChange ?? setLocalNavigation;
  const library = useMemo(
    () => (service ? createFolderLibrary(service, includeHtmlPages) : undefined),
    [service, includeHtmlPages],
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
    update({ selectedFolderId: folderId, expandedFolderIds });
  }

  return { library, navigation, scope, setScope, select, expand, toggle };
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
  renderWork,
}: CatalogResultsProps) {
  const { kind, works, error, query, nextCursor, loadingMore, pinnedOnly } = snapshot;
  const waiting = kind === 'loading' && works.length === 0;
  const empty = kind === 'ready' && works.length === 0 && !error;
  const retry = nextCursor ? directory.loadMore : directory.reload;

  return (
    <section className="studio-workbench-works" aria-label="作品管理">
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
          hasQuery={!!query.trim()}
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
          {works.map((work) => renderWork(work, kind !== 'failed'))}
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
  catalog,
  directory: providedDirectory,
  createCommandId,
  onOpenBoard,
  onOpenHtmlPage,
  htmlPages,
  createHtmlPage: createPage,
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
  const directory = useMemo(
    () => providedDirectory ?? createCatalogDirectory(catalog, false, includeHtmlPages),
    [catalog, providedDirectory, includeHtmlPages],
  );
  const snapshot = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
  const archiveInput = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const duplicateTrigger = useRef<HTMLButtonElement | undefined>(undefined);
  const [rename, setRename] = useState<RenameTarget>();
  const [folderNameTarget, setFolderNameTarget] = useState<FolderNameTarget>();
  const [moveTarget, setMoveTarget] = useState<MoveTarget>();
  const folderService = catalog.folders;
  const browser = useFolderBrowser(
    folderService,
    folderNavigation,
    onFolderNavigationChange,
    snapshot.pinnedOnly,
    includeHtmlPages,
  );
  const controls = useBoardManagement(management, createCommandId, handleManaged, refreshResults);
  const linkCopy = useCopyBoardLink(copyBoardLink, onOpenSharing);
  const moves = useBoardFolderMove(folderService, refreshResults);
  const pageActions = useHtmlPageActions({
    service: htmlPages,
    createPage,
    createCommandId,
    onChanged: refreshResults,
  });
  const catalogBusy =
    creation.blocked || archiveImport?.busy === true || controls.blocked || pageActions.busy;
  const createBlocked = catalogBusy || moves.busy;
  const onCreateHtml = createPage && onOpenHtmlPage ? handleCreateHtmlPage : undefined;
  const drag = useWorkFolderDrag(createBlocked, moveWork);
  const catalogRefresh = archiveImport?.catalogRefresh ?? 0;
  const observedRefresh = useRef(catalogRefresh);
  const refreshAfterImport = useEffectEvent(refreshResults);
  const duplicateRejected =
    creation.state.kind === 'rejected' && creation.state.action === 'duplicate'
      ? creation.state
      : undefined;

  useEffect(() => directory.open(), [directory]);

  useEffect(() => {
    const library = browser.library;
    if (library) {
      return directory.subscribeChanges?.(() => library.refresh());
    }
  }, [browser.library, directory]);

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
    const pinnedOnly = scope === 'pinned';
    browser.setScope(scope);
    directory.setPinnedOnly(pinnedOnly, scope === 'all');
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
    const entry = work.kind === 'board' ? work.board : work.page;
    if (createBlocked || entry.canManage !== true) {
      return;
    }

    if (action === 'rename') {
      controls.dismiss();
      pageActions.dismiss();
      setRename({ work, trigger });

      return;
    }

    if (work.kind === 'htmlPage') {
      pageActions.manage(
        work.page,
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

    pageActions.manage(work.page, { kind: 'move', folderId }, onSaved);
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
    browser.select(folderId, [folderId]);
    creation.create(folderId);
  }

  function handleCreateHtmlPage(folderId?: string) {
    if (createBlocked || !onOpenHtmlPage) {
      return;
    }

    browser.select(folderId, [folderId]);
    pageActions.create(folderId, onOpenHtmlPage);
  }

  function openWork(work: CatalogWork) {
    if (work.kind === 'board') {
      onOpenBoard(work.board.boardId);
      return;
    }

    onOpenHtmlPage?.(work.page.pageId);
  }

  function renderWork(
    work: CatalogWork,
    showThumbnail: boolean,
    source?: { readonly folderId?: string },
  ) {
    const entry = work.kind === 'board' ? work.board : work.page;
    const board = work.kind === 'board' ? work.board : undefined;
    const copyLink = linkCopy.copy;
    const canDrag = source && entry.canManage === true && !createBlocked;
    const canManage = work.kind === 'board' ? Boolean(management) : includeHtmlPages;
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
        onMove={folderService ? (trigger) => handleMove(work, trigger) : undefined}
        renderHtmlThumbnail={showThumbnail ? renderHtmlThumbnail : undefined}
        renderThumbnail={showThumbnail ? renderThumbnail : undefined}
        drag={
          canDrag
            ? {
                active: drag.draggedWorkKey === key,
                onStart: (event) => drag.start(event, work, source.folderId),
                onEnd: drag.finish,
              }
            : undefined
        }
      />
    );
  }

  function renderCatalog() {
    const newWorks = (
      <NewWorkCards
        disabled={createBlocked}
        onCreateBoard={creation.create}
        onCreateHtml={onCreateHtml}
      />
    );

    if (browser.library && browser.scope === 'all' && !snapshot.query.trim()) {
      return (
        <>
          {preferences.layout === 'list' && newWorks}
          <WorkbenchLibrary
            library={browser.library}
            navigation={browser.navigation}
            layout={preferences.layout}
            blocked={createBlocked}
            drag={drag}
            actions={{
              select: browser.select,
              toggle: browser.toggle,
              createBoard: handleCreateInFolder,
              createHtmlPage: onCreateHtml,
              createFolder: (parentFolderId, trigger) =>
                setFolderNameTarget({ parentFolderId, trigger }),
              rename: (folder, trigger) => setFolderNameTarget({ folder, trigger }),
            }}
            renderWork={(work, folderId) => renderWork(work, true, { folderId })}
          />
        </>
      );
    }

    return (
      <>
        {newWorks}
        <CatalogResults
          snapshot={snapshot}
          directory={directory}
          layout={preferences.layout}
          createBlocked={createBlocked}
          onCreate={creation.create}
          renderWork={renderWork}
        />
      </>
    );
  }

  function restoreActionFocus(trigger: HTMLButtonElement) {
    if (trigger.isConnected) {
      trigger.focus();
      return;
    }

    filterButton.current?.focus();
  }

  function renderWorkRename(target: RenameTarget) {
    if (target.work.kind === 'htmlPage') {
      const page = target.work.page;

      function closeRename() {
        setRename(undefined);
      }

      function saveTitle(title: string) {
        pageActions.manage(page, { kind: 'title', title }, closeRename);
      }

      function restoreFocus() {
        if (target.trigger.isConnected) {
          target.trigger.focus();
        }
      }

      return (
        <RenameWorkDialog
          initialTitle={page.title}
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

  function renderFolderDialogs() {
    if (!folderService) {
      return null;
    }
    if (folderNameTarget) {
      return (
        <FolderNameDialog
          service={folderService}
          folder={folderNameTarget.folder}
          parentFolderId={folderNameTarget.parentFolderId}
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
      const entry = isBoard ? work.board : work.page;

      return (
        <MoveWorkDialog
          service={folderService}
          title={entry.title}
          workType={isBoard ? '白板' : 'HTML 页面'}
          initialFolderId={work.kind === 'htmlPage' ? work.page.folderId : undefined}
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
    const pinnedOnly = browser.scope === 'pinned';
    const foldersAvailable = browser.library !== undefined;
    const showBack = pinnedOnly || (foldersAvailable && browser.scope !== 'all');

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
          createBlocked={createBlocked}
          onQueryChange={directory.setQuery}
          onScopeChange={handleScopeChange}
          onCreate={creation.create}
          onCreateHtml={onCreateHtml}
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
      {rename?.work.kind !== 'htmlPage' && moveTarget?.work.kind !== 'htmlPage' && htmlPageError()}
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
      {rename && renderWorkRename(rename)}
      {renderFolderDialogs()}
    </div>
  );
}
