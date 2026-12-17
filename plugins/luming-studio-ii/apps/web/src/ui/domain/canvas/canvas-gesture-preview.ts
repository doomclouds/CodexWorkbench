import { useEffect, useEffectEvent } from 'react';
import type { CanvasFrame } from './canvas-frame.js';
import type { CanvasGesturePreview, CanvasObjectChange, CanvasProps } from './contracts.js';
import { changeGeometry, editableTarget, type SceneIndex } from './scene/index.js';

const maximumPreviewObjects = 32;

function previewOutput(intent: CanvasFrame['preview']): CanvasGesturePreview | undefined {
  if (!intent || intent.kind === 'connect' || intent.changes.length > maximumPreviewObjects) {
    return;
  }

  return {
    kind: intent.kind,
    changes: intent.changes.map(({ id, expectedVersion, geometry }) => ({
      id,
      expectedVersion,
      geometry,
    })),
  };
}

export function useCanvasGesturePreview(
  { preview: intent, gesturePointer }: CanvasFrame,
  publish: CanvasProps['onGesturePreviewChange'],
  publishPointer: CanvasProps['onWorldPointerChange'],
  editable: boolean,
) {
  const sendPointer = useEffectEvent((point: CanvasFrame['gesturePointer']) =>
    publishPointer?.(point),
  );
  const send = useEffectEvent((preview: CanvasGesturePreview | undefined) => publish?.(preview));
  const enabled = publish !== undefined;
  useEffect(() => {
    if (gesturePointer && editable) {
      sendPointer(gesturePointer);
    }
  }, [gesturePointer, editable]);
  useEffect(() => {
    if (enabled) {
      send(editable ? previewOutput(intent) : undefined);
    }
  }, [editable, enabled, intent]);
  useEffect(() => {
    if (enabled) {
      return () => send(undefined);
    }
  }, [enabled]);
}

export function applyGesturePreviews(
  index: SceneIndex,
  local: ReadonlyMap<string, CanvasObjectChange>,
  frames: CanvasProps['remoteGesturePreviews'],
) {
  let projected: Map<string, CanvasObjectChange> | undefined;
  for (const { kind, changes } of frames ?? []) {
    for (const change of changes) {
      if (editableTarget(index, local, change.id, change)) {
        projected ??= new Map(local);
        projected.set(change.id, changeGeometry(change, { kind }, index));
      }
    }
  }

  return projected ?? local;
}
