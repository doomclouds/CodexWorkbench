import { useEffect, useEffectEvent, useRef } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import type {
  CatalogFolderLifecycle,
  CatalogHtmlPageActions,
  CatalogManagementService,
} from '../../data/catalog/index.js';
import {
  Button,
  Dialog,
  OperationNotice,
  StatePanel,
  type DialogCloseReason,
} from '../../ui/base/index.js';
import {
  RecycleBinCards,
  RecycleSelection,
  type DeleteRecycleTargets,
  type RenderRecycleThumbnail,
} from './RecycleBinCards.js';
import {
  RecycleBinToolbar,
  type RecycleBinPreferences,
  type RecycleSearchExpansion,
} from './RecycleBinToolbar.js';
import { toRecycleTarget, type PurgeScope } from './recycle-bin-commands.js';
import { useRecycleBinActions } from './useRecycleBinActions.js';
import { useRecycleBinDirectory } from './useRecycleBinDirectory.js';
import { RecycleFolders, useRecycleFolders } from './RecycleFolders.js';
import './recycle-bin.css';

export interface RecycleBinSurfaceProps {
  readonly management?: CatalogManagementService;
  readonly folderLifecycle?: CatalogFolderLifecycle;
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly createCommandId: () => string;
  readonly onBack: () => void;
  readonly preferences: RecycleBinPreferences;
  readonly renderThumbnail?: RenderRecycleThumbnail;
  readonly initialQuery?: string;
  readonly onQueryChange?: (query: string) => void;
  readonly searchExpansion?: RecycleSearchExpansion;
}

interface LiveRecycleBinProps extends RecycleBinSurfaceProps {
  readonly management: CatalogManagementService;
}

type Directory = ReturnType<typeof useRecycleBinDirectory>;
type Actions = ReturnType<typeof useRecycleBinActions>;

interface PurgeDialogProps {
  readonly scope: PurgeScope;
  readonly worksOnly: boolean;
  readonly purging: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly restoreFocus: (returnToTrigger: boolean) => void;
}

function PurgeDialog({
  scope,
  worksOnly,
  purging,
  onCancel,
  onConfirm,
  restoreFocus,
}: PurgeDialogProps) {
  const returnToTrigger = useRef(true);
  const quantity = scope.targets.length;
  const single = quantity === 1 ? scope.targets[0]?.title : undefined;
  const emptyLabel = worksOnly ? '清空单独回收的作品' : '清空回收站';
  const confirmLabel = scope.all ? emptyLabel : '永久删除';

  function handleDismiss(reason: DialogCloseReason) {
    returnToTrigger.current = reason !== 'backdrop';
    onCancel();
  }

  return (
    <Dialog
      open
      title={scope.all ? confirmLabel : '永久删除作品'}
      description={'将永久删除 ' + quantity + ' 项作品，此操作无法恢复。'}
      closeLabel="关闭弹窗"
      restoreFocus={() => restoreFocus(returnToTrigger.current)}
      dismissPolicy={{ escape: !purging, backdrop: !purging }}
      onRequestClose={handleDismiss}
    >
      {single && <p className="studio-recycle-purge-target">{single}</p>}
      <div className="studio-recycle-purge-actions">
        <Button label="取消" disabled={purging} onActivate={onCancel} />
        <Button
          label={purging ? '正在删除…' : confirmLabel}
          icon={
            purging ? <Loader2 size={15} className="studio-recycle-spin" /> : <Trash2 size={15} />
          }
          tone="danger"
          disabled={purging}
          onActivate={onConfirm}
        />
      </div>
    </Dialog>
  );
}

