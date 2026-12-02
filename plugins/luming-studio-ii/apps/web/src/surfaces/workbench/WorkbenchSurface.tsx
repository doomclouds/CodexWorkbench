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
  type CatalogManagementService,
} from '../../data/catalog/index.js';
import { Button, OperationNotice } from '../../ui/base/index.js';
import {
  BoardCard,
  NewBoardCard,
  type RenderWorkbenchThumbnail,
  type WorkbenchBoardAction,
} from './WorkbenchCards.js';
import { FolderNameDialog, MoveBoardDialog, WorkbenchFolders } from './WorkbenchFolders.js';
import { ManagementStatus, RenameBoardDialog } from './WorkbenchManagement.js';
import { WorkbenchToolbar, type WorkbenchSearchExpansion } from './WorkbenchToolbar.js';
import type { WorkbenchPreferences } from './preferences.js';
import { useBoardManagement } from './useBoardManagement.js';
import { useCopyBoardLink, type BoardLinkNotice, type CopyBoardLink } from './useCopyBoardLink.js';
import { useFolderContents } from './useFolderContents.js';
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
  readonly creation: BoardCreation;
  readonly preferences: WorkbenchPreferences;
  readonly searchExpansion?: WorkbenchSearchExpansion;
  readonly archiveImport?: WorkbenchArchiveImport;
  readonly management?: CatalogManagementService;
  readonly onOpenTrash?: () => void;
  readonly copyBoardLink?: CopyBoardLink;
  readonly onOpenSharing?: (boardId: string) => void;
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
  readonly create: () => void;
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
  readonly renderBoard: (board: CatalogBoardSummary, showThumbnail: boolean) => ReactNode;
}

interface RenameTarget {
  readonly boardId: string;
  readonly title: string;
  readonly entryVersion: bigint;
  readonly trigger: HTMLButtonElement;
}

interface FolderNameTarget {
  readonly folder?: CatalogFolder;
  readonly trigger: HTMLButtonElement;
}

