import { ArrowUp, X } from 'lucide-react';
import { useState } from 'react';
import type { FeedbackPoint } from '../../data/feedback/index.js';
import { Button, StatusText, WorkNoteComposer, WorkNoteHint } from '../../ui/base/index.js';
import type { FeedbackViewport, WhiteboardFeedbackSurfaceProps } from './contracts.js';
import { FeedbackAttachmentNotice } from './FeedbackAttachmentNotice.js';
import { FeedbackList } from './FeedbackList.js';
import { FeedbackPanel, FeedbackSaveNotice } from './FeedbackPanel.js';
import { FeedbackThreadView } from './FeedbackThreadView.js';
import { FeedbackPins } from './FeedbackPins.js';
import { FeedbackPopup } from './FeedbackPopup.js';
import { constrainCommentPin } from './feedback-layer-position.js';
import { draftOffset, screenPoint } from './geometry.js';
import { FeedbackAuthorColor } from './feedback-author.js';
import { useFeedbackSurface } from './use-feedback-surface.js';
import './whiteboard-feedback.css';

function layerPoint(
  point: FeedbackPoint | undefined,
  viewport: FeedbackViewport,
  readingBounds: WhiteboardFeedbackSurfaceProps['readingBounds'],
) {
  if (point && readingBounds !== null) {
    const { left, top } = constrainCommentPin(screenPoint(point, viewport), readingBounds);

    return { x: left, y: top };
  }
}

function useFeedbackSuggestions(
  { panelOpen, viewing, renderSuggestions }: WhiteboardFeedbackSurfaceProps,
  { scope, authorId }: ReturnType<typeof useFeedbackSurface>['queries'],
) {
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  const [hasCards, setHasCards] = useState(false);
  const render = viewing ? undefined : renderSuggestions;

  return {
    outletRef: render && setOutlet,
    hasVisibleSuggestions: Boolean(render) && hasCards,
    contents: render?.({
      outlet: panelOpen ? outlet : null,
      showCards: scope === 'all' && !authorId,
      onCardsVisibleChange: setHasCards,
    }),
  };
}

function draftAttachment(surface: ReturnType<typeof useFeedbackSurface>) {
  const { canWrite, createDraft, attachment } = surface;
  if (canWrite && createDraft) {
    return {
      checked: createDraft.attach === true,
      label: attachment.actionLabel,
      disabled: Boolean(attachment.pending),
      onChange: (attach: boolean) => surface.setCreateDraft({ ...createDraft, attach }),
    };
  }
}

export function WhiteboardFeedbackSurface(props: WhiteboardFeedbackSurfaceProps) {
  const { viewport, readingBounds, colorForAuthor, anchor, panelOpen, canEdit, viewing } = props;
  const surface = useFeedbackSurface(props);
  const { stage, queries, command, attachment, objectsById, createDraft, activeThreadId } = surface;
  const suggestions = useFeedbackSuggestions(props, queries);
  if (viewing) {
    return null;
  }

  const threadPoint = layerPoint(surface.threadPoint, viewport, readingBounds);
  const draftPoint = layerPoint(surface.draftPoint, viewport, readingBounds);
  const details = activeThreadId && (
    <FeedbackThreadView
      key={activeThreadId}
      queries={queries}
      objects={objectsById}
      draft={surface.threadDraft}
      setDraft={surface.handleSetThreadDraft}
      canEdit={canEdit}
      blocked={surface.blocked}
      onLocate={surface.handleLocateCurrentThread}
      onClose={surface.handleCloseThread}
      onSubmit={command.submit}
      attachment={attachment}
    />
  );

  return (
    <FeedbackAuthorColor value={colorForAuthor}>
      <div className="whiteboard-feedback" ref={stage} tabIndex={-1}>
        <FeedbackPins view={props} surface={surface} />
        {surface.picking && !surface.draftShown && !surface.selectedPin && !panelOpen && (
          <WorkNoteHint>
            {readingBounds
              ? '点击选择文档内容，按 Esc 退出。'
              : '点击或拖动选择白板区域，按 Esc 退出。'}
          </WorkNoteHint>
        )}
        {panelOpen && (
          <FeedbackPanel
            anchor={anchor}
            canvas={stage}
            onClose={surface.handleClosePanel}
            restoreFocus={surface.restoreListFocus}
            command={command}
          >
            <FeedbackAttachmentNotice attachment={attachment} />
            <FeedbackList
              queries={queries}
              canWrite={surface.canWrite}
              expandedId={surface.expandedId}
              expanded={details}
              onThread={surface.handleOpenThread}
              draftThreadIds={surface.draftThreadIds}
              suggestionsOutlet={suggestions.outletRef}
              hasVisibleSuggestions={suggestions.hasVisibleSuggestions}
            />
          </FeedbackPanel>
        )}
        {suggestions.contents}
        {surface.selectedPin && threadPoint && (
          <FeedbackPopup
            kind="pin"
            label="备注线程"
            canvas={stage}
            point={threadPoint}
            readingBounds={readingBounds ?? undefined}
            onClose={surface.handleCloseThread}
            onOutside={surface.handleCloseThread}
            restoreFocus={surface.restoreCanvasFocus}
          >
            <FeedbackSaveNotice command={command} />
            <FeedbackAttachmentNotice attachment={attachment} />
            {details}
          </FeedbackPopup>
        )}
        {surface.draftShown && createDraft && draftPoint && (
          <FeedbackPopup
            kind="draft"
            label="新建备注"
            canvas={stage}
            point={draftPoint}
            draftOffset={draftOffset(createDraft.target, draftPoint, objectsById, viewport)}
            readingBounds={readingBounds ?? undefined}
            onClose={surface.stopPicking}
            onOutside={surface.handleDraftOutside}
            restoreFocus={surface.restoreCanvasFocus}
          >
            <WorkNoteComposer
              key={createDraft.locationId}
              formless
              maximumLength={16000}
              submitIcon={<ArrowUp size={20} />}
              target={{
                label: createDraft.label,
                excerpt: createDraft.excerpt,
                closeIcon: <X size={15} />,
                onClose: surface.handleHideDraft,
              }}
              notice={
                <>
                  {surface.draftTargetConflict && (
                    <StatusText
                      message="已有未发送的备注草稿，请先完成或清空当前备注，再选择新目标。"
                      announcement="polite"
                    />
                  )}
                  {!canEdit && (
                    <StatusText message="当前仅可查看备注。权限恢复后可继续填写。" tone="warning" />
                  )}
                  <FeedbackSaveNotice command={command} />
                  {surface.canConfirmMovedDraft && (
                    <Button label="确认新位置" onActivate={surface.confirmMovedDraft} />
                  )}
                </>
              }
              label="批注内容"
              submitLabel="保存备注"
              submitDisabled={surface.draftRequiresReselect}
              value={createDraft.text}
              onChange={(text) => surface.setCreateDraft({ ...createDraft, text })}
              onSubmit={() =>
                command.submit(
                  { kind: 'create', anchor: createDraft.target, text: createDraft.text },
                  createDraft.attach,
                )
              }
              attachment={draftAttachment(surface)}
              onCancel={surface.handleCancelDraft}
              disabled={surface.blocked || !surface.canWrite}
              cancelDisabled={surface.blocked}
              focusOnMount
            />
          </FeedbackPopup>
        )}
      </div>
    </FeedbackAuthorColor>
  );
}
