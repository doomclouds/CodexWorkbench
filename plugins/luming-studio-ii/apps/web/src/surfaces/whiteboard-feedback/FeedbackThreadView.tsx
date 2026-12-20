import { ArrowUp, Check, Ellipsis, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type {
  FeedbackAnchor,
  FeedbackMessage,
  FeedbackOperation,
  FeedbackThread,
} from '../../data/feedback/index.js';
import {
  WorkNoteComposer,
  ActionMenu,
  Button,
  Dialog,
  NoteMessageHeader,
  StatusText,
  type ActionMenuItem,
  type ButtonHandle,
} from '../../ui/base/index.js';
import type { FeedbackCanvasObject } from './contracts.js';
import { describeFeedbackTarget } from './target-description.js';
import type { useFeedbackQueries } from './use-feedback-queries.js';
import { FeedbackPager } from './FeedbackPager.js';
import { FeedbackAvatar, feedbackAuthorName } from './feedback-author.js';
import { hasDraftChanges, type ThreadDraft } from './thread-draft.js';
import type { FeedbackAttachment } from './use-feedback-attachment.js';

interface FeedbackThreadViewProps extends Omit<ThreadComposerProps, 'thread' | 'canWrite'> {
  readonly queries: ReturnType<typeof useFeedbackQueries>;
  readonly objects: ReadonlyMap<string, FeedbackCanvasObject>;
  readonly canEdit: boolean;
  readonly onClose: () => void;
  readonly onLocate: () => void;
}

interface MenuAction extends ActionMenuItem {
  readonly run: () => void;
}

interface FeedbackMessageMenuProps {
  readonly label: string;
  readonly items: readonly MenuAction[];
  readonly disabled: boolean;
  readonly button?: { readonly current: HTMLButtonElement | null };
}

function FeedbackMessageMenu({ label, items, disabled, button }: FeedbackMessageMenuProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  function handleAction(id: string) {
    setAnchor(null);
    items.find((item) => item.id === id)?.run();
  }

  return (
    <>
      <button
        type="button"
        className="whiteboard-feedback__icon"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        disabled={disabled}
        ref={button}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <Ellipsis size={16} />
      </button>
      <ActionMenu
        open={anchor !== null}
        anchor={anchor}
        label={label}
        items={items}
        onAction={handleAction}
        onRequestClose={() => setAnchor(null)}
      />
    </>
  );
}

function MessageHeader({
  message,
  actions,
}: {
  readonly message: FeedbackMessage;
  readonly actions?: ReactNode;
}) {
  return (
    <NoteMessageHeader
      avatar={<FeedbackAvatar author={message} />}
      author={feedbackAuthorName(message)}
      timestamp={message.createdAt}
    >
      {actions && <span className="whiteboard-feedback__message-actions">{actions}</span>}
    </NoteMessageHeader>
  );
}

interface ThreadComposerProps {
  readonly draft?: ThreadDraft;
  readonly thread: FeedbackThread;
  readonly canWrite: boolean;
  readonly blocked: boolean;
  readonly setDraft: (draft: ThreadDraft | undefined) => void;
  readonly onSubmit: (operation: FeedbackOperation, attach?: boolean) => void;
  readonly attachment: FeedbackAttachment;
}

function ThreadComposer({
  draft,
  thread,
  canWrite,
  blocked,
  setDraft,
  onSubmit,
  attachment,
}: ThreadComposerProps) {
  const editing = draft?.kind === 'edit';
  const replyAttachmentLabel = attachment.canDeliver
    ? '连同回复附加到 Codex 对话'
    : '连同回复请求房主附加到 Codex';

  function handleSubmitDraft() {
    if (!draft) {
      return;
    }

    const threadId = thread.id;
    if (draft.kind === 'reply') {
      onSubmit({ kind: 'reply', threadId, text: draft.text }, draft.attach);
      return;
    }

    const { messageId, expectedVersion, text } = draft;
    onSubmit({ kind: 'edit', threadId, messageId, expectedVersion, text }, draft.attach);
  }

  function toggleAttachment(attach: boolean) {
    setDraft(draft ? { ...draft, attach } : { kind: 'reply', text: '', attach });
  }

  return (
    <WorkNoteComposer
      formless
      maximumLength={16000}
      submitIcon={<ArrowUp size={20} />}
      key={editing ? 'edit-' + draft.messageId : 'reply'}
      label={editing ? '编辑备注内容' : '回复批注：' + thread.first.text}
      submitLabel={editing ? '保存' : '发送回复'}
      value={draft?.text ?? ''}
      variant={editing ? 'edit' : 'reply'}
      resolved={thread.status === 'resolved'}
      onChange={(text) => setDraft(draft ? { ...draft, text } : { kind: 'reply', text })}
      onSubmit={handleSubmitDraft}
      onCancel={draft ? () => setDraft(undefined) : undefined}
      disabled={!canWrite}
      cancelDisabled={blocked}
      focusOnMount={editing}
      attachment={{
        checked: draft?.attach === true,
        label: editing ? attachment.actionLabel : replyAttachmentLabel,
        disabled: Boolean(attachment.pending),
        onChange: toggleAttachment,
      }}
    />
  );
}

interface ThreadContentsProps extends ThreadComposerProps {
  readonly versionReady: boolean;
  readonly replies: readonly FeedbackMessage[];
  readonly canEdit: boolean;
  readonly hasMore: boolean;
  readonly pending: boolean;
  readonly loadMore: () => void;
  readonly onEdit: (message: FeedbackMessage) => void;
  readonly onLocate: () => void;
  readonly onClose: () => void;
}

function threadMenu(
  { thread, canEdit, canWrite, onEdit, onLocate, attachment, versionReady }: ThreadContentsProps,
  onReopen: () => void,
  onDelete: () => void,
): MenuAction[] {
  const menu: MenuAction[] = [];
  if (thread.first.canEdit && canEdit) {
    menu.push({ id: 'edit', label: '编辑', run: () => onEdit(thread.first) });
  }
  if (thread.canResolve && thread.status === 'resolved' && canEdit) {
    menu.push({ id: 'reopen', label: '重新打开', disabled: !versionReady, run: onReopen });
  }

  menu.push({ id: 'locate', label: '定位备注', run: onLocate });
  const needsAttachment =
    thread.attachment?.state !== 'attached' || thread.attachment.threadVersion !== thread.version;

  if (canWrite && thread.attachment?.state !== 'claimed' && needsAttachment) {
    menu.push({
      id: 'attach',
      disabled: !versionReady || Boolean(attachment.pending),
      label: attachment.actionLabel,
      run: () => attachment.request({ threadId: thread.id, threadVersion: thread.version }),
    });
  }
  if (canWrite && attachment.canDeliver && thread.attachment?.state === 'claimed') {
    const { requestId } = thread.attachment;
    menu.push({
      id: 'reset-attachment',
      disabled: !versionReady,
      label: '核对草稿后重新附加',
      run: () =>
        attachment.request(
          { threadId: thread.id, threadVersion: thread.version },
          false,
          requestId,
        ),
    });
  }
  if (thread.canDelete && canEdit) {
    menu.push({
      id: 'delete',
      label: '删除备注线程',
      tone: 'danger',
      disabled: !versionReady,
      run: onDelete,
    });
  }

  return menu;
}

function attachedStatus(thread: FeedbackThread) {
  if (!thread.attachment) {
    return null;
  }
  if (thread.attachment.threadVersion !== thread.version) {
    return thread.attachment.state !== 'attached' ? (
      <StatusText message="待附加请求的备注内容已更新，请核对最新讨论后重新附加。" tone="warning" />
    ) : null;
  }

  const wording = {
    pending: '等待房主在 Codex 中附加',
    claimed: '房主正在处理附加',
    attached: '已附加到 Codex 对话',
  };

  return <StatusText message={wording[thread.attachment.state]} announcement="polite" />;
}

function ThreadContents(props: ThreadContentsProps) {
  const {
    thread,
    replies,
    draft,
    canEdit,
    canWrite,
    versionReady,
    blocked,
    onSubmit,
    hasMore,
    pending,
    loadMore,
    onEdit,
    onClose,
  } = props;
  const [confirm, setConfirm] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const cancelDelete = useRef<ButtonHandle>(null);
  const resolved = thread.status === 'resolved';
  const editing = draft?.kind === 'edit';
  const editingLoadedMessage =
    editing && [thread.first, ...replies].some(({ id }) => id === draft.messageId);
  const menu = threadMenu(
    props,
    () => handleChangeStatus('reopen'),
    () => setConfirm(true),
  );

  useLayoutEffect(() => {
    if (confirm) {
      cancelDelete.current?.focus();
    }
  }, [confirm]);

  const canWriteThread = canWrite && versionReady;

  function handleChangeStatus(kind: 'resolve' | 'reopen') {
    if (thread.canResolve && canWriteThread) {
      onSubmit({ kind, threadId: thread.id, expectedVersion: thread.version });
    }
  }

  function handleDelete() {
    if (thread.canDelete && canWriteThread) {
      setConfirm(false);
      onSubmit({ kind: 'delete', threadId: thread.id, expectedVersion: thread.version });
    }
  }

  function handleCancelDelete() {
    setConfirm(false);
    menuButton.current?.focus();
  }

  function handleDeleteKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      handleCancelDelete();
    }
  }

  const composer = <ThreadComposer {...props} />;

  function bodyOf(message: FeedbackMessage) {
    return editing && draft.messageId === message.id ? composer : <p>{message.text}</p>;
  }

  return (
    <>
      <div className="whiteboard-feedback__message">
        <MessageHeader
          message={thread.first}
          actions={
            <>
              {thread.canResolve && !resolved && canEdit && (
                <button
                  type="button"
                  className="whiteboard-feedback__icon"
                  aria-label="解决"
                  title="解决"
                  disabled={!canWriteThread}
                  onClick={() => handleChangeStatus('resolve')}
                >
                  <Check size={16} />
                </button>
              )}
              <FeedbackMessageMenu
                label="备注操作"
                items={menu}
                disabled={blocked}
                button={menuButton}
              />
              <button
                type="button"
                className="whiteboard-feedback__icon"
                aria-label="关闭备注"
                disabled={blocked}
                onClick={onClose}
              >
                <X size={15} />
              </button>
            </>
          }
        />
        <span className="whiteboard-feedback__sr-only">
          保存版次 {thread.anchor.sourceRevision.toString()}
        </span>
        {resolved && <span className="whiteboard-feedback__resolved">已解决</span>}
        {bodyOf(thread.first)}
        {attachedStatus(thread)}
        {props.attachment.canDeliver &&
          thread.attachment?.state === 'pending' &&
          canWriteThread && (
            <Button
              label="附加到草稿"
              disabled={Boolean(props.attachment.pending)}
              onActivate={() =>
                props.attachment.request({ threadId: thread.id, threadVersion: thread.version })
              }
            />
          )}
      </div>
      {confirm && (
        <div
          className="whiteboard-feedback__delete-confirm"
          role="group"
          aria-label="删除备注确认"
          onKeyDown={handleDeleteKeys}
        >
          <p>
            {hasDraftChanges(draft)
              ? '删除这条备注、所有回复及未保存的草稿？'
              : '删除这条备注及其所有回复？'}
          </p>
          <div className="whiteboard-feedback__actions">
            <Button label="取消" onActivate={handleCancelDelete} ref={cancelDelete} />
            <Button
              label="确认删除"
              variant="primary"
              tone="danger"
              disabled={!canWriteThread}
              onActivate={handleDelete}
            />
          </div>
        </div>
      )}
      <ul className="whiteboard-feedback__messages" aria-label="讨论回复">
        {replies.map((reply) => (
          <li className="whiteboard-feedback__message" key={reply.id}>
            <MessageHeader
              message={reply}
              actions={
                reply.canEdit &&
                canEdit && (
                  <FeedbackMessageMenu
                    label={'回复操作：' + feedbackAuthorName(reply)}
                    items={[{ id: 'edit', label: '编辑回复', run: () => onEdit(reply) }]}
                    disabled={blocked}
                  />
                )
              }
            />
            {bodyOf(reply)}
          </li>
        ))}
      </ul>
      {hasMore && <FeedbackPager label="更多回复" pending={pending} onActivate={loadMore} />}
      {!editingLoadedMessage && (canEdit || draft) && composer}
    </>
  );
}

