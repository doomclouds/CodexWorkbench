import { useEffect, useEffectEvent, useRef, useState } from 'react';

import type {
  BoardSharingService,
  BoardSharingState,
  InvitationRole,
  SharingCommand,
  SharingOperation,
  SharingReceipt,
} from '../../data/sharing/index.js';
import { rejectionMessages } from './sharing-labels.js';

export interface SharingControls {
  readonly boardId: string;
  readonly service: BoardSharingService;
  readonly createCommandId: () => string;
  readonly copyLink: (url: string) => Promise<void>;
  readonly onLanSharingChange?: (active: boolean) => void;
  readonly subscribeMemberPresence?: (listener: () => void) => () => void;
}

export interface SharingConfirmation {
  readonly title: string;
  readonly description: string;
  readonly label: string;
  readonly operation: SharingOperation;
  readonly trigger: HTMLButtonElement;
}

export interface SharingActions {
  readonly locked: boolean;
  readonly onUpdate: (operation: SharingOperation, copy?: CopyOnApply) => void;
  readonly onConfirm: (confirmation: SharingConfirmation) => void;
  readonly onCopy: (url: string, trigger: HTMLButtonElement) => void;
  readonly copiedUrl?: string;
}

export interface SharingListProps {
  readonly state: BoardSharingState;
  readonly actions: SharingActions;
}

interface PendingSharingCommand {
  readonly command: SharingCommand;
  readonly copy?: CopyOnApply;
}

interface CopyOnApply {
  readonly role: InvitationRole;
  readonly trigger: HTMLButtonElement;
}

interface ManualLinkCopy {
  readonly url: string;
  readonly trigger: HTMLButtonElement;
  readonly description: string;
}

function formatFailure(error: unknown, message: string) {
  return error instanceof Error && error.message ? message + ' ' + error.message : message;
}

