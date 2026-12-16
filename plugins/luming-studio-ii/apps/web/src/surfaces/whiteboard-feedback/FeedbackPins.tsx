import { Check } from 'lucide-react';
import { Fragment, useContext, useState } from 'react';
import type { MouseEvent } from 'react';
import type { FeedbackPoint, FeedbackTarget, FeedbackThread } from '../../data/feedback/index.js';
import { FeedbackPinCluster } from './FeedbackPinCluster.js';
import type { WhiteboardFeedbackSurfaceProps } from './contracts.js';
import type { useFeedbackSurface } from './use-feedback-surface.js';
import {
  feedbackAuthorColors,
  FeedbackAuthorColor,
  FeedbackAuthorGlyph,
  feedbackAuthorName,
} from './feedback-author.js';
import { commentPinSize, constrainCommentPin } from './feedback-layer-position.js';
import { groupFeedbackPins, type PositionedFeedbackPin } from './feedback-pin-groups.js';
import { locateAnchor, screenPoint, worldPoint } from './geometry.js';

function draftRange(target: FeedbackTarget, viewport: WhiteboardFeedbackSurfaceProps['viewport']) {
  if (target.kind !== 'selection' || !target.bounds) {
    return null;
  }

  const { bounds, point, objects } = target;
  const { left, top } = screenPoint(bounds, viewport);
  const width = bounds.width * viewport.zoom;
  const height = bounds.height * (viewport.zoomY ?? viewport.zoom);
  return (
    <div
      className="whiteboard-feedback__range"
      role="group"
      aria-label="备注选区"
      style={{ left, top, width, height }}
    >
      <span
        data-pin-left={point.x <= bounds.x + bounds.width / 2 || undefined}
        data-inside={top < 28 || undefined}
      >
        {objects.length} 个对象
      </span>
    </div>
  );
}

function pinLabel(thread: FeedbackThread) {
  const author = feedbackAuthorName(thread.first);
  const status = thread.status === 'resolved' ? '（已解决）' : '';

  return author + status + '：' + thread.first.text.slice(0, 80);
}

function pinIntersects(
  { left, top }: ReturnType<typeof screenPoint>,
  size: WhiteboardFeedbackSurfaceProps['viewportSize'],
) {
  return (
    !size ||
    (left < size.width &&
      left + commentPinSize > 0 &&
      top > 0 &&
      top - commentPinSize < size.height)
  );
}

export function FeedbackPins({
  view,
  surface,
}: {
  view: WhiteboardFeedbackSurfaceProps;
  surface: ReturnType<typeof useFeedbackSurface>;
}) {
  const {
    contentPoints,
    contentLocations,
    focusedObjectId,
    viewport,
    viewportSize,
    readingBounds,
  } = view;
  const {
    stage: canvas,
    queries: { pinnedThreads: threads },
    activeThreadId: selectedThreadId,
    threadPoint: selectedThreadPoint,
    objectsById: objects,
    handleOpenThread: onThread,
  } = surface;
  const draftPoint =
    surface.draftPoint ?? (surface.selectedPin ? surface.awaitingPostedPoint : undefined);
  const viewerActorId =
    view.viewerActorId ?? threads.find(({ first }) => first.authoredByViewer)?.first.authorId;
  const picking = surface.picking && !view.hostPicking;
  const [openCluster, setOpenCluster] = useState<string>();
  const colorFor = useContext(FeedbackAuthorColor);
  const layerStyle = readingBounds
    ? {
        left: readingBounds.x,
        top: readingBounds.y,
        width: readingBounds.width,
        height: readingBounds.height,
        right: 'auto',
        bottom: 'auto',
      }
    : undefined;

  function pinOnLayer(point: FeedbackPoint) {
    const position = screenPoint(point, viewport);
    if (readingBounds === null || !pinIntersects(position, viewportSize)) {
      return;
    }

    const { left, top } = constrainCommentPin(position, readingBounds);
    return { left: left - (readingBounds?.x ?? 0), top: top - (readingBounds?.y ?? 0) };
  }

  const visibleThreads = threads.flatMap((thread) => {
    const { id, anchor } = thread;
    const { target, targetMissing } = anchor;
    const inView =
      !focusedObjectId || ('objectId' in target && target.objectId === focusedObjectId);
    const clipped =
      target.kind === 'content' &&
      !targetMissing &&
      objects.has(target.objectId) &&
      contentLocations?.get(id)?.point === null;

    if (!inView || clipped) {
      return [];
    }

    const point =
      (id === selectedThreadId ? selectedThreadPoint : undefined) ??
      locateAnchor(anchor, objects, contentLocations?.get(id)?.point ?? contentPoints?.get(id));
    const position = pinOnLayer(point);

    return position ? [{ thread, position }] : [];
  });
  const draftPosition = draftPoint && pinOnLayer(draftPoint);
  const groups = Array.from(groupFeedbackPins(visibleThreads), (pins) => ({
    pins,
    id: pins.length > 1 ? JSON.stringify(pins.map(({ thread }) => thread.id).sort()) : undefined,
    selected: pins.find(({ thread }) => thread.id === selectedThreadId),
  }));

  if (openCluster && !groups.some(({ id, selected }) => id === openCluster && !selected)) {
    setOpenCluster(undefined);
  }

  function handlePickPoint(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) {
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    surface.handlePickLocation(
      worldPoint({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, viewport),
    );
  }

  function renderPin({ thread, position }: PositionedFeedbackPin) {
    return (
      <button
        type="button"
        className="whiteboard-feedback__pin"
        data-resolved={thread.status === 'resolved' || undefined}
        data-selected={thread.id === selectedThreadId || undefined}
        data-feedback-pin={thread.id}
        data-comment-author={feedbackAuthorName(thread.first)}
        key={thread.id}
        aria-label={'备注 ' + pinLabel(thread)}
        title={pinLabel(thread)}
        style={{ ...position, ...feedbackAuthorColors(colorFor, thread.first.authorId) }}
        onPointerDown={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        onClick={(event) => onThread(thread, event.currentTarget)}
      >
        <FeedbackAuthorGlyph author={thread.first} />
        {thread.status === 'resolved' && (
          <span className="whiteboard-feedback__pin-check" aria-hidden="true">
            <Check size={9} strokeWidth={3} />
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="whiteboard-feedback__pin-layer" style={layerStyle}>
      {surface.draftShown &&
        surface.createDraft &&
        !focusedObjectId &&
        draftRange(surface.createDraft.target, viewport)}
      {groups.map(({ id, pins, selected }) => {
        const first = pins[0];
        if (!id) {
          return renderPin(first);
        }

        return (
          <Fragment key={id}>
            <FeedbackPinCluster
              pins={pins}
              position={first.position}
              canvas={canvas}
              hidden={Boolean(selected)}
              open={openCluster === id}
              onToggle={() => setOpenCluster((current) => (current === id ? undefined : id))}
              onClose={() => setOpenCluster((current) => (current === id ? undefined : current))}
              onThread={onThread}
            />
            {selected && renderPin(selected)}
          </Fragment>
        );
      })}
      {draftPosition && (
        <span
          className="whiteboard-feedback__pin whiteboard-feedback__draft-pin"
          style={{ ...draftPosition, ...feedbackAuthorColors(colorFor, viewerActorId) }}
          aria-hidden="true"
        >
          <FeedbackAuthorGlyph />
        </span>
      )}
      {picking && (
        <button
          type="button"
          className="whiteboard-feedback__pick-area"
          tabIndex={-1}
          aria-label="在白板选取备注位置"
          onClick={handlePickPoint}
        />
      )}
    </div>
  );
}
