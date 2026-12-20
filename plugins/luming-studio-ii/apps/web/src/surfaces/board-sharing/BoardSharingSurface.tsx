import { X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { AnchoredPopover, Button, Dialog, Tabs, type ButtonHandle } from '../../ui/base/index.js';
import { GeneralAccess, SharingInvitations } from './sharing-invitations.js';
import { listenerFailureMessages } from './sharing-labels.js';
import { SharingMembers } from './sharing-members.js';
import {
  useBoardSharing,
  type SharingConfirmation,
  type SharingControls,
} from './use-board-sharing.js';
import './board-sharing.css';

export interface BoardSharingSurfaceProps extends SharingControls {
  readonly anchor: Element | null;
  readonly title: string;
  readonly exportContent?: ReactNode;
  readonly onRequestClose: () => void;
  readonly restoreFocus: () => void;
}

export function BoardSharingSurface(props: BoardSharingSurfaceProps) {
  const { anchor, title, exportContent, onRequestClose, restoreFocus } = props;
  const cancelButton = useRef<ButtonHandle>(null);
  const input = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState('share');
  const [confirmation, setConfirmation] = useState<SharingConfirmation>();
  const closeButton = useRef<ButtonHandle>(null);
  const membersPanel = useRef<HTMLElement>(null);
  const [returningMember, setReturningMember] = useState<string>();
  const open = Boolean(anchor);
  const sharing = useBoardSharing(props, open);
  const showExport = sharing.snapshot?.role === 'owner' && exportContent;

  useLayoutEffect(() => {
    if (confirmation || !returningMember) {
      return;
    }

    const rows = membersPanel.current?.querySelectorAll<HTMLElement>('[data-sharing-member]');
    const row = Array.from(rows ?? []).find(
      (element) => element.dataset.sharingMember === returningMember,
    );
    const target = row?.querySelector<HTMLButtonElement>('button:not(:disabled)');
    if (target) {
      target.focus();
    } else {
      closeButton.current?.focus();
    }
  }, [confirmation, returningMember]);
  function renderShareBody() {
    const {
      snapshot,
      loading,
      busy,
      pending,
      notice,
      copiedUrl,
      readSharing,
      requestUpdate,
      copyInvitation,
      retry,
    } = sharing;
    const owner = snapshot?.role === 'owner';
    const listenerUnavailable = owner && snapshot.enabled && !snapshot.memberUrl;
    const actions = {
      locked: loading || busy || Boolean(pending),
      onUpdate: requestUpdate,
      onConfirm: (value: SharingConfirmation) => {
        setReturningMember(undefined);
        setConfirmation(value);
      },
      onCopy: copyInvitation,
      copiedUrl,
    };
    const unread = loading ? (
      <p role="status">正在读取分享设置…</p>
    ) : (
      <Button label="重新读取" onActivate={readSharing} />
    );

    return (
      <div className="board-sharing__scroll">
        {notice && !confirmation ? (
          <p className="board-sharing__notice" role="alert">
            {notice}
          </p>
        ) : null}
        {pending && !confirmation ? (
          <Button
            label="重试原操作"
            disabled={busy}
            onActivate={() => {
              retry().catch(sharing.reportFailure);
            }}
          />
        ) : null}
        {snapshot ? (
          <>
            {owner && (
              <>
                <SharingMembers state={snapshot} actions={actions} />
                <GeneralAccess state={snapshot} actions={actions} />
              </>
            )}
            {listenerUnavailable ? (
              <div className="board-sharing__section">
                <p className="board-sharing__notice" role="status">
                  {listenerFailureMessages[snapshot.listenerFailure ?? 'startupFailed']}
                </p>
                <Button
                  label="重试分享监听"
                  disabled={actions.locked}
                  onActivate={() => requestUpdate({ kind: 'setScope', scope: snapshot.scope })}
                />
              </div>
            ) : null}
            <SharingInvitations state={snapshot} actions={actions} />
          </>
        ) : (
          unread
        )}
      </div>
    );
  }

  function close(restore = true) {
    if (confirmation || sharing.manualLink) {
      return;
    }

    setTab('share');
    onRequestClose();
    if (restore) {
      restoreFocus();
    }
  }

  function restoreTrigger(trigger: HTMLButtonElement) {
    if (trigger.isConnected && !trigger.disabled) {
      trigger.focus();
    } else {
      closeButton.current?.focus();
    }
  }

  function renderConfirmation(current: SharingConfirmation) {
    const close = () => setConfirmation(undefined);
    async function handleConfirm() {
      const success = sharing.pending
        ? await sharing.retry()
        : await sharing.update(current.operation);

      if (success) {
        if (
          current.operation.kind === 'removeMember' ||
          current.operation.kind === 'forgetMember'
        ) {
          setReturningMember(current.operation.actorId);
        }
        close();
      }
    }

    return (
      <Dialog
        open
        title={current.title}
        description={current.description}
        closeLabel="关闭"
        initialFocus={() => cancelButton.current?.focus()}
        restoreFocus={() => restoreTrigger(current.trigger)}
        dismissPolicy={{ backdrop: false, escape: !sharing.busy }}
        onRequestClose={() => {
          if (!sharing.busy) {
            close();
          }
        }}
      >
        {sharing.notice && (
          <p className="board-sharing__notice" role="alert">
            {sharing.notice}
          </p>
        )}
        <div className="board-sharing__confirmation">
          <Button ref={cancelButton} label="取消" disabled={sharing.busy} onActivate={close} />
          <Button
            label={sharing.pending ? '重试原操作' : current.label}
            variant="primary"
            tone={
              current.operation.kind === 'forgetMember' || current.operation.kind === 'removeMember'
                ? 'danger'
                : undefined
            }
            disabled={sharing.busy}
            onActivate={() => {
              handleConfirm().catch(sharing.reportFailure);
            }}
          />
        </div>
      </Dialog>
    );
  }

  function renderManualLink({ url, description, trigger }: NonNullable<typeof sharing.manualLink>) {
    function focusLink() {
      input.current?.focus();
      input.current?.select();
    }

    return (
      <Dialog
        open
        title="复制链接"
        description={description}
        closeLabel="关闭"
        initialFocus={focusLink}
        restoreFocus={() => restoreTrigger(trigger)}
        onRequestClose={sharing.dismissManualLink}
      >
        <input
          className="board-sharing__manual-link"
          ref={input}
          aria-label="邀请链接"
          value={url}
          readOnly
        />
      </Dialog>
    );
  }

  const shareBody = renderShareBody();
  return (
    <AnchoredPopover
      open={open}
      anchor={anchor}
      label="分享"
      placement="bottom"
      align="end"
      arrow
      initialFocus={() => closeButton.current?.focus()}
      onRequestClose={(reason) => close(reason !== 'outside-press')}
    >
      <section className="board-sharing" ref={membersPanel}>
        <header className="board-sharing__header">
          <h2>{title || '分享白板'}</h2>
          <Button
            ref={closeButton}
            label="关闭分享"
            iconOnly
            variant="ghost"
            icon={<X size={18} />}
            onActivate={() => close()}
          />
        </header>
        {showExport ? (
          <Tabs
            label="分享与导出"
            value={tab}
            items={[
              { id: 'share', label: '分享', panel: shareBody },
              { id: 'export', label: '导出', panel: tab === 'export' ? exportContent : null },
            ]}
            onValueChange={setTab}
          />
        ) : (
          shareBody
        )}
        {confirmation && renderConfirmation(confirmation)}
        {sharing.manualLink && renderManualLink(sharing.manualLink)}
      </section>
    </AnchoredPopover>
  );
}