export function useBoardSharing(
  {
    boardId,
    service,
    createCommandId,
    copyLink,
    onLanSharingChange,
    subscribeMemberPresence,
  }: SharingControls,
  open: boolean,
) {
  const [snapshot, setSnapshot] = useState<BoardSharingState>();
  const [pending, setPending] = useState<PendingSharingCommand>();
  const [notice, setNotice] = useState<string>();
  const [copiedLink, setCopiedLink] = useState<{ url: string }>();
  const [manualLink, setManualLink] = useState<ManualLinkCopy>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memberPresenceVersion, setMemberPresenceVersion] = useState(0);
  const lifetime = useRef<AbortController>(undefined);
  const readNumber = useRef(0);
  const executing = useRef(false);
  const readMemberPresenceVersion = useRef(0);

  async function refresh(signal = lifetime.current?.signal, background = false) {
    if (!signal || signal.aborted) {
      return;
    }

    const request = ++readNumber.current;
    if (!background) {
      setLoading(true);
    }
    try {
      const next = await service.getBoardSharing(boardId, signal);
      if (!signal.aborted && request === readNumber.current) {
        setSnapshot(next);
        onLanSharingChange?.(next.enabled && next.scope === 'lan' && Boolean(next.memberUrl));
        return next;
      }
    } catch (error) {
      if (!signal.aborted && request === readNumber.current && !background) {
        setSnapshot(undefined);
        setNotice(formatFailure(error, '读取分享设置失败，请重试。'));
      }
    } finally {
      if (!signal.aborted && request === readNumber.current) {
        setLoading(false);
      }
    }
  }

  function reportFailure(error: unknown) {
    if (!lifetime.current?.signal.aborted) {
      setNotice(formatFailure(error, '分享操作未能完成。'));
    }
  }

  function readSharing() {
    refresh().catch(reportFailure);
  }

  const refreshOnPresenceChange = useEffectEvent(() => {
    refresh(undefined, true).catch(reportFailure);
  });
  const observeLanSharing = onLanSharingChange !== undefined;
  const refreshForView = useEffectEvent(() => {
    if (open) {
      readSharing();
    } else if (observeLanSharing) {
      refresh(undefined, true).catch(reportFailure);
    }
  });

  useEffect(() => {
    const current = new AbortController();
    lifetime.current = current;
    return () => current.abort();
  }, [boardId, service]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        refreshForView();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [boardId, observeLanSharing, open, service]);

  useEffect(() => {
    if (open) {
      return subscribeMemberPresence?.(() => setMemberPresenceVersion((version) => version + 1));
    }
  }, [open, subscribeMemberPresence]);

  const canReadMembers = open && snapshot?.role === 'owner';
  useEffect(() => {
    const idle = !busy && !loading;
    const invalidated = readMemberPresenceVersion.current !== memberPresenceVersion;
    if (canReadMembers && idle && invalidated) {
      readMemberPresenceVersion.current = memberPresenceVersion;
      refreshOnPresenceChange();
    }
  }, [busy, canReadMembers, loading, memberPresenceVersion]);

  useEffect(() => {
    if (copiedLink) {
      const timeout = setTimeout(() => setCopiedLink(undefined), 2000);
      return () => clearTimeout(timeout);
    }
  }, [copiedLink]);

  async function copy(url: string, trigger: HTMLButtonElement) {
    const signal = lifetime.current?.signal;
    try {
      await copyLink(url);
      if (!signal?.aborted && trigger.isConnected) {
        setCopiedLink({ url });
      }
    } catch (error) {
      if (!signal?.aborted && trigger.isConnected) {
        setCopiedLink(undefined);
        setManualLink({
          url,
          trigger,
          description: formatFailure(error, '浏览器未能自动复制，请复制下面的邀请链接。'),
        });
      }
    }
  }

  async function applyReceipt(
    receipt: SharingReceipt,
    deferredCopy: CopyOnApply | undefined,
    signal: AbortSignal,
  ) {
    setPending(undefined);

    if (receipt.kind === 'rejected') {
      setNotice(rejectionMessages[receipt.reason]);
      await refresh(signal);
      return false;
    }

    const current = await refresh(signal);
    if (current && deferredCopy) {
      const url = current.links.find(
        ({ role, enabled }) => enabled && role === deferredCopy.role,
      )?.url;

      if (url) {
        await copy(url, deferredCopy.trigger);
      }
    }

    return true;
  }

  async function submit(entry: PendingSharingCommand, retry: boolean) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || executing.current) {
      return false;
    }

    executing.current = true;
    setBusy(true);
    setNotice(undefined);

    try {
      const receipt = retry
        ? await service.retryBoardSharing(entry.command, signal)
        : await service.updateBoardSharing(entry.command, signal);

      return !signal.aborted && (await applyReceipt(receipt, entry.copy, signal));
    } catch (error) {
      if (signal.aborted) {
        return false;
      }

      setPending(entry);
      setNotice(formatFailure(error, '分享操作结果未知，请重试原操作。'));
      return false;
    } finally {
      executing.current = false;
      if (!signal.aborted) {
        setBusy(false);
      }
    }
  }

  async function update(operation: SharingOperation, deferredCopy?: CopyOnApply) {
    const unavailable = loading || pending;
    if (snapshot?.role !== 'owner' || unavailable) {
      return false;
    }

    const command = {
      boardId,
      commandId: createCommandId(),
      expectedVersion: snapshot.version,
      operation,
    };

    return submit({ command, copy: deferredCopy }, false);
  }

  async function retry() {
    return pending ? submit(pending, true) : false;
  }

  function requestUpdate(operation: SharingOperation, deferredCopy?: CopyOnApply) {
    update(operation, deferredCopy).catch(reportFailure);
  }

  function copyInvitation(url: string, trigger: HTMLButtonElement) {
    copy(url, trigger).catch(reportFailure);
  }

  return {
    snapshot,
    notice,
    copiedUrl: open ? copiedLink?.url : undefined,
    manualLink,
    loading,
    busy,
    pending,
    readSharing,
    update,
    requestUpdate,
    retry,
    dismissManualLink: () => setManualLink(undefined),
    copyInvitation,
    reportFailure,
  };
}
