import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import type {
  CatalogFolderLifecycle,
  CatalogManagementService,
  DeletedCatalogFolder,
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
import type { PurgeScope, RecycleServices } from './recycle-bin-commands.js';
import { useRecycleBinActions } from './useRecycleBinActions.js';
import { useRecycleBinDirectory } from './useRecycleBinDirectory.js';
import { RecycleFolders, describeSameNameBatch, useRecycleFolders } from './RecycleFolders.js';
import { RecycleFolderPurge } from './RecycleFolderPurge.js';
import { describeRecycleWork, RecycleListHeader, worksWithMatchingDetails } from './RecycleRows.js';
import { useRecycleFolderActions } from './useRecycleFolderActions.js';
import './recycle-bin.css';

export interface RecycleBinSurfaceProps extends Partial<RecycleServices> {
  readonly folderLifecycle?: CatalogFolderLifecycle;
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

type Actions = ReturnType<typeof useRecycleBinActions>;

interface PurgeFocusTarget {
  readonly trigger: HTMLButtonElement | null;
  readonly fallback: RefObject<HTMLButtonElement | null>;
}

interface PurgeDialogProps {
  readonly scope: PurgeScope;
  readonly matchingDetails: ReadonlySet<string>;
  readonly worksOnly: boolean;
  readonly purging: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
  readonly restoreFocus: (returnToTrigger: boolean) => void;
}

function PurgeDialog({
  scope,
  matchingDetails,
  worksOnly,
  purging,
  onCancel,
  onConfirm,
  restoreFocus,
}: PurgeDialogProps) {
  const returnToTrigger = useRef(true);
  const quantity = scope.targets.length;
  const scopeMatchingDetails = worksWithMatchingDetails(scope.targets);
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
      {scope.all && (
        <p className="studio-recycle-purge-target">
          清空范围包括所有页面，不受当前搜索条件限制。
          {worksOnly && '随文件夹一起回收的作品不在此范围内。'}
        </p>
      )}
      <ul className="studio-recycle-purge-list" aria-label="待永久删除的作品">
        {scope.targets.map((target) => (
          <li className="studio-recycle-purge-target" key={target.key}>
            <strong>{target.title}</strong>
            <br />
            {describeRecycleWork(
              target,
              matchingDetails.has(target.key) || scopeMatchingDetails.has(target.key),
            )}
          </li>
        ))}
      </ul>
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

function LiveRecycleBin(props: LiveRecycleBinProps) {
  const {
    folderLifecycle,
    createCommandId,
    onBack,
    preferences,
    renderThumbnail,
    initialQuery,
    onQueryChange,
    searchExpansion,
  } = props;
  const directory = useRecycleBinDirectory(props, initialQuery);
  const { targets } = directory;
  const folderDirectory = useRecycleFolders(directory.query, folderLifecycle);
  const actions = useRecycleBinActions({
    targets,
    services: props,
    createCommandId,
    refresh: directory.refresh,
  });
  const folderActions = useRecycleFolderActions({
    service: folderLifecycle,
    createCommandId,
    refreshFolders: folderDirectory.refresh,
    refreshWorks: directory.refresh,
  });
  const folderList = folderDirectory.list;
  const worksOnly =
    Boolean(folderLifecycle) && (folderList.kind !== 'ready' || folderList.batches.length > 0);
  const showEmpty =
    !folderLifecycle || (folderList.kind === 'ready' && folderDirectory.matches.length === 0);
  const busy = Boolean(actions.activity || folderActions.activity || folderActions.confirmation);
  const compactList =
    preferences.layout === 'list' && (folderDirectory.matches.length > 0 || targets.length > 0);
  const replacingResults = directory.status === 'loading' && directory.nextCursor === undefined;
  const matchingDetails = useMemo(() => worksWithMatchingDetails(targets), [targets]);
  const backButton = useRef<HTMLButtonElement>(null);
  const emptyButton = useRef<HTMLButtonElement>(null);
  const confirmationTrigger = useRef<HTMLButtonElement>(null);
  const deferredPurgeFocus = useRef<PurgeFocusTarget>(undefined);
  const canRestorePurgeFocus = !busy && !actions.confirmation;

  useLayoutEffect(() => {
    const target = deferredPurgeFocus.current;
    if (!target || !canRestorePurgeFocus) {
      return;
    }

    deferredPurgeFocus.current = undefined;
    const { trigger, fallback } = target;
    if (trigger?.isConnected && !trigger.disabled) {
      trigger.focus();
      if (trigger.ownerDocument.activeElement === trigger) {
        return;
      }
    }

    fallback.current?.focus();
  }, [canRestorePurgeFocus]);

  function handleChangeQuery(query: string) {
    if (query === directory.query) {
      return;
    }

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

  function handleConfirmFolderPurge(batch: DeletedCatalogFolder, trigger: HTMLButtonElement) {
    confirmationTrigger.current = trigger;
    folderActions.previewPurge(batch);
  }

  function handlePrepareEmpty(trigger: HTMLButtonElement) {
    confirmationTrigger.current = trigger;
    actions.prepareEmpty(worksOnly);
  }

  function restorePurgeFocus(returnToTrigger: boolean, fallback = emptyButton) {
    const trigger = confirmationTrigger.current;
    confirmationTrigger.current = null;
    if (!returnToTrigger) {
      trigger?.blur();
      return;
    }

    deferredPurgeFocus.current = { trigger, fallback };
  }

  function renderResults() {
    if (directory.status === 'loading' && !targets.length) {
      return (
        <div className="studio-recycle-empty" role="status">
          <Loader2 size={26} className="studio-recycle-spin" />
          <p>正在读取作品</p>
        </div>
      );
    }
    if (directory.status === 'failed' && !targets.length) {
      return (
        <StatePanel
          kind="error"
          title={directory.error ?? '无法读取回收站。'}
          action={<Button label="重试" onActivate={directory.retry} />}
        />
      );
    }

    if (!targets.length) {
      if (!showEmpty) {
        return null;
      }

      const searchHint = folderLifecycle
        ? '搜索范围包括单独回收的作品名称和已回收的文件夹名称。随文件夹一起回收的作品请按文件夹名称查找。'
        : '试试其他名称。';

      return (
        <div className="studio-recycle-empty">
          <h3>{directory.query ? '没有找到匹配的作品' : '回收站为空'}</h3>
          <p>{directory.query ? searchHint : '移入回收站的作品可以在这里恢复。'}</p>
        </div>
      );
    }

    const loading = directory.status === 'loading';
    const failed = directory.status === 'failed';
    const retryLabel = directory.nextCursor ? '重试加载更多' : '重试';

    return (
      <div aria-busy={loading}>
        <RecycleBinCards
          targets={targets}
          matchingDetails={matchingDetails}
          actions={actions}
          layout={preferences.layout}
          busy={busy}
          onDelete={handleConfirmDeletion}
          renderThumbnail={renderThumbnail}
        />
        {(failed || directory.nextCursor) && (
          <div className="studio-recycle-pagination">
            {failed && <p role="alert">{directory.error || '无法读取回收站。'}</p>}
            <Button
              label={failed ? retryLabel : '加载更多'}
              disabled={busy || loading}
              onActivate={failed ? directory.retry : directory.loadMore}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <RecycleBinToolbar
        query={directory.query}
        busy={busy}
        available
        preferences={preferences}
        onBack={onBack}
        backButton={backButton}
        emptyButton={emptyButton}
        worksOnly={worksOnly}
        onQueryChange={handleChangeQuery}
        searchExpansion={searchExpansion}
        onEmpty={handlePrepareEmpty}
      />
      <section aria-label="回收站作品">
        {(actions.visible.length > 0 || actions.selected.size > 0) && (
          <RecycleSelection
            actions={actions}
            busy={busy || replacingResults}
            onDelete={handleConfirmDeletion}
          />
        )}
        <RecycleFeedback actions={actions} />
        <div className={compactList ? 'studio-recycle-list' : undefined}>
          {compactList && <RecycleListHeader />}
          {folderLifecycle && (
            <RecycleFolders
              directory={folderDirectory}
              actions={folderActions}
              busy={busy}
              onPurge={handleConfirmFolderPurge}
            />
          )}
          {renderResults()}
        </div>
        {folderActions.confirmation && (
          <RecycleFolderPurge
            actions={folderActions}
            sourceDetails={describeSameNameBatch(
              folderActions.confirmation.batch,
              folderList.batches,
            )}
            restoreFocus={(returnToTrigger) => restorePurgeFocus(returnToTrigger, backButton)}
          />
        )}
        {actions.confirmation && (
          <PurgeDialog
            scope={actions.confirmation}
            matchingDetails={matchingDetails}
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

export function RecycleBinSurface(props: RecycleBinSurfaceProps) {
  const { management, preferences, onBack } = props;
  return (
    <main className="studio-recycle-bin" data-studio-theme={preferences.resolvedTheme}>
      <div className="studio-recycle-main">
        {management ? (
          <LiveRecycleBin {...props} management={management} />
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
