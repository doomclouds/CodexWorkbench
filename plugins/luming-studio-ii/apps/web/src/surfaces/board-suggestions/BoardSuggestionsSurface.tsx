import { Lightbulb, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { BoardSuggestion, SuggestionPreviewFrame } from '../../data/suggestions/index.js';
import {
  AnchoredPopover,
  Button,
  Dialog,
  StatusText,
  type ButtonHandle,
} from '../../ui/base/index.js';
import type { BoardSuggestionsSurfaceProps } from './contracts.js';
import { SuggestionCard } from './SuggestionCard.js';
import { useSuggestionDecision } from './use-suggestion-decision.js';
import { useSuggestionList } from './use-suggestion-list.js';
import { useSuggestionPreview } from './use-suggestion-preview.js';
import './board-suggestions.css';

type Decision = ReturnType<typeof useSuggestionDecision>;

function useCompactPreview(element: HTMLElement | null) {
  const view = element?.ownerDocument.defaultView;
  const subscribe = useCallback(
    (notify: () => void) => {
      view?.addEventListener('resize', notify);
      return () => view?.removeEventListener('resize', notify);
    },
    [view],
  );
  const snapshot = () => Boolean(view && (view.innerWidth <= 740 || view.innerHeight <= 480));
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

function conflictKey(id: string, version: bigint) {
  return id + ':' + version.toString();
}

function ReviewRecovery({ decision }: { readonly decision: Decision }) {
  const { busy, recovery, handleCheck, handleRetry, notice } = decision;

  return (
    <div className="board-suggestion-review">
      {busy && <StatusText message="正在确认审阅结果…" announcement="polite" busy />}
      {notice && <StatusText message={notice.message} tone={notice.tone} announcement="polite" />}
      {recovery && !busy && (
        <div className="board-suggestion-card__actions">
          {recovery.kind === 'accept' && <Button label="核对原回执" onActivate={handleCheck} />}
          <Button label="重试原命令" onActivate={handleRetry} />
        </div>
      )}
    </div>
  );
}

interface PreviewChoice {
  readonly suggestion: BoardSuggestion;
  readonly optionId: string;
}

interface CompactPreviewProps {
  readonly choice: PreviewChoice;
  readonly boardRevision: bigint;
  readonly list: ReturnType<typeof useSuggestionList>;
  readonly preview: ReturnType<typeof useSuggestionPreview>;
  readonly renderPreview: NonNullable<BoardSuggestionsSurfaceProps['renderPreview']>;
  readonly busy: boolean;
  readonly closePreview: () => void;
  readonly onConfirm: () => void;
}

function PreviewText({ frame }: { readonly frame: SuggestionPreviewFrame }) {
  const text = frame.changes.payloads.flatMap((result) => {
    if (result.kind !== 'loaded' || result.payload.body.kind !== 'text') {
      return [];
    }

    const content = result.payload.body.value.text;
    return typeof content === 'string' ? [{ id: result.payload.id, content }] : [];
  });

  return text.length > 0 ? (
    <div className="board-suggestion-dialog__text">
      <span>方案文字</span>
      {text.map(({ id, content }) => (
        <p key={id}>{content || '（空白）'}</p>
      ))}
    </div>
  ) : null;
}

function CompactPreviewDialog({
  choice,
  boardRevision,
  list,
  preview,
  renderPreview,
  busy,
  closePreview,
  onConfirm,
}: CompactPreviewProps) {
  const waiting = busy || preview.loading;
  const selectedOption = choice.suggestion.options.find(
    ({ optionId }) => optionId === choice.optionId,
  );
  const selectedFrame =
    preview.frame?.proposalId === choice.suggestion.proposalId &&
    preview.frame?.optionId === choice.optionId
      ? preview.frame
      : undefined;
  const proposalCurrent = list.snapshot?.proposals.some(
    (proposal) =>
      proposal.proposalId === choice.suggestion.proposalId &&
      proposal.proposalVersion === choice.suggestion.proposalVersion,
  );

  const revisionCurrent = selectedFrame?.changes.revision === boardRevision;
  const choiceCurrent = proposalCurrent && revisionCurrent;
  return (
    selectedOption && (
      <div className="board-suggestion-dialog">
        <Dialog
          open
          title={selectedOption.label}
          description="此预览仅自己可见。确认后将更新共享白板。"
          closeLabel="关闭方案预览"
          onRequestClose={closePreview}
        >
          {selectedFrame && !revisionCurrent && (
            <StatusText message="白板已更新。请返回方案并重新预览。" tone="warning" />
          )}
          {selectedFrame && revisionCurrent && (
            <>
              <PreviewText frame={selectedFrame} />
              <div className="board-suggestion-dialog__canvas" aria-label="只读方案预览">
                {renderPreview(selectedFrame)}
              </div>
            </>
          )}
          {preview.loading && <StatusText message="正在读取方案预览…" announcement="polite" busy />}
          {preview.failure && (
            <StatusText message={preview.failure} tone="error" announcement="polite" />
          )}
          <div className="board-suggestion-card__actions">
            <Button label="返回方案" onActivate={closePreview} />
            <Button
              label={
                choice.suggestion.activeOptionIds.includes(choice.optionId)
                  ? '确认撤回'
                  : '确认应用到白板'
              }
              variant="primary"
              disabled={!selectedFrame || !choiceCurrent || waiting}
              onActivate={onConfirm}
            />
          </div>
        </Dialog>
      </div>
    )
  );
}

interface SuggestionConflictScope {
  readonly revision: bigint;
  readonly conflicts: ReadonlyMap<string, ReadonlySet<string>>;
}

function useSuggestionConflicts(boardRevision: bigint) {
  const [scope, setScope] = useState<SuggestionConflictScope>();
  function recordConflict(
    proposalId: string,
    version: bigint,
    optionId: string,
    revision: bigint | undefined,
  ) {
    const key = conflictKey(proposalId, version);
    const conflictRevision = revision ?? boardRevision;
    setScope((previous) => {
      if (previous && previous.revision > conflictRevision) {
        return previous;
      }

      const next = new Map(
        previous?.revision === conflictRevision ? previous.conflicts : undefined,
      );
      next.set(key, new Set([...(next.get(key) ?? []), optionId]));
      return { revision: conflictRevision, conflicts: next };
    });
  }
  const conflicts = scope && scope.revision >= boardRevision ? scope.conflicts : undefined;
  return { conflicts, recordConflict };
}

function readSuggestionAvailability({
  inline,
  anchor,
  renderPreview,
}: BoardSuggestionsSurfaceProps) {
  const open = inline ? inline.outlet !== null : anchor !== null;
  const showCards = inline?.showCards ?? true;
  const hasPreviewHost = !inline || inline.previewHost !== null;
  return {
    open,
    active: open && showCards,
    previewEnabled: renderPreview !== undefined && hasPreviewHost,
  };
}

function SuggestionReviewSurface(props: BoardSuggestionsSurfaceProps) {
  const { anchor, boardId, service, onRequestClose, renderPreview, inline } = props;
  const { open, active, previewEnabled } = readSuggestionAvailability(props);
  const compact = useCompactPreview(inline?.outlet ?? anchor);
  const [choice, setChoice] = useState<PreviewChoice>();
  if (!active && choice) {
    setChoice(undefined);
  }
  const { conflicts, recordConflict } = useSuggestionConflicts(props.boardRevision);

  const list = useSuggestionList(boardId, active, service, props.updateKey);
  const refresh = () => list.requestRead();
  const preview = useSuggestionPreview({
    boardId,
    service,
    active,
    refresh,
    onConflict: recordConflict,
  });
  const decision = useSuggestionDecision({ ...props, refresh, onConflict: recordConflict });
  const busy = Boolean(decision.recovery) || list.loading || list.failure !== undefined;
  const dialogVisible = active && choice !== undefined && previewEnabled;
  const previewVisible =
    active && preview.frame !== undefined && previewEnabled && !compact && !dialogVisible;
  const hasCards = list.snapshot?.proposals.some((item) => !item.rejected) === true;
  const reportPreview = useEffectEvent((active: boolean) => props.onPreviewChange?.(active));
  const reportCards = useEffectEvent((visible: boolean) => inline?.onCardsVisibleChange(visible));

  useEffect(() => {
    if (previewVisible) {
      reportPreview(true);
      return () => reportPreview(false);
    }
  }, [previewVisible]);

  useEffect(() => {
    reportCards(active && hasCards);
  }, [active, hasCards]);

  function closePreview() {
    setChoice(undefined);
    preview.dismiss();
  }

  function handleClose() {
    closePreview();
    onRequestClose();
  }

  function decide(suggestion: BoardSuggestion, optionId?: string) {
    closePreview();
    decision.handleDecide(suggestion, optionId);
  }

  function handleSelect(suggestion: BoardSuggestion, optionId?: string) {
    if (compact && optionId && previewEnabled) {
      setChoice({ suggestion, optionId });
      preview.requestPreview(suggestion, optionId);
    } else {
      decide(suggestion, optionId);
    }
  }

  function renderCard(suggestion: BoardSuggestion) {
    return (
      <SuggestionCard
        key={suggestion.proposalId}
        suggestion={suggestion}
        busy={busy}
        compact={compact}
        conflicts={
          conflicts?.get(conflictKey(suggestion.proposalId, suggestion.proposalVersion)) ??
          new Set()
        }
        onPreview={
          previewEnabled ? (optionId) => preview.requestPreview(suggestion, optionId) : undefined
        }
        onEndPreview={compact || dialogVisible ? () => undefined : preview.dismiss}
        onChoose={(optionId) => handleSelect(suggestion, optionId)}
      />
    );
  }

  const overlay = renderPreviewOverlay(previewVisible, preview.frame, renderPreview);

  const compactDialog = renderCompactDialog(dialogVisible, choice, renderPreview);

  function renderCompactDialog(
    visible: boolean,
    choice: PreviewChoice | undefined,
    renderPreview: BoardSuggestionsSurfaceProps['renderPreview'],
  ) {
    return (
      visible &&
      choice &&
      renderPreview && (
        <CompactPreviewDialog
          choice={choice}
          boardRevision={props.boardRevision}
          list={list}
          preview={preview}
          renderPreview={renderPreview}
          busy={busy}
          closePreview={closePreview}
          onConfirm={() => decide(choice.suggestion, choice.optionId)}
        />
      )
    );
  }

  function renderPreviewOverlay(
    visible: boolean,
    frame: ReturnType<typeof useSuggestionPreview>['frame'],
    renderPreview: BoardSuggestionsSurfaceProps['renderPreview'],
  ) {
    return (
      visible &&
      frame &&
      renderPreview && (
        <section className="board-suggestion-preview" aria-label="只读方案预览">
          <header className="board-suggestion-preview__header">
            <span>只读方案预览</span>
          </header>
          <div className="board-suggestion-preview__canvas">{renderPreview(frame)}</div>
        </section>
      )
    );
  }

  function renderReadStatus() {
    const { loading, failure, snapshot, requestRead } = list;
    if (failure) {
      return (
        <div className="board-suggestion-review">
          <StatusText message={failure} tone="error" announcement="polite" />
          <Button label="重新读取建议" onActivate={() => requestRead()} />
        </div>
      );
    }
    if (loading || !snapshot) {
      return <StatusText message="正在读取私人建议…" announcement="polite" busy />;
    }

    return !inline && snapshot.proposals.length === 0 ? (
      <StatusText message="暂无私人建议。" />
    ) : null;
  }

  function renderResults() {
    const cursor = list.snapshot?.nextBeforeProposalId;

    return (
      <>
        {renderReadStatus()}
        <div className="board-suggestion-panel__list">
          {list.snapshot?.proposals.map(renderCard)}
        </div>
        {preview.failure && (
          <StatusText message={preview.failure} tone="error" announcement="polite" />
        )}
        {preview.loading && <StatusText message="正在读取方案预览…" announcement="polite" busy />}
        {cursor && (
          <Button
            label="更多建议"
            disabled={list.loading}
            onActivate={() => list.requestRead(cursor)}
          />
        )}
      </>
    );
  }

  const children = (
    <>
      <ReviewRecovery decision={decision} />
      {active && renderResults()}
    </>
  );

  return (
    <SuggestionPresentation
      {...props}
      open={open}
      overlay={overlay}
      compactDialog={compactDialog}
      handleClose={handleClose}
    >
      {children}
    </SuggestionPresentation>
  );
}

interface PresentationProps extends BoardSuggestionsSurfaceProps {
  readonly open: boolean;
  readonly children: ReactNode;
  readonly overlay: ReactNode;
  readonly compactDialog: ReactNode;
  readonly handleClose: () => void;
}

function SuggestionPresentation({
  inline,
  anchor,
  open,
  children,
  overlay,
  compactDialog,
  restoreFocus,
  handleClose,
}: PresentationProps) {
  const closeButton = useRef<ButtonHandle>(null);
  if (inline) {
    return (
      <>
        {inline.outlet &&
          createPortal(
            <section className="board-suggestion-panel board-suggestion-panel--inline">
              {children}
            </section>,
            inline.outlet,
          )}
        {inline.previewHost && overlay && createPortal(overlay, inline.previewHost)}
        {compactDialog}
      </>
    );
  }

  return (
    <>
      <AnchoredPopover
        open={open}
        anchor={anchor}
        label="私人建议"
        placement="bottom"
        align="end"
        initialFocus={() => closeButton.current?.focus()}
        restoreFocus={restoreFocus}
        onRequestClose={handleClose}
      >
        <section className="board-suggestion-panel">
          <header className="board-suggestion-panel__header">
            <h2>
              <Lightbulb size={16} aria-hidden="true" />
              私人建议
            </h2>
            <Button
              ref={closeButton}
              label="关闭建议"
              iconOnly
              icon={<X size={14} />}
              onActivate={handleClose}
            />
          </header>
          {children}
        </section>
      </AnchoredPopover>
      {overlay}
      {compactDialog}
    </>
  );
}

export function BoardSuggestionsSurface(props: BoardSuggestionsSurfaceProps) {
  return <SuggestionReviewSurface key={props.boardId} {...props} />;
}
