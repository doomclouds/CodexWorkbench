import { useEffect, useEffectEvent } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { DocumentObjectProps } from './contracts.js';
import type { useDocumentViewport } from './useDocumentViewport.js';

interface NotePoint {
  readonly x: number;
  readonly y: number;
}

function annotationBlock(target: EventTarget | null) {
  if (target instanceof Element) {
    return target.closest<HTMLElement>('[data-document-annotation-target]')?.dataset
      .documentReadBlock;
  }
}

export function plainDocumentInput(event: KeyboardEvent | MouseEvent): boolean {
  return ![event.altKey, event.ctrlKey, event.metaKey, event.shiftKey].some(Boolean);
}

export function useDocumentAnnotations(
  { annotationActive, interactive = true, focusedReading, onAnnotate }: DocumentObjectProps,
  { readSelection, noteForBlock }: ReturnType<typeof useDocumentViewport>,
  editing: boolean,
) {
  const enabled = annotationActive === true && !editing && Boolean(onAnnotate);

  function annotate() {
    const selection = readSelection();
    if (selection) {
      onAnnotate?.(selection);
    }
  }

  const annotateSelection = useEffectEvent(() => {
    if (interactive) {
      annotate();
    }
  });
  useEffect(() => {
    if (enabled) {
      annotateSelection();
    }
  }, [enabled]);

  function send(
    event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>,
    point?: NotePoint,
  ) {
    const id = annotationBlock(event.target);
    const note = id && noteForBlock(id, point);
    if (!note) {
      return false;
    }

    event.preventDefault();
    event.stopPropagation();
    onAnnotate?.(note);

    return true;
  }

  function handleAnnotationClick(event: MouseEvent<HTMLDivElement>) {
    if (!enabled || event.button !== 0 || event.defaultPrevented) {
      return;
    }

    if (plainDocumentInput(event)) {
      send(event, { x: event.clientX, y: event.clientY });
    }
  }

  function handleAnnotationKey(event: KeyboardEvent<HTMLDivElement>) {
    const activates = event.key === 'Enter' || event.key === ' ';
    const ignored = event.nativeEvent.isComposing || event.repeat || event.defaultPrevented;
    if (!enabled || !activates || ignored) {
      return false;
    }

    return plainDocumentInput(event) && send(event);
  }

  return {
    enabled,
    allowReadBody: interactive || enabled,
    useNativeSurface: focusedReading || enabled,
    onAnnotate: onAnnotate ? annotate : undefined,
    handleAnnotationClick,
    handleAnnotationKey,
  };
}
