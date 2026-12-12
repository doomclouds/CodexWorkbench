import { useEffectEvent, useLayoutEffect, useState } from 'react';
import type { DocumentActivity, DocumentObjectProps } from './contracts.js';
import { useDocumentEditor } from './useDocumentEditor.js';

interface DocumentView {
  readonly mode: DocumentActivity['mode'];
  readonly focusBlockId?: string;
}

function documentMode(
  mode: DocumentView['mode'],
  { focusedReading, readOnly }: DocumentObjectProps,
  composing: boolean,
): DocumentView['mode'] {
  const blockedEditor = mode === 'edit' && readOnly && !composing;
  const focusedReader = focusedReading && mode === 'inline';

  return focusedReader || blockedEditor ? 'read' : mode;
}

export function useDocumentView(props: DocumentObjectProps, composing: boolean) {
  const {
    focusedReading: focused = false,
    readOnly,
    annotationActive,
    editRequest,
    onOpenPresentation,
  } = props;
  const [view, setView] = useState<DocumentView>({ mode: 'inline' });
  const [wasFocused, setWasFocused] = useState(focused);
  const [consumedEditRequest, setConsumedEditRequest] = useState<number>();
  const mode = documentMode(view.mode, props, composing);
  const loadingRequest = mode === 'edit' && !annotationActive ? view : undefined;
  const module = useDocumentEditor(loadingRequest);
  const editor = mode === 'edit' ? module.editor : undefined;
  const displayMode = mode === 'edit' && !editor ? 'read' : mode;
  const hosted = Boolean(onOpenPresentation);
  const seekBoardFocus = hosted && mode !== 'inline' && !focused;
  const requestBoardFocus = useEffectEvent(() => onOpenPresentation?.());

  if (wasFocused !== focused) {
    setWasFocused(focused);
    if (!focused) {
      setView({ mode: 'inline' });
    }
  }
  if (editRequest !== undefined && consumedEditRequest !== editRequest) {
    setConsumedEditRequest(editRequest);
    if (!readOnly && !annotationActive) {
      setView({ mode: 'edit' });
    }
  }

  useLayoutEffect(() => {
    if (seekBoardFocus) {
      requestBoardFocus();
    }
  }, [seekBoardFocus]);

  const standalone = mode !== 'inline' && !focused && !hosted;

  return { view, setView, mode: displayMode, standalone, editor, editorState: module.state };
}
