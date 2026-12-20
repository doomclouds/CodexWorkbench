import { useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { catalogWorkLabels } from '../../data/catalog/index.js';
import { Button, Dialog, type DialogCloseReason } from '../../ui/base/index.js';
import type { useRecycleFolderActions } from './useRecycleFolderActions.js';

export function RecycleFolderPurge({
  actions,
  sourceDetails,
  restoreFocus,
}: {
  readonly actions: ReturnType<typeof useRecycleFolderActions>;
  readonly sourceDetails?: string;
  readonly restoreFocus: (returnToTrigger: boolean) => void;
}) {
  const returnToTrigger = useRef(true);
  const cancel = useRef<HTMLButtonElement>(null);
  const { confirmation } = actions;
  if (!confirmation) {
    return null;
  }

  const { batch } = confirmation;
  const purging = actions.activity === 'purging';
  const counts = confirmation.kind === 'ready' ? confirmation.preview.counts : undefined;
  const description =
    counts &&
    (batch.recursive
      ? `将永久删除此文件夹，以及 ${counts.folders} 个子文件夹、${counts.boards} 幅白板和 ${counts.htmlPages} 个 HTML 页面${counts.workbooks ? `、${counts.workbooks} 本工作簿` : ''}${counts.documents ? `、${counts.documents} 篇文档` : ''}。`
      : '该文件夹已解散。仅删除恢复记录，已移出的作品会保留。');

  function handleDismiss(reason: DialogCloseReason) {
    if (!purging) {
      returnToTrigger.current = reason !== 'backdrop';
      actions.closePurge();
    }
  }

  function handleRetryPreview() {
    cancel.current?.focus();
    actions.previewPurge(batch);
  }

  return (
    <Dialog
      open
      title={'永久删除「' + batch.folder.name + '」？'}
      description={description}
      closeLabel="关闭弹窗"
      initialFocus={() => cancel.current?.focus()}
      restoreFocus={() => restoreFocus(returnToTrigger.current)}
      dismissPolicy={{ escape: !purging, backdrop: !purging }}
      onRequestClose={handleDismiss}
    >
      {sourceDetails && <p className="studio-recycle-purge-target">{sourceDetails}</p>}
      {confirmation.kind === 'loading' && <p role="status">正在读取删除范围…</p>}
      {confirmation.kind === 'ready' && confirmation.preview.works.length > 0 && (
        <ul className="studio-recycle-purge-list" aria-label="随文件夹永久删除的作品">
          {confirmation.preview.works.map(({ title, kind, folderPath }, index) => (
            <li className="studio-recycle-purge-target" key={index}>
              <strong>{title}</strong>
              <br />
              {catalogWorkLabels[kind]} ·{' '}
              {folderPath.length ? folderPath.join(' / ') : '当前文件夹'}
            </li>
          ))}
        </ul>
      )}
      {counts && (
        <p className="studio-recycle-purge-target">
          {batch.recursive ? '删除后无法恢复这些内容。' : '删除后无法恢复该文件夹。'}
        </p>
      )}
      {confirmation.kind !== 'loading' && confirmation.error && (
        <p className="studio-recycle-purge-target" role="alert">
          {confirmation.error}
        </p>
      )}
      {confirmation.kind === 'failed' && confirmation.retryable && (
        <div className="studio-recycle-folder-purge-retry">
          <Button label="重新读取删除范围" onActivate={handleRetryPreview} />
        </div>
      )}
      <div className="studio-recycle-purge-actions studio-recycle-folder-purge-actions">
        <Button ref={cancel} label="取消" disabled={purging} onActivate={actions.closePurge} />
        <Button
          label={purging ? '正在删除…' : '永久删除'}
          icon={purging ? <Loader2 size={15} className="studio-recycle-spin" /> : undefined}
          tone="danger"
          disabled={purging || confirmation.kind !== 'ready'}
          onActivate={() => actions.confirmPurge()}
        />
      </div>
    </Dialog>
  );
}
