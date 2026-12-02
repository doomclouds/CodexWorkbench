import { useState } from 'react';
import type { BoardEditReceipt } from '../../data/whiteboard/index.js';
import type { CanvasViewport } from '../../ui/domain/canvas/index.js';
import { SvgSourceDialog, type SvgSourceDraft } from './SvgSourceDialog.js';
import type { useGeometryEdits } from './geometry-session.js';

type GeometryEditing = ReturnType<typeof useGeometryEdits>;
type AppliedEdit = Extract<BoardEditReceipt, { kind: 'applied' }>;

const initialTitle = 'SVG 图解';
const insertionMargin = 80;

export function useBoardSvgCreation() {
  const [draft, setDraft] = useState<SvgSourceDraft>();
  const [submitted, setSubmitted] = useState(false);

  function handleOpen() {
    setDraft({ title: initialTitle, source: '' });
    setSubmitted(false);
  }

  function handleClose() {
    setDraft(undefined);
    setSubmitted(false);
  }

  function complete(receipt: AppliedEdit, ids: readonly string[]) {
    if (receipt.objects.some(({ id, kind }) => kind === 'svg' && ids.includes(id))) {
      handleClose();
    }
  }

  function save(geometry: GeometryEditing, viewport: CanvasViewport, canInsert: boolean) {
    if (submitted && geometry.state.kind === 'unknown') {
      geometry.retryEdit();
      return;
    }
    if (!canInsert || !draft?.source.trim()) {
      return;
    }

    setSubmitted(true);
    geometry.handleEdit({
      kind: 'create',
      interactionId: 'create-svg',
      object: {
        kind: 'svg',
        label: draft.title.trim() || initialTitle,
        geometry: {
          x: (insertionMargin - viewport.x) / viewport.zoom,
          y: (insertionMargin - viewport.y) / viewport.zoom,
          width: 1280,
          height: 720,
          rotation: 0,
        },
        metadata: { source: draft.source },
      },
    });
  }

  return { draft, submitted, handleOpen, handleClose, setDraft, save, complete };
}

interface BoardSvgCreationProps {
  readonly creation: ReturnType<typeof useBoardSvgCreation>;
  readonly geometry: GeometryEditing;
  readonly viewport: CanvasViewport;
  readonly canInsert: boolean;
  readonly onRestoreFocus: () => void;
}

export function BoardSvgCreation({
  creation,
  geometry,
  viewport,
  canInsert,
  onRestoreFocus,
}: BoardSvgCreationProps) {
  const { draft, submitted } = creation;
  if (!draft) {
    return null;
  }

  const { state } = geometry;
  const busy = state.kind === 'saving' || state.kind === 'checking';
  const error = submitted && 'detail' in state ? state.detail : undefined;

  return (
    <SvgSourceDialog
      mode="create"
      draft={draft}
      saving={submitted && busy}
      retryOriginal={submitted && state.kind === 'unknown'}
      error={error}
      onChange={creation.setDraft}
      onClose={creation.handleClose}
      onSave={() => creation.save(geometry, viewport, canInsert)}
      onRestoreFocus={onRestoreFocus}
    />
  );
}
