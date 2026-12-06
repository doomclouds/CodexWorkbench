import { MessageSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FeedbackThread } from '../../data/feedback/index.js';
import { Button, NoteList, StatusText } from '../../ui/base/index.js';
import { FeedbackPager } from './FeedbackPager.js';
import { FeedbackAvatar, feedbackAuthorName } from './feedback-author.js';

interface FeedbackListProps {
  readonly threads: readonly FeedbackThread[];
  readonly draftThreadIds: ReadonlySet<string>;
  readonly authorId: string;
  readonly authors: readonly { readonly id: string; readonly label: string }[];
  readonly scope: 'all' | 'mine' | 'pending';
  readonly showResolved: boolean;
  readonly onAuthorChange: (authorId: string) => void;
  readonly onScopeChange: (scope: 'all' | 'mine' | 'pending') => void;
  readonly onShowResolvedChange: (showResolved: boolean) => void;
  readonly expandedId?: string;
  readonly expanded?: ReactNode;
  readonly onThread: (thread: FeedbackThread) => void;
  readonly pending: boolean;
  readonly initialLoading: boolean;
  readonly hasMore: boolean;
  readonly loadMore: () => void;
  readonly error?: string;
  readonly onRefresh: () => void;
  readonly suggestionsOutlet?: (element: HTMLDivElement | null) => void;
  readonly hasVisibleSuggestions?: boolean;
}

export function FeedbackList({
  threads,
  draftThreadIds,
  authorId,
  authors,
  scope,
  showResolved,
  onAuthorChange,
  onScopeChange,
  onShowResolvedChange,
  expandedId,
  expanded,
  onThread,
  pending,
  initialLoading,
  hasMore,
  loadMore,
  error,
  onRefresh,
  suggestionsOutlet,
  hasVisibleSuggestions,
}: FeedbackListProps) {
  const ready = !initialLoading && !error;
  const empty = ready && threads.length === 0 && !hasVisibleSuggestions;
  const filtered = scope !== 'all' || Boolean(authorId);
  const emptyMessage = filtered ? '没有符合筛选的备注' : '还没有备注';

  return (
    <NoteList
      scopes={
        <div className="whiteboard-feedback__scope" role="group" aria-label="备注范围">
          <button type="button" aria-pressed={scope === 'all'} onClick={() => onScopeChange('all')}>
            全部
          </button>
          <button
            type="button"
            aria-pressed={scope === 'mine'}
            onClick={() => onScopeChange('mine')}
          >
            我发起
          </button>
          <button
            type="button"
            aria-pressed={scope === 'pending'}
            onClick={() => onScopeChange('pending')}
          >
            待附加
          </button>
        </div>
      }
      filters={
        scope === 'all' && (
          <label className="whiteboard-feedback__author-filter">
            作者
            <select
              value={authorId}
              onChange={(event) => onAuthorChange(event.currentTarget.value)}
            >
              <option value="">所有作者</option>
              {authors.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )
      }
      above={
        <>
          {suggestionsOutlet && <div ref={suggestionsOutlet} />}
          {initialLoading && <StatusText message="正在加载备注…" announcement="polite" />}
          {error && (
            <div className="whiteboard-feedback__actions">
              <StatusText message={error} tone="error" announcement="assertive" />
              <Button label="重新加载" onActivate={onRefresh} />
            </div>
          )}
        </>
      }
      empty={
        empty && (
          <>
            <MessageSquare size={24} />
            <p>{scope === 'pending' ? '暂无待附加备注' : emptyMessage}</p>
            {scope === 'pending' && (
              <small>来宾在备注菜单选择「请求房主附加到 Codex」，待处理的备注会显示在这里。</small>
            )}
            {!filtered && <small>点击顶部备注图标，再选择要讨论的目标。</small>}
          </>
        )
      }
      pager={hasMore && <FeedbackPager label="更多备注" pending={pending} onActivate={loadMore} />}
      showResolved={showResolved}
      onShowResolved={onShowResolvedChange}
      expandedId={expandedId}
      details={expanded}
      entries={threads.map((thread) => ({
        id: thread.id,
        author: feedbackAuthorName(thread.first),
        timestamp: thread.first.createdAt,
        avatar: <FeedbackAvatar author={thread.first} />,
        resolved: thread.status === 'resolved',
        text: thread.first.text,
        onOpen: () => onThread(thread),
        footer: (
          <>
            {thread.attachment?.state === 'pending' && (
              <span className="whiteboard-feedback__reply-count">待附加</span>
            )}
            {thread.replyCount > 0 && (
              <span className="whiteboard-feedback__reply-count">{thread.replyCount} 条回复</span>
            )}
            {draftThreadIds.has(thread.id) && (
              <span className="whiteboard-feedback__reply-count">未保存的草稿</span>
            )}
          </>
        ),
      }))}
    />
  );
}