interface ChangeEditDialogProps {
  readonly onKeep: () => void;
  readonly onDiscard: () => void;
}

function ChangeEditDialog({ onKeep, onDiscard }: ChangeEditDialogProps) {
  const keepButton = useRef<ButtonHandle>(null);

  return (
    <Dialog
      open
      title="放弃草稿？"
      description="编辑另一条消息会放弃当前尚未保存的草稿。"
      closeLabel="关闭放弃草稿确认"
      onRequestClose={onKeep}
      initialFocus={() => keepButton.current?.focus()}
    >
      <div className="whiteboard-feedback__actions whiteboard-feedback__draft-actions">
        <Button label="保留草稿" onActivate={onKeep} ref={keepButton} />
        <Button label="放弃并编辑" variant="primary" onActivate={onDiscard} />
      </div>
    </Dialog>
  );
}

function ThreadTarget({
  anchor,
  objects,
}: {
  readonly anchor?: FeedbackAnchor;
  readonly objects: ReadonlyMap<string, FeedbackCanvasObject>;
}) {
  const target = anchor?.target;
  const object = target && 'objectId' in target ? objects.get(target.objectId) : undefined;
  const targetMissing =
    target && 'objectId' in target && (anchor?.targetMissing === true || !object);
  const targetLabel =
    anchor && describeFeedbackTarget(anchor.target, anchor.frozenObject ?? object);
  const contentAnchor = target?.kind === 'content' ? anchor : undefined;

  return (
    <>
      {targetLabel && (
        <div className="whiteboard-feedback__target whiteboard-feedback__thread-target">
          <span className="whiteboard-feedback__target-label" title={targetLabel}>
            {targetLabel}
          </span>
        </div>
      )}
      {targetMissing && (
        <StatusText
          message={
            contentAnchor
              ? '原内容已不可用，显示留下备注时的位置。'
              : '原对象已删除，显示留下备注时的位置。'
          }
          tone="warning"
        />
      )}
      {contentAnchor?.frozenExcerpt && (
        <blockquote className="whiteboard-feedback__frozen-excerpt">
          {contentAnchor.frozenExcerpt}
        </blockquote>
      )}
    </>
  );
}

