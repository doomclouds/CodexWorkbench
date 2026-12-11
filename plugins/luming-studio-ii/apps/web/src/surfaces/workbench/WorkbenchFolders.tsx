import { useEffect, useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { AlertCircle, ChevronRight, Folder, Loader2 } from 'lucide-react';
import type { CatalogFolder, CatalogFolderService } from '../../data/catalog/index.js';
import { Button, Dialog } from '../../ui/base/index.js';
import {
  createFolderLibrary,
  useLibraryPage,
  workbenchLibraryName,
  type FolderLibraryPage,
} from './folder-library.js';

type OpenFolder = (folderId?: string) => void;

const maxFolderNameLength = 200;

export function FolderPath({
  path,
  folderId,
  rootFolderId,
  label,
  onOpen,
  focusOnChange,
}: {
  readonly path: readonly CatalogFolder[];
  readonly folderId?: string;
  readonly rootFolderId?: string;
  readonly label: string;
  readonly onOpen: OpenFolder;
  readonly focusOnChange?: boolean;
}) {
  const navigation = useRef<HTMLElement>(null);
  const previousFolder = useRef(folderId);
  const crumbs: ReadonlyArray<{ readonly folderId?: string; readonly name: string }> = rootFolderId
    ? path.slice(
        Math.max(
          0,
          path.findIndex((folder) => folder.folderId === rootFolderId),
        ),
      )
    : [{ name: workbenchLibraryName }, ...path];

  useEffect(() => {
    if (focusOnChange && previousFolder.current !== folderId) {
      previousFolder.current = folderId;
      navigation.current?.focus();
    }
  }, [focusOnChange, folderId]);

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
  blocked,
  onOpen,
}: {
  readonly folders: readonly CatalogFolder[];
  readonly blocked: boolean;
  readonly onOpen: OpenFolder;
}) {
  if (folders.length === 0) {
    return null;
  }

  return (
    <ul className="studio-workbench-folder-links" aria-label="子文件夹">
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
        </li>
      ))}
    </ul>
  );
}

export function FolderPageStatus({
  contents,
  blocked,
  onLoadMore,
  onRetry,
}: {
  readonly contents: FolderLibraryPage;
  readonly blocked?: boolean;
  readonly onLoadMore: () => void;
  readonly onRetry: () => void;
}) {
  const { loading, error, page, loadingMore } = contents;
  const hasMore = page?.nextOffset !== undefined;

  if (loading && !page) {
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
        <button type="button" disabled={blocked} onClick={onRetry}>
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
        disabled={loading || loadingMore || blocked}
        onActivate={onLoadMore}
      />
    </div>
  );
}

interface FolderDialogProps {
  readonly service: CatalogFolderService;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  readonly restoreFocus: () => void;
}

export function useFolderMutation(onSaved: () => void) {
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

export function MutationError({ error }: { readonly error?: string }) {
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
  removed,
  createCommandId,
  onClose,
  onSaved,
  restoreFocus,
}: FolderDialogProps & {
  readonly folder?: CatalogFolder;
  readonly parentFolderId?: string;
  readonly removed?: boolean;
  readonly createCommandId: () => string;
}) {
  const [name, setName] = useState(folder?.name ?? '');
  const attempted = useRef<{ readonly id: string; readonly name: string }>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const { busy, error, submit, requestClose } = useFolderMutation(onSaved);
  const trimmedName = name.trim();
  const unchanged = folder?.name === trimmedName;
  const canSubmit = !busy && !removed && !!trimmedName && !unchanged;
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
          <MutationError error={removed ? '此文件夹已移至回收站。' : error} />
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

export function MoveWorkDialog({
  service,
  title,
  workType,
  initialFolderId,
  projectId,
  onClose,
  onMove,
  busy,
  error,
  restoreFocus,
}: Omit<FolderDialogProps, 'onSaved'> & {
  readonly title: string;
  readonly workType: '白板' | 'HTML 页面' | '表格工作簿' | '文档';
  readonly initialFolderId?: string;
  readonly projectId?: string;
  readonly busy: boolean;
  readonly error?: string;
  readonly onMove: OpenFolder;
}) {
  const [folderId, setFolderId] = useState(initialFolderId ?? projectId);
  const library = useMemo(() => createFolderLibrary(service), [service]);
  const contents = useLibraryPage(library, folderId);
  const { page } = contents;
  const folders =
    page?.items.flatMap((item) => (item.kind === 'folder' ? [item.folder] : [])) ?? [];
  const empty = page !== undefined && folders.length === 0 && page.nextOffset === undefined;
  function handleClose() {
    if (!busy) {
      onClose();
    }
  }

  function handleOpenFolder(destination?: string) {
    if (!busy) {
      setFolderId(destination);
    }
  }

  return (
    <div className="studio-workbench-rename-dialog">
      <Dialog
        open
        title={workType === 'HTML 页面' ? '移动 HTML 页面' : '移动' + workType}
        description={'选择「' + title + '」的目标文件夹。'}
        closeLabel="关闭弹窗"
        restoreFocus={restoreFocus}
        dismissPolicy={{ backdrop: true }}
        onRequestClose={handleClose}
      >
        <MutationError error={error} />
        <FolderPath
          label="目标文件夹路径"
          path={page?.path ?? []}
          folderId={folderId}
          rootFolderId={projectId}
          onOpen={handleOpenFolder}
          focusOnChange
        />
        <div className="studio-workbench-folder-destinations">
          <FolderLinks folders={folders} blocked={busy} onOpen={handleOpenFolder} />
          {empty && <p className="studio-workbench-folder-message">没有子文件夹</p>}
          <FolderPageStatus
            contents={contents}
            blocked={busy}
            onLoadMore={() => library.loadMore(folderId)}
            onRetry={() => library.retry(folderId)}
          />
        </div>
        <div className="studio-workbench-rename-actions">
          <Button label="取消" disabled={busy} onActivate={handleClose} />
          <Button
            label="移动到此处"
            variant="primary"
            disabled={!page}
            busy={busy}
            onActivate={() => onMove(folderId)}
          />
        </div>
      </Dialog>
    </div>
  );
}