function RecycleFeedback({ actions }: { readonly actions: Actions }) {
  const { notice, failures, dismissNotice } = actions;
  const dismiss = useEffectEvent(dismissNotice);

  useEffect(() => {
    if (notice?.kind !== 'success') {
      return;
    }

    const timer = setTimeout(dismiss, 6_000);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <>
      {notice && (
        <div className={notice.kind === 'success' ? 'studio-recycle-toast' : undefined}>
          <OperationNotice
            id="recycle-bin-feedback"
            level={notice.kind}
            message={notice.message}
            presentation={notice.kind === 'success' ? 'toast' : 'banner'}
            dismissible
            onDismiss={dismissNotice}
          />
        </div>
      )}
      {failures.length > 0 && (
        <div className="studio-recycle-failures" role="alert">
          <strong>
            {failures.length} 项作品未删除
            {failures.every(({ target }) => actions.selected.has(target.key))
              ? '，已保留选择。'
              : '。'}
          </strong>
          <ul>
            {failures.map(({ target, message }) => (
              <li key={target.key}>
                <span>{target.title}</span>
                <span>{message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function RecycleResults({
  directory,
  showEmpty,
  actions,
  layout,
  onDelete,
  renderThumbnail,
}: {
  readonly directory: Directory;
  readonly showEmpty: boolean;
  readonly actions: Actions;
  readonly layout: RecycleBinPreferences['layout'];
  readonly onDelete: DeleteRecycleTargets;
  readonly renderThumbnail?: RenderRecycleThumbnail;
}) {
  if (directory.status === 'loading' && !directory.works.length) {
    return (
      <div className="studio-recycle-empty" role="status">
        <Loader2 size={26} className="studio-recycle-spin" />
        <p>正在读取作品</p>
      </div>
    );
  }
  if (directory.status === 'failed' && !directory.works.length) {
    return (
      <StatePanel
        kind="error"
        title={directory.error ?? '无法读取回收站。'}
        action={<Button label="重试" onActivate={directory.retry} />}
      />
    );
  }

  if (!directory.works.length) {
    if (!showEmpty) {
      return null;
    }

    return (
      <div className="studio-recycle-empty">
        <Trash2 size={32} />
        <h3>{directory.query ? '没有找到匹配的作品' : '回收站为空'}</h3>
        <p>{directory.query ? '试试其他名称。' : '移入回收站的作品可以在这里恢复。'}</p>
      </div>
    );
  }

  const disabled = Boolean(actions.activity);
  const loading = directory.status === 'loading';
  const failed = directory.status === 'failed';
  const retryLabel = directory.nextCursor ? '重试加载更多' : '重试';

  return (
    <div aria-busy={loading}>
      <RecycleBinCards
        works={directory.works}
        selected={actions.selected}
        layout={layout}
        busy={disabled}
        onSelect={actions.toggleSelection}
        onRestore={actions.restore}
        onDelete={onDelete}
        renderThumbnail={failed ? undefined : renderThumbnail}
      />
      {(failed || directory.nextCursor) && (
        <div className="studio-recycle-pagination">
          {failed && <p role="alert">{directory.error || '无法读取回收站。'}</p>}
          <Button
            label={failed ? retryLabel : '加载更多'}
            disabled={disabled || loading}
            onActivate={failed ? directory.retry : directory.loadMore}
          />
        </div>
      )}
    </div>
  );
}

function LiveRecycleBin({
  management,
  folderLifecycle,
  htmlPages,
  createCommandId,
  onBack,
  preferences,
  renderThumbnail,
  initialQuery,
  onQueryChange,
  searchExpansion,
}: LiveRecycleBinProps) {
  const directory = useRecycleBinDirectory(management, initialQuery, Boolean(htmlPages));
  const folderDirectory = useRecycleFolders(directory.query, folderLifecycle);
  const actions = useRecycleBinActions({
    works: directory.works,
    management,
    htmlPages,
    createCommandId,
    refresh: directory.refresh,
  });
  const folderList = folderDirectory.list;
  const worksOnly =
    Boolean(folderLifecycle) && (folderList.kind !== 'ready' || folderList.batches.length > 0);
  const showEmpty =
    !folderLifecycle || (folderList.kind === 'ready' && folderDirectory.matches.length === 0);
  const busy = Boolean(actions.activity);
  const replacingResults = directory.status === 'loading' && directory.nextCursor === undefined;
  const visible = directory.works.map(toRecycleTarget).filter(({ canManage }) => canManage);
  const emptyButton = useRef<HTMLButtonElement>(null);
  const confirmationTrigger = useRef<HTMLButtonElement>(null);

  function handleChangeQuery(query: string) {
    actions.resetQueryState();
    directory.changeQuery(query);
    onQueryChange?.(query);
  }

  function handleConfirmDeletion(
    targets: Parameters<DeleteRecycleTargets>[0],
    trigger: HTMLButtonElement,
  ) {
    confirmationTrigger.current = trigger;
    actions.confirmSelected(targets);
  }

  function handleConfirmSelected(trigger: HTMLButtonElement) {
    const selection = visible.filter(({ key }) => actions.selected.has(key));
    handleConfirmDeletion(selection, trigger);
  }

  function handlePrepareEmpty(trigger: HTMLButtonElement) {
    confirmationTrigger.current = trigger;
    actions.prepareEmpty();
  }

  function restorePurgeFocus(returnToTrigger: boolean) {
    const trigger = confirmationTrigger.current;
    confirmationTrigger.current = null;
    if (!returnToTrigger) {
      trigger?.blur();
      return;
    }

    if (trigger?.isConnected && !trigger.disabled) {
      trigger.focus();
    } else {
      emptyButton.current?.focus();
    }
  }

  return (
    <>
      <RecycleBinToolbar
        query={directory.query}
        busy={busy}
        available
        preferences={preferences}
        onBack={onBack}
        emptyButton={emptyButton}
        worksOnly={worksOnly}
        onQueryChange={handleChangeQuery}
        searchExpansion={searchExpansion}
        onEmpty={handlePrepareEmpty}
      />
      <section aria-label="回收站作品">
        {(visible.length > 0 || actions.selected.size > 0) && (
          <RecycleSelection
            visible={visible}
            selected={actions.selected}
            busy={busy || replacingResults}
            onSelect={actions.toggleSelection}
            onClear={actions.clearSelection}
            onDelete={handleConfirmSelected}
          />
        )}
        <RecycleFeedback actions={actions} />
        {folderLifecycle && (
          <RecycleFolders
            service={folderLifecycle}
            createCommandId={createCommandId}
            directory={folderDirectory}
            onRestored={directory.refresh}
          />
        )}
        <RecycleResults
          showEmpty={showEmpty}
          directory={directory}
          actions={actions}
          layout={preferences.layout}
          onDelete={handleConfirmDeletion}
          renderThumbnail={renderThumbnail}
        />
        {actions.confirmation && (
          <PurgeDialog
            scope={actions.confirmation}
            worksOnly={worksOnly}
            purging={actions.activity === 'purging'}
            onCancel={actions.cancelConfirmation}
            onConfirm={actions.deleteConfirmed}
            restoreFocus={restorePurgeFocus}
          />
        )}
      </section>
    </>
  );
}

export function RecycleBinSurface({
  management,
  folderLifecycle,
  htmlPages,
  createCommandId,
  onBack,
  preferences,
  renderThumbnail,
  ...search
}: RecycleBinSurfaceProps) {
  return (
    <main className="studio-recycle-bin" data-studio-theme={preferences.resolvedTheme}>
      <div className="studio-recycle-main">
        {management ? (
          <LiveRecycleBin
            management={management}
            folderLifecycle={folderLifecycle}
            htmlPages={htmlPages}
            createCommandId={createCommandId}
            onBack={onBack}
            preferences={preferences}
            renderThumbnail={renderThumbnail}
            {...search}
          />
        ) : (
          <>
            <RecycleBinToolbar
              query=""
              busy={false}
              available={false}
              preferences={preferences}
              onBack={onBack}
            />
            <StatePanel kind="error" title="回收站暂不可用" />
          </>
        )}
      </div>
    </main>
  );
}
