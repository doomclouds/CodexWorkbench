import { useState } from 'react';
import type { BoardEditReceipt } from '../../data/whiteboard/index.js';
import type { CanvasViewport } from '../../ui/domain/canvas/index.js';
import { SvgSourceDialog } from './SvgSourceDialog.js';
import type { useGeometryEdits } from './geometry-session.js';

type GeometryEditing = ReturnType<typeof useGeometryEdits>;
type AppliedEdit = Extract<BoardEditReceipt, { kind: 'applied' }>;

const insertionMargin = 80;

export function useBoardSvgCreation() {
  const [draft, setDraft] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  const [pasted, setPasted] = useState(false);
  const [pasteError, setPasteError] = useState<string>();

  function handleOpen() {
    setDraft('');
    setSubmitted(false);
    setPasted(false);
    setPasteError(undefined);
  }

  function handlePastedSource(source: string) {
    setDraft(source);
    setSubmitted(false);
    setPasted(true);
    setPasteError(undefined);
  }

  function handleClose() {
    setDraft(undefined);
    setSubmitted(false);
    setPasted(false);
    setPasteError(undefined);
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
    if (!canInsert || !draft?.trim()) {
      return;
    }

    setSubmitted(true);
    geometry.handleEdit({
      kind: 'create',
      interactionId: 'create-svg',
      object: {
        kind: 'svg',
        label: 'SVG 图解',
        geometry: {
          x: (insertionMargin - viewport.x) / viewport.zoom,
          y: (insertionMargin - viewport.y) / viewport.zoom,
          width: 1280,
          height: 720,
          rotation: 0,
        },
        metadata: { source: draft },
      },
    });
  }

  return {
    draft,
    submitted,
    pasted,
    pasteError,
    setPasteError,
    handleOpen,
    handlePastedSource,
    handleClose,
    setDraft,
    save,
    complete,
  };
}

interface BoardSvgCreationProps {
  readonly creation: ReturnType<typeof useBoardSvgCreation>;
  readonly geometry: GeometryEditing;
  readonly viewport: CanvasViewport;
  readonly canInsert: boolean;
  readonly onRestoreFocus: () => void;
  readonly onPasteText: (text: string) => string | undefined;
}

export function BoardSvgCreation({
  creation,
  geometry,
  viewport,
  canInsert,
  onRestoreFocus,
  onPasteText,
}: BoardSvgCreationProps) {
  const { draft, submitted } = creation;
  if (draft === undefined) {
    return null;
  }

  const { state } = geometry;
  const busy = state.kind === 'saving' || state.kind === 'checking';
  const error = submitted && 'detail' in state ? state.detail : undefined;

  return (
    <SvgSourceDialog
      source={draft}
      saving={submitted && busy}
      retryOriginal={submitted && state.kind === 'unknown'}
      error={creation.pasteError ?? error}
      fromClipboard={creation.pasted}
      onPasteText={() => {
        const failure = onPasteText(draft);
        if (failure) {
          creation.setPasteError(failure);
        } else {
          creation.handleClose();
        }
      }}
      onChange={(source) => {
        creation.setPasteError(undefined);
        creation.setDraft(source);
      }}
      onClose={creation.handleClose}
      onSave={() => {
        creation.setPasteError(undefined);
        creation.save(geometry, viewport, canInsert);
      }}
      onRestoreFocus={onRestoreFocus}
    />
  );
}
