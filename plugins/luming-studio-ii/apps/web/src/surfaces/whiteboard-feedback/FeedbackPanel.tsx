import { MessageSquare, X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button, NotePanelHeading, StatusText } from '../../ui/base/index.js';
import { FeedbackPopup } from './FeedbackPopup.js';
import type { useFeedbackCommand } from './use-feedback-command.js';

interface FeedbackSaveNoticeProps {
  readonly command: Pick<ReturnType<typeof useFeedbackCommand>, 'progress' | 'retry' | 'check'>;
}

interface FeedbackPanelProps extends FeedbackSaveNoticeProps {
  readonly anchor?: HTMLElement | null;
  readonly canvas: RefObject<HTMLDivElement | null>;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
  readonly children: ReactNode;
}

export function FeedbackSaveNotice({ command }: FeedbackSaveNoticeProps) {
  const { progress, retry, check } = command;
  switch (progress?.kind) {
    case undefined:
      return null;
    case 'saving':
      return <StatusText message="正在确认备注保存…" announcement="polite" />;
    case 'error':
      return <StatusText message={progress.message} tone="error" announcement="assertive" />;
    case 'unknown':
      return (
        <div className="whiteboard-feedback__notice">
          <StatusText
            message={'尚未确认保存结果。' + progress.message}
            tone="warning"
            announcement="assertive"
          />
          <div className="whiteboard-feedback__actions">
            <Button label="查询原回执" onActivate={check} />
            <Button label="重试本次保存" onActivate={retry} />
          </div>
        </div>
      );
  }
}

export function FeedbackPanel({ command, children, ...popup }: FeedbackPanelProps) {
  return (
    <FeedbackPopup kind="list" label="所有备注" {...popup}>
      <section className="whiteboard-feedback__panel" aria-label="备注列表面板">
        <NotePanelHeading
          icon={<MessageSquare size={16} />}
          title="所有备注"
          closeIcon={<X size={18} />}
          onClose={popup.onClose}
        />
        <FeedbackSaveNotice command={command} />
        {children}
      </section>
    </FeedbackPopup>
  );
}
