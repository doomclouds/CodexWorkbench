import type { ComponentType } from 'react';
import type { CanvasObjectCapabilities, CanvasObjectDraft } from '../contracts.js';
import type { CanvasPrimitiveFrameProps } from './built-in-frames.js';
import { embedCaptionGap, embedCaptionHeight } from './caption-metrics.js';
import './CanvasObjectContent.css';

interface CanvasObjectContentProps extends Omit<CanvasPrimitiveFrameProps, 'showCaption'> {
  readonly interactive: boolean;
  readonly inert: boolean;
  readonly ownsFrame: boolean;
  readonly canEdit: boolean;
  readonly locked: boolean;
  readonly mode: CanvasObjectCapabilities['content'];
  readonly Frame?: ComponentType<CanvasPrimitiveFrameProps>;
}

const draggableBodyKinds = new Set<CanvasObjectDraft['kind']>(['link', 'image', 'table']);

function VideoDragCaption({
  zoom,
  canEdit,
  locked,
}: Pick<CanvasObjectContentProps, 'zoom' | 'canEdit' | 'locked'>) {
  const scale = 1 / zoom;

  return (
    <div
      className="studio-ui-canvas-embedded-title"
      data-canvas-external-title=""
      style={{
        insetBlockEnd: `calc(100% + ${embedCaptionGap * scale}px)`,
        transform: `scale(${scale})`,
      }}
    >
      <button
        className="studio-ui-canvas-embedded-grip"
        data-canvas-drag-surface="title"
        type="button"
        aria-label="移动 视频"
        title={locked ? '视频位置已锁定' : '拖动把手移动 视频'}
        disabled={!canEdit || locked}
        style={{ inlineSize: embedCaptionHeight, blockSize: embedCaptionHeight }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <circle cx="9" cy="6" r="1" />
          <circle cx="15" cy="6" r="1" />
          <circle cx="9" cy="12" r="1" />
          <circle cx="15" cy="12" r="1" />
          <circle cx="9" cy="18" r="1" />
          <circle cx="15" cy="18" r="1" />
        </svg>
      </button>
    </div>
  );
}

export function CanvasObjectContent({
  interactive,
  inert,
  ownsFrame,
  canEdit,
  locked,
  mode,
  Frame,
  ...frame
}: CanvasObjectContentProps) {
  const { object, content, selected, zoom } = frame;
  const showCaption = mode === 'passive';
  const primitive = Frame && (
    <Frame {...frame} content={showCaption ? content : undefined} showCaption={showCaption} />
  );

  const hasGrip = ownsFrame && selected && object.kind === 'video';
  const canDragBody = ownsFrame && draggableBodyKinds.has(object.kind);

  if (showCaption) {
    return (
      primitive ?? <div className="studio-ui-canvas-object-label">{content ?? object.label}</div>
    );
  }

  return (
    <>
      {primitive}
      {!ownsFrame && <div className="studio-ui-canvas-native-title">{object.label}</div>}
      <div
        className="studio-ui-canvas-native-content"
        data-canvas-native={interactive ? '' : undefined}
        data-canvas-owned-frame={ownsFrame ? '' : undefined}
        data-canvas-drag-surface={canDragBody ? 'body' : undefined}
        inert={inert}
      >
        {content}
      </div>
      {hasGrip && <VideoDragCaption zoom={zoom} canEdit={canEdit} locked={locked} />}
    </>
  );
}