interface MoveTarget {
  readonly board: CatalogBoardSummary;
  readonly trigger: HTMLButtonElement;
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
  renderBoard,
}: CatalogResultsProps) {
  const { kind, boards, error, query, nextCursor, loadingMore, pinnedOnly } = snapshot;
  const waiting = kind === 'loading' && boards.length === 0;
  const empty = kind === 'ready' && boards.length === 0 && !error;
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
      {boards.length > 0 && (
        <div
          className={'studio-workbench-cards studio-workbench-cards-' + layout}
          aria-busy={kind === 'loading' || loadingMore}
        >
          {boards.map((board) => renderBoard(board, kind !== 'failed'))}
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
  foldersOpen,
  busy,
  onBack,
}: {
  readonly pinnedOnly: boolean;
  readonly foldersOpen: boolean;
  readonly busy: boolean;
  readonly onBack: () => void;
}) {
  const globalTitle = pinnedOnly ? '已固定' : 'Luming Studio II';
  const title = foldersOpen ? '文件夹' : globalTitle;

  return (
    <div className="studio-workbench-title">
      {(pinnedOnly || foldersOpen) && (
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
  creation,
  preferences,
  searchExpansion,
  archiveImport,
  management,
  onOpenTrash,
  copyBoardLink,
  onOpenSharing,
  renderThumbnail,
}: WorkbenchSurfaceProps) {
  const directory = useMemo(
    () => providedDirectory ?? createCatalogDirectory(catalog),
    [catalog, providedDirectory],
  );
  const snapshot = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
  const archiveInput = useRef<HTMLInputElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const duplicateTrigger = useRef<HTMLButtonElement | undefined>(undefined);
  const [rename, setRename] = useState<RenameTarget>();
  const [folderLocation, setFolderLocation] = useState<{ readonly folderId?: string }>();
  const [folderNameTarget, setFolderNameTarget] = useState<FolderNameTarget>();
  const [moveTarget, setMoveTarget] = useState<MoveTarget>();
  const folderService = catalog.folders;
  const foldersOpen = folderLocation !== undefined && folderService !== undefined;
  const folders = useFolderContents(
    foldersOpen ? folderService : undefined,
    folderLocation?.folderId,
  );
  const controls = useBoardManagement(management, createCommandId, handleManaged, refreshResults);
  const linkCopy = useCopyBoardLink(copyBoardLink, onOpenSharing);
  const createBlocked = creation.blocked || archiveImport?.busy === true || controls.blocked;
  const catalogRefresh = archiveImport?.catalogRefresh ?? 0;
  const observedRefresh = useRef(catalogRefresh);
  const refreshAfterImport = useEffectEvent(refreshResults);
  const duplicateRejected =
    creation.state.kind === 'rejected' && creation.state.action === 'duplicate'
      ? creation.state
      : undefined;

  useEffect(() => directory.open(), [directory]);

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

  function handleScopeChange(pinnedOnly: boolean, clearQuery = false) {
    setFolderLocation(undefined);
    directory.setPinnedOnly(pinnedOnly, clearQuery);
    preferences.onPinnedOnlyChange?.(pinnedOnly);
  }

  function handleBack() {
    handleScopeChange(false, true);
    filterButton.current?.focus();
  }

  function handleOpenFolder(folderId?: string) {
    setFolderLocation({ folderId });
  }

  function refreshResults() {
    directory.reload();
    if (foldersOpen) {
      folders.reload();
    }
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
    board: CatalogBoardSummary,
    action: WorkbenchBoardAction,
    trigger: HTMLButtonElement,
  ) {
    if (createBlocked || board.canManage !== true) {
      return;
    }

    if (action === 'rename') {
      controls.dismiss();
      setRename({
        boardId: board.boardId,
        title: board.title,
        entryVersion: board.entryVersion,
        trigger,
      });

      return;
    }

    controls.manage(
      board,
      action === 'pin' ? { kind: 'pin', pinned: !board.pinned } : { kind: 'trash' },
    );
  }

  function handleDuplicate(board: CatalogBoardSummary, trigger: HTMLButtonElement) {
    if (!createBlocked && board.canManage === true) {
      duplicateTrigger.current = trigger;
      creation.duplicate(board.boardId);
    }
  }

  function handleMove(board: CatalogBoardSummary, trigger: HTMLButtonElement) {
    setMoveTarget({ board, trigger });
  }

  function handleFolderSaved() {
    setFolderNameTarget(undefined);
    folders.reload();
  }

  function handleBoardMoved() {
    setMoveTarget(undefined);
    refreshResults();
  }

  function renderBoard(board: CatalogBoardSummary, showThumbnail: boolean) {
    return (
      <BoardCard
        key={board.boardId}
        board={board}
        layout={preferences.layout}
        onOpen={onOpenBoard}
        managementBlocked={createBlocked}
        onAction={management ? handleManage : undefined}
        onDuplicate={catalog.duplicateBoard ? handleDuplicate : undefined}
        onCopyLink={linkCopy.copy}
        onMove={folderService ? handleMove : undefined}
        renderThumbnail={showThumbnail ? renderThumbnail : undefined}
      />
    );
  }

  function renderCatalog() {
    if (foldersOpen) {
      return (
        <WorkbenchFolders
          contents={folders}
          folderId={folderLocation.folderId}
          layout={preferences.layout}
          blocked={createBlocked}
          onOpen={handleOpenFolder}
          onCreate={(trigger) => setFolderNameTarget({ trigger })}
          onRename={(folder, trigger) => setFolderNameTarget({ folder, trigger })}
          renderBoard={(board) => renderBoard(board, true)}
        />
      );
    }

    return (
      <>
        <NewBoardCard disabled={createBlocked} onCreate={creation.create} />
        <CatalogResults
          snapshot={snapshot}
          directory={directory}
          layout={preferences.layout}
          createBlocked={createBlocked}
          onCreate={creation.create}
          renderBoard={renderBoard}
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

  function renderBoardRename(target: RenameTarget) {
    const folderBoard = folders.page?.items.find(
      (item) => item.kind === 'board' && item.board.boardId === target.boardId,
    );
    const renamingFolderBoard = folderBoard?.kind === 'board' ? folderBoard.board : undefined;
    const board = foldersOpen
      ? renamingFolderBoard
      : snapshot.boards.find(({ boardId }) => boardId === target.boardId);

    function handleSaveRename(title: string) {
      if (!createBlocked && board?.canManage === true) {
        controls.manage({ ...board, entryVersion: target.entryVersion }, { kind: 'rename', title });
      }
    }

    return (
      <RenameBoardDialog
        initialTitle={target.title}
        blocked={createBlocked || board?.canManage !== true}
        management={controls}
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
          parentFolderId={folderLocation?.folderId}
          createCommandId={createCommandId}
          onClose={() => setFolderNameTarget(undefined)}
          onSaved={handleFolderSaved}
          restoreFocus={() => restoreActionFocus(folderNameTarget.trigger)}
        />
      );
    }
    if (moveTarget) {
      return (
        <MoveBoardDialog
          service={folderService}
          board={moveTarget.board}
          onClose={() => setMoveTarget(undefined)}
          onSaved={handleBoardMoved}
          restoreFocus={() => restoreActionFocus(moveTarget.trigger)}
        />
      );
    }

    return null;
  }

  return (
    <div className="studio-workbench" data-studio-theme={preferences.resolvedTheme}>
      <CreationStatus creation={creation} />
      {!rename && <ManagementStatus management={controls} />}
      <LinkCopyStatus notice={linkCopy.notice} dismiss={linkCopy.dismiss} />
      <main className="studio-workbench-main" aria-label="Luming Studio II">
        <header className="studio-workbench-header">
          <WorkbenchTitle
            pinnedOnly={snapshot.pinnedOnly}
            foldersOpen={foldersOpen}
            busy={createBlocked}
            onBack={handleBack}
          />
          <WorkbenchToolbar
            query={snapshot.query}
            searchExpansion={searchExpansion}
            pinnedOnly={snapshot.pinnedOnly}
            foldersOpen={foldersOpen}
            preferences={preferences}
            createBusy={creation.createBusy}
            createBlocked={createBlocked}
            onQueryChange={directory.setQuery}
            onPinnedOnlyChange={handleScopeChange}
            onOpenFolders={folderService ? handleOpenFolder : undefined}
            onCreate={creation.create}
            onImport={archiveImport ? openArchivePicker : undefined}
            onOpenTrash={onOpenTrash}
            filterButton={filterButton}
          />
        </header>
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
      {rename && renderBoardRename(rename)}
      {renderFolderDialogs()}
    </div>
  );
}
