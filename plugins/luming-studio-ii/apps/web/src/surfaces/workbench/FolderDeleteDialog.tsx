import { useEffect, useRef, useState } from 'react';
import type {
  CatalogFolder,
  CatalogFolderLifecycle,
  DeletedCatalogFolder,
  FolderContentCounts,
  FolderDeletePreview,
  FolderDeleteResult,
} from '../../data/catalog/index.js';
import { Button, Checkbox, Dialog } from '../../ui/base/index.js';
import { MutationError, useFolderMutation } from './WorkbenchFolders.js';

function countContents(counts: FolderContentCounts) {
  return (
    counts.boards +
    ' 件白板、' +
    counts.htmlPages +
    ' 件 HTML 页面' +
    (counts.workbooks ? '、' + counts.workbooks + ' 本工作簿' : '') +
    (counts.documents ? '、' + counts.documents + ' 篇文档' : '') +
    '和 ' +
    counts.folders +
    ' 个子文件夹'
  );
}

interface DeleteProps {
  readonly folder: CatalogFolder;
  readonly service: CatalogFolderLifecycle;
  readonly createCommandId: () => string;
  readonly parentName: (parentFolderId?: string) => string;
  readonly onClose: () => void;
  readonly onDeleted: (result: FolderDeleteResult) => void;
  readonly restoreFocus: () => void;
}

function hasContents({
  boards,
  htmlPages,
  workbooks,
  folders,
  documents = 0,
}: FolderContentCounts) {
  return boards + htmlPages + workbooks + folders + documents > 0;
}

function DeleteImpact({
  preview,
  recursive,
  busy,
  parentName,
  setRecursive,
}: {
  readonly preview: FolderDeletePreview;
  readonly recursive: boolean;
  readonly busy: boolean;
  readonly parentName: string;
  readonly setRecursive: (value: boolean) => void;
}) {
  if (!hasContents(preview.direct)) {
    return <p>此文件夹为空，可在回收站恢复。</p>;
  }

  const description = recursive
    ? '此文件夹和其中的 ' + countContents(preview.recursive) + '将一起移到回收站，可整组恢复。'
    : countContents(preview.direct) + '将移到' + parentName + '。';

  return (
    <>
      <p aria-live="polite">{description}</p>
      <Checkbox
        checked={recursive}
        label="同时删除所有子文件夹和作品"
        disabled={busy}
        onCheckedChange={setRecursive}
      />
      {!recursive && preview.conflicts.length > 0 && (
        <MutationError
          error={'上一级已有同名子文件夹，请先更改名称：' + preview.conflicts.join('、')}
        />
      )}
    </>
  );
}

export function FolderDeleteDialog({
  folder,
  service,
  createCommandId,
  parentName,
  onClose,
  onDeleted,
  restoreFocus,
}: DeleteProps) {
  const [checked, setChecked] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [preview, setPreview] = useState<FolderDeletePreview>();
  const [loadError, setLoadError] = useState<string>();
  const command = useRef<{ id: string; version: string; recursive: boolean }>(undefined);
  const receipt = useRef<FolderDeleteResult>(undefined);
  const mutation = useFolderMutation(() => {
    if (receipt.current) {
      onDeleted(receipt.current);
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    service
      .preview(folder.folderId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setPreview(next);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => controller.abort();
  }, [folder.folderId, generation, service]);

  function handleReload() {
    setLoadError(undefined);
    setPreview(undefined);
    setGeneration((prior) => prior + 1);
  }

  const recursive = checked && preview !== undefined && hasContents(preview.direct);
  const conflict = !recursive && Boolean(preview?.conflicts.length);
  function handleRemove() {
    if (!preview || conflict) {
      return;
    }

    mutation.submit(async (signal) => {
      if (command.current?.version !== preview.version || command.current.recursive !== recursive) {
        command.current = { id: createCommandId(), version: preview.version, recursive };
      }
      try {
        receipt.current = await service.delete(
          {
            folderId: folder.folderId,
            recursive,
            expectedVersion: preview.version,
            commandId: command.current.id,
          },
          signal,
        );
      } catch (error) {
        const status = error instanceof Error && 'status' in error ? error.status : undefined;
        if (signal.aborted) {
          throw error;
        }

        if (status === 409 || status === 404) {
          handleReload();
          if (status === 409) {
            throw new Error('目录内容已变化，请核对最新影响范围。', { cause: error });
          }
        }
        if (status === 403) {
          throw new Error(recursive ? '你无权回收此文件夹中的全部作品。' : '你无权删除此文件夹。', {
            cause: error,
          });
        }

        throw error;
      }
    }, '删除文件夹失败。');
  }

  const close = () => mutation.requestClose(onClose);
  return (
    <div className="studio-workbench-rename-dialog">
      <Dialog
        open
        title={'删除文件夹「' + (preview?.folder.name ?? folder.name) + '」？'}
        closeLabel="关闭弹窗"
        dismissPolicy={{ backdrop: !mutation.busy, escape: !mutation.busy }}
        restoreFocus={restoreFocus}
        onRequestClose={close}
      >
        <MutationError error={loadError || mutation.error} />
        {loadError && <Button label="重新读取" onActivate={handleReload} />}
        {!preview && !loadError && <p role="status">正在读取文件夹内容…</p>}
        {preview && (
          <DeleteImpact
            preview={preview}
            recursive={recursive}
            busy={mutation.busy}
            parentName={parentName(preview.parentFolderId)}
            setRecursive={setChecked}
          />
        )}
        <div className="studio-workbench-rename-actions">
          <Button label="取消" disabled={mutation.busy} onActivate={close} />
          <Button
            label={recursive ? '移到回收站' : '删除文件夹'}
            tone="danger"
            disabled={!preview || conflict || mutation.busy}
            busy={mutation.busy}
            onActivate={handleRemove}
          />
        </div>
      </Dialog>
    </div>
  );
}

export function FolderDeleteNotice({
  batch,
  service,
  createCommandId,
  dismiss,
  onRestored,
}: {
  readonly batch: DeletedCatalogFolder;
  readonly service: CatalogFolderLifecycle;
  readonly createCommandId: () => string;
  readonly dismiss: () => void;
  readonly onRestored: () => void;
}) {
  const command = useRef<string>(undefined);
  const mutation = useFolderMutation(onRestored);

  function handleUndo() {
    mutation.submit(async (signal) => {
      command.current ??= createCommandId();
      const request = { batchId: batch.batchId, commandId: command.current };
      const folder = await service.restore(request, signal).catch((cause: unknown) => {
        const status = cause instanceof Error && 'status' in cause ? cause.status : undefined;
        if (status === 409) {
          throw new Error('原位置或原成员有冲突，请检查回收站和上一级文件夹。', { cause });
        }
        if (status === 403) {
          throw new Error('当前权限无法恢复此文件夹。', { cause });
        }

        throw cause;
      });

      if (folder.folderId !== batch.folder.folderId) {
        throw new Error('恢复回执与选中的文件夹不符。');
      }
    }, '恢复文件夹失败。');
  }

  return (
    <div className="studio-workbench-folder-notice">
      <span role="status">
        {batch.recursive ? '文件夹及内容已移到回收站。' : '文件夹已删除，内容已保留。'}
      </span>
      <Button label="撤销" disabled={mutation.busy} onActivate={handleUndo} />
      <Button label="关闭提示" variant="ghost" disabled={mutation.busy} onActivate={dismiss} />
      <MutationError error={mutation.error} />
    </div>
  );
}
