import { useMemo } from 'react';
import type { CanvasProjection } from './canvas-creation.js';
import { canConnectTo, connectorDraft } from './canvas-creation.js';
import type { CanvasFrame } from './canvas-frame.js';
import { isCurrentEdit } from './canvas-model.js';
import { resolveConnection } from './connectors/geometry.js';
import type {
  CanvasDuplicateIntent,
  CanvasEditIntent,
  CanvasGeometry,
  CanvasObjectChange,
  CanvasObjectDraft,
} from './contracts.js';
import { projectObject } from './scene/index.js';

function viewOfDraft(
  key: string,
  object: CanvasObjectDraft,
  { index, pending }: CanvasProjection,
  copies?: ReadonlyMap<string, CanvasGeometry>,
) {
  if (object.kind !== 'connector') {
    return { key, object };
  }

  function geometryForId(id: string) {
    const target = index.get(id);
    if (target && canConnectTo(target)) {
      return copies?.get(id) ?? projectObject(index, pending, id)?.geometry;
    }
  }

  const connectorRoute = resolveConnection(object.connection, geometryForId, object.strokeWidth);

  return { key, object: { ...object, geometry: connectorRoute.geometry }, connectorRoute };
}

function duplicateDrafts(
  intent: CanvasDuplicateIntent,
  view: CanvasProjection,
  display: CanvasProjection,
) {
  const { index, pending } = view;
  if (!isCurrentEdit(index, pending, intent.sources)) {
    return [];
  }

  const copies = new Map(intent.sources.map(({ id, geometry }) => [id, geometry]));
  return intent.sources.flatMap((change) => {
    const object = index.get(change.id);
    if (!object) {
      return [];
    }

    const draft =
      object.kind === 'connector'
        ? {
            ...object,
            connection: change.connection ?? object.connection,
            geometry: change.geometry,
          }
        : { ...object, geometry: change.geometry };

    return viewOfDraft(intent.interactionId + ':' + change.id, draft, display, copies);
  });
}

function draftsForIntent(
  intent: CanvasEditIntent,
  view: CanvasProjection,
  display: CanvasProjection,
) {
  if (intent.kind === 'duplicate') {
    return duplicateDrafts(intent, view, display);
  }

  if (intent.kind === 'create') {
    const draft = viewOfDraft(intent.interactionId, intent.object, display);
    if (!intent.link) {
      return [draft];
    }

    const { source, target, style } = intent.link;
    const link = connectorDraft(
      {
        start: {
          point: source.point,
          attachment: { objectId: source.objectId, port: source.port },
        },
        end: { point: target.point },
      },
      display,
      style,
    );

    return [draft, viewOfDraft(intent.interactionId + ':connector', link, display)];
  }

  return [];
}

export function useCanvasDrafts(
  pendingEdits: readonly CanvasEditIntent[] | undefined,
  draft: CanvasFrame['draft'],
  { index, pending }: CanvasProjection,
  peerChanges: ReadonlyMap<string, CanvasObjectChange>,
) {
  const drafts = useMemo(
    () =>
      pendingEdits?.flatMap((intent) =>
        draftsForIntent(intent, { index, pending }, { index, pending: peerChanges }),
      ) ?? [],
    [index, pending, pendingEdits, peerChanges],
  );

  return draft
    ? [...drafts, ...draftsForIntent(draft, { index, pending }, { index, pending: peerChanges })]
    : drafts;
}
