import { useEffect } from 'react';

import {
  OperationNotice,
  type OperationNoticeLevel,
  type OperationNoticeAction,
} from '../../../ui/base/index.js';
import './operation-notice.css';

export interface ShellOperationNotice {
  readonly kind: OperationNoticeLevel;
  readonly message: string;
  readonly actions?: readonly OperationNoticeAction[];
  readonly dismissible?: boolean;
}

interface OperationNoticeSlotProps {
  readonly notice: ShellOperationNotice;
  readonly onDismiss: () => void;
}

const successNoticeDuration = 6_000;

export function OperationNoticeSlot({ notice, onDismiss }: OperationNoticeSlotProps) {
  useEffect(() => {
    if (notice.kind !== 'success') {
      return;
    }

    const timer = setTimeout(onDismiss, successNoticeDuration);

    return () => clearTimeout(timer);
  }, [notice, onDismiss]);

  const placement = notice.kind === 'success' ? 'toast' : 'banner';

  return (
    <div className="studio-shell-operation-notice" data-placement={placement}>
      <OperationNotice
        id="studio-operation-notice"
        level={notice.kind}
        message={notice.message}
        presentation={placement}
        actions={notice.actions}
        dismissible={notice.dismissible ?? true}
        dismissLabel={notice.kind === 'error' ? '关闭错误' : '关闭通知'}
        onDismiss={onDismiss}
      />
    </div>
  );
}
