import { Button, StatusText } from '../../ui/base/index.js';
import type { FeedbackAttachment } from './use-feedback-attachment.js';

export function FeedbackAttachmentNotice({
  attachment,
}: {
  readonly attachment: FeedbackAttachment;
}) {
  const { busy, failure, pending, retry, cancel, notice } = attachment;
  if (busy) {
    const attachMessage = attachment.canDeliver ? '正在附加到 Codex 对话…' : '正在提交待附加请求…';
    return (
      <StatusText
        message={pending?.cancelling ? '正在确认放弃附加…' : attachMessage}
        announcement="polite"
      />
    );
  }
  if (!failure) {
    return notice ? <StatusText message={notice} announcement="polite" /> : null;
  }

  return (
    <div className="whiteboard-feedback__notice">
      {pending?.saved && !pending.cancelling && (
        <StatusText message="备注已保存，附加失败后可直接重试。" announcement="polite" />
      )}
      <StatusText message={failure} tone="error" announcement="assertive" />
      {pending && (
        <div className="whiteboard-feedback__actions">
          <Button label={pending.cancelling ? '重试放弃附加' : '重试附加'} onActivate={retry} />
          {!pending.cancelling && <Button label="放弃附加" onActivate={cancel} />}
          {pending.claimId && !pending.delivered && (
            <small>放弃前请核对 Codex 草稿，避免重复附加。</small>
          )}
        </div>
      )}
    </div>
  );
}
