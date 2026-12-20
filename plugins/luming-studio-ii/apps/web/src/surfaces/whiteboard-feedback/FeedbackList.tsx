import { MessageSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import type { FeedbackThread } from '../../data/feedback/index.js';
import { Button, NoteList, StatusText } from '../../ui/base/index.js';
import { FeedbackPager } from './FeedbackPager.js';
import { FeedbackAvatar, feedbackAuthorName } from './feedback-author.js';
import type { useFeedbackQueries } from './use-feedback-queries.js';

const scopes = [
  ['all', '全部'],
  ['mine', '我发起'],
  ['pending', '待附加'],
] as const;

interface FeedbackListProps {
  readonly queries: ReturnType<typeof useFeedbackQueries>;
  readonly canWrite: boolean;
  readonly draftThreadIds: ReadonlySet<string>;
  readonly expandedId?: string;
  readonly expanded?: ReactNode;
  readonly onThread: (thread: FeedbackThread) => void;
  readonly suggestionsOutlet?: (element: HTMLDivElement | null) => void;
  readonly hasVisibleSuggestions?: boolean;
}

export function FeedbackList({
  queries,
  canWrite,
  draftThreadIds,
  expandedId,
  expanded,
  onThread,
  suggestionsOutlet,
  hasVisibleSuggestions,
}: FeedbackListProps) {
  const { authorId, authors, scope, showResolved, list } = queries;
  const { items: threads, pending, page, error, loadMore } = list;
  const initialLoading = pending && !page;
  const hasMore = Boolean(page?.nextCursor);
  const ready = !initialLoading && !error;
  const empty = ready && threads.length === 0 && !hasVisibleSuggestions;
  const filtered = scope !== 'all' || Boolean(authorId);
  const emptyMessage = filtered ? '没有符合筛选的备注' : '还没有备注';

  return (
    <NoteList
      scopes={
        <div className="whiteboard-feedback__scope" role="group" aria-label="备注范围">
          {scopes.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={scope === id}
              onClick={() => queries.setScope(id)}
            >
              {label}
            </button>
          ))}
        </div>
      }
      filters={
        scope === 'all' && (
          <label className="whiteboard-feedback__author-filter">
            作者
            <select
              value={authorId}
              onChange={(event) => queries.setAuthorId(event.currentTarget.value)}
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
              <Button label="重新加载" onActivate={queries.refresh} />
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
            {!filtered &&
              (canWrite ? (
                <small>点击顶部备注图标，再选择要讨论的目标。</small>
              ) : (
                <small>当前仅可查看已发布的备注。</small>
              ))}
          </>
        )
      }
      pager={hasMore && <FeedbackPager label="更多备注" pending={pending} onActivate={loadMore} />}
      showResolved={showResolved}
      onShowResolved={queries.setShowResolved}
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
