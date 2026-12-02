import { useEffect, useId, useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { AlertCircle, ChevronRight, Folder, FolderPlus, Loader2, Pencil } from 'lucide-react';
import type {
  CatalogBoardSummary,
  CatalogFolder,
  CatalogFolderService,
} from '../../data/catalog/index.js';
import { Button, Dialog } from '../../ui/base/index.js';
import type { WorkbenchLayout } from './preferences.js';
import { useFolderContents, type FolderContents } from './useFolderContents.js';

type OpenFolder = (folderId?: string) => void;
type RenameFolder = (folder: CatalogFolder, trigger: HTMLButtonElement) => void;

const maxFolderNameLength = 200;

function FolderPath({
  path,
  folderId,
  label,
  onOpen,
}: {
  readonly path: readonly CatalogFolder[];
  readonly folderId?: string;
  readonly label: string;
  readonly onOpen: OpenFolder;
}) {
  const navigation = useRef<HTMLElement>(null);
  const previousFolder = useRef(folderId);
  const crumbs: ReadonlyArray<{ readonly folderId?: string; readonly name: string }> = [
    { name: '根目录' },
    ...path,
  ];

  useEffect(() => {
    if (previousFolder.current !== folderId) {
      previousFolder.current = folderId;
      navigation.current?.focus();
    }
  }, [folderId]);

  return (
    <nav ref={navigation} className="studio-workbench-folder-path" aria-label={label} tabIndex={-1}>
      <ol>
        {crumbs.map((crumb) => (
          <li key={crumb.folderId ?? 'root'}>
            {crumb.folderId !== undefined && <ChevronRight size={13} aria-hidden="true" />}
            {crumb.folderId === folderId ? (
              <span aria-current="page">{crumb.name}</span>
            ) : (
              <button type="button" onClick={() => onOpen(crumb.folderId)}>
                {crumb.name}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function FolderLinks({
  folders,
  layout,
  blocked,
  renameBlocked,
  onOpen,
  onRename,
}: {
  readonly folders: readonly CatalogFolder[];
  readonly layout: WorkbenchLayout;
  readonly blocked: boolean;
  readonly renameBlocked?: boolean;
  readonly onOpen: OpenFolder;
  readonly onRename?: RenameFolder;
}) {
  if (folders.length === 0) {
    return null;
  }

  return (
    <ul className="studio-workbench-folder-links" data-layout={layout} aria-label="子文件夹">
      {folders.map((folder) => (
        <li key={folder.folderId}>
          <button
            type="button"
            className="studio-workbench-folder-open"
            aria-label={'打开文件夹：' + folder.name}
            disabled={blocked}
            onClick={() => onOpen(folder.folderId)}
          >
            <Folder size={18} />
            <span title={folder.name}>{folder.name}</span>
          </button>
          {onRename && (
            <button
              type="button"
              className="studio-workbench-icon-button"
              aria-label={'重命名文件夹：' + folder.name}
              title="重命名文件夹"
              disabled={renameBlocked}
              onClick={(event) => onRename(folder, event.currentTarget)}
            >
              <Pencil size={15} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function FolderPageStatus({
  contents,
  blocked,
}: {
  readonly contents: FolderContents;
  readonly blocked?: boolean;
}) {
  const { loading, error, page, loadingMore, loadMore, reload } = contents;
  const hasMore = page?.nextOffset !== undefined;

  if (loading) {
    return (
      <p className="studio-workbench-folder-message" role="status">
        正在读取文件夹
      </p>
    );
  }
  if (error) {
    return (
      <div className="studio-workbench-error" role="alert">
        <AlertCircle size={16} />
        <span>{error}</span>
        <button type="button" disabled={blocked} onClick={hasMore ? loadMore : reload}>
          重试
        </button>
      </div>
    );
  }
  if (!hasMore) {
    return null;
  }

  return (
    <div className="studio-workbench-load-more">
      <Button
        label="加载更多"
        icon={loadingMore ? <Loader2 size={16} className="studio-workbench-spin" /> : undefined}
        disabled={loadingMore || blocked}
        onActivate={loadMore}
      />
    </div>
  );
}

export function WorkbenchFolders({
  contents,
  folderId,
  layout,
  blocked,
  onOpen,
  onCreate,
  onRename,
  renderBoard,
}: {
  readonly contents: FolderContents;
  readonly folderId?: string;
  readonly layout: WorkbenchLayout;
  readonly blocked: boolean;
  readonly onOpen: OpenFolder;
  readonly onCreate: (trigger: HTMLButtonElement) => void;
  readonly onRename: RenameFolder;
  readonly renderBoard: (board: CatalogBoardSummary) => ReactNode;
}) {
  const { page } = contents;
  const items = page?.items ?? [];
  const folders = items.flatMap((item) => (item.kind === 'folder' ? [item.folder] : []));
  const boards = items.flatMap((item) => (item.kind === 'board' ? [item.board] : []));
  const empty = page !== undefined && items.length === 0 && page.nextOffset === undefined;

  return (
    <section className="studio-workbench-works" aria-label="文件夹内容">
      <div className="studio-workbench-folder-header">
        <FolderPath
          label="文件夹路径"
          path={page?.path ?? []}
          folderId={folderId}
          onOpen={onOpen}
        />
        <button
          type="button"
          className="studio-workbench-folder-create"
          disabled={blocked || !page}
          onClick={(event) => onCreate(event.currentTarget)}
        >
          <FolderPlus size={17} />
          新建文件夹
        </button>
      </div>
      <FolderLinks
        folders={folders}
        layout={layout}
        blocked={false}
        renameBlocked={blocked}
        onOpen={onOpen}
        onRename={onRename}
      />
      {boards.length > 0 && (
        <div className={'studio-workbench-cards studio-workbench-cards-' + layout}>
          {boards.map(renderBoard)}
        </div>
      )}
      {empty && <p className="studio-workbench-folder-message">此文件夹为空</p>}
      <FolderPageStatus contents={contents} />
    </section>
  );
}

interface FolderDialogProps {
  readonly service: CatalogFolderService;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  readonly restoreFocus: () => void;
}

function useFolderMutation(onSaved: () => void) {
  const pending = useRef<AbortController>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => () => pending.current?.abort(), []);

  function submit(run: (signal: AbortSignal) => Promise<unknown>, failure: string) {
    if (pending.current) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    Promise.resolve()
      .then(() => run(signal))
      .then(() => {
        if (!signal.aborted) {
          pending.current = undefined;
          onSaved();
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          const detail = cause instanceof Error ? cause.message : '';
          pending.current = undefined;
          setBusy(false);
          setError(failure + detail);
        }
      });
  }

  function requestClose(onClose: () => void) {
    if (!pending.current) {
      onClose();
    }
  }

  return { busy, error, submit, requestClose };
}

function MutationError({ error }: { readonly error?: string }) {
  return error ? (
    <div className="studio-workbench-error" role="alert">
      <AlertCircle size={16} />
      <span>{error}</span>
    </div>
  ) : null;
}

export function FolderNameDialog({
  service,
  folder,
  parentFolderId,
  createCommandId,
  onClose,
  onSaved,
  restoreFocus,
}: FolderDialogProps & {
  readonly folder?: CatalogFolder;
  readonly parentFolderId?: string;
  readonly createCommandId: () => string;
}) {
  const [name, setName] = useState(folder?.name ?? '');
  const attempted = useRef<{ readonly id: string; readonly name: string }>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const { busy, error, submit, requestClose } = useFolderMutation(onSaved);
  const trimmedName = name.trim();
  const unchanged = folder?.name === trimmedName;
  const canSubmit = !busy && !!trimmedName && !unchanged;
  const close = () => requestClose(onClose);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }

    submit((signal) => {
      if (folder) {
        return service.renameFolder({ folderId: folder.folderId, name: trimmedName }, signal);
      }

      if (attempted.current?.name !== trimmedName) {
        attempted.current = { id: createCommandId(), name: trimmedName };
      }

      return service.createFolder(
        { folderId: attempted.current.id, parentFolderId, name: trimmedName },
        signal,
      );
    }, '保存文件夹失败。');
  }

  return (
    <div className="studio-workbench-rename-dialog">
      <Dialog
        open
        title={folder ? '重命名文件夹' : '新建文件夹'}
        closeLabel="关闭弹窗"
        initialFocus={() => input.current?.focus()}
        restoreFocus={restoreFocus}
        dismissPolicy={{ backdrop: true }}
        onRequestClose={close}
      >
        <form onSubmit={handleSubmit}>
          <MutationError error={error} />
          <label className="studio-workbench-rename-label" htmlFor={inputId}>
            文件夹名称
          </label>
          <input
            ref={input}
            className="studio-workbench-rename-field"
            id={inputId}
            maxLength={maxFolderNameLength}
            value={name}
            readOnly={busy}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <div className="studio-workbench-rename-actions">
            <Button label="取消" disabled={busy} onActivate={close} />
            <Button
              label={folder ? '保存' : '创建'}
              type="submit"
              variant="primary"
              disabled={!canSubmit}
              busy={busy}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export function MoveBoardDialog({
  service,
  board,
  onClose,
  onSaved,
  restoreFocus,
}: FolderDialogProps & { readonly board: CatalogBoardSummary }) {
  const [folderId, setFolderId] = useState<string>();
  const contents = useFolderContents(service, folderId);
  const { busy, error, submit, requestClose } = useFolderMutation(onSaved);
  const { page } = contents;
  const folders =
    page?.items.flatMap((item) => (item.kind === 'folder' ? [item.folder] : [])) ?? [];
  const empty = page !== undefined && folders.length === 0 && page.nextOffset === undefined;
  const close = () => requestClose(onClose);
  function handleOpenFolder(destination?: string) {
    if (!busy) {
      setFolderId(destination);
    }
  }

  function handleMoveBoard() {
    submit(
      (signal) => service.moveBoardToFolder({ boardId: board.boardId, folderId }, signal),
      '移动白板失败。',
    );
  }

  return (
    <div className="studio-workbench-rename-dialog">
      <Dialog
        open
        title="移动白板"
        description={'选择「' + board.title + '」的目标文件夹。'}
        closeLabel="关闭弹窗"
        restoreFocus={restoreFocus}
        dismissPolicy={{ backdrop: true }}
        onRequestClose={close}
      >
        <MutationError error={error} />
        <FolderPath
          label="目标文件夹路径"
          path={page?.path ?? []}
          folderId={folderId}
          onOpen={handleOpenFolder}
        />
        <div className="studio-workbench-folder-destinations">
          <FolderLinks folders={folders} layout="list" blocked={busy} onOpen={handleOpenFolder} />
          {empty && <p className="studio-workbench-folder-message">没有子文件夹</p>}
          <FolderPageStatus contents={contents} blocked={busy} />
        </div>
        <div className="studio-workbench-rename-actions">
          <Button label="取消" disabled={busy} onActivate={close} />
          <Button
            label="移动到此处"
            variant="primary"
            disabled={!page}
            busy={busy}
            onActivate={handleMoveBoard}
          />
        </div>
      </Dialog>
    </div>
  );
}