export function FeedbackThreadView({ queries, objects, ...actions }: FeedbackThreadViewProps) {
  const { draft, setDraft, canEdit, blocked } = actions;
  const { page, items: replies, error, pending, loadMore } = queries.detail;
  const anchor = page?.thread.anchor;
  const [replacement, setReplacement] = useState<FeedbackMessage>();
  const thread = page?.thread;
  const canWrite = canEdit && page?.canWrite === true && !blocked;

  function beginEdit(message: FeedbackMessage) {
    setDraft({
      kind: 'edit',
      messageId: message.id,
      expectedVersion: message.version,
      originalText: message.text,
      text: message.text,
    });
  }

  function handleEditMessage(message: FeedbackMessage) {
    if (draft?.kind === 'edit' && draft.messageId === message.id) {
      return;
    }

    if (hasDraftChanges(draft)) {
      setReplacement(message);
      return;
    }

    beginEdit(message);
  }

  function handleReplaceDraft() {
    if (replacement) {
      beginEdit(replacement);
      setReplacement(undefined);
    }
  }

  return (
    <article className="whiteboard-feedback__thread">
      {pending && !page && <StatusText message="正在加载讨论…" announcement="polite" />}
      {error && (
        <div className="whiteboard-feedback__actions">
          <StatusText message={error} tone="error" announcement="assertive" />
          <Button label="重新加载" onActivate={queries.refresh} />
        </div>
      )}
      <ThreadTarget anchor={anchor} objects={objects} />
      {thread && (
        <ThreadContents
          {...actions}
          versionReady={!pending && !error}
          thread={thread}
          replies={replies}
          canWrite={canWrite}
          hasMore={Boolean(page?.nextCursor)}
          pending={pending}
          loadMore={loadMore}
          onEdit={handleEditMessage}
        />
      )}
      {replacement && canWrite && (
        <ChangeEditDialog onKeep={() => setReplacement(undefined)} onDiscard={handleReplaceDraft} />
      )}
    </article>
  );
}
