import { Users } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  BoardRoomAgentWorkspace,
  BoardRoomContentChange,
  BoardRoomGestureGeometry,
  BoardRoomGesturePreview,
  BoardRoomParticipant,
  BoardRoomPoint,
  BoardRoomSession,
  BoardRoomState,
  BoardRoomViewport,
} from '../../data/rooms/index.js';
import type { CanvasProps } from '../../ui/domain/canvas/index.js';
import {
  canFollowParticipant,
  fitFollowViewport,
  participantKey,
  toRoomViewport,
  type RoomPresenceCamera,
  type RoomPresenceViewport,
} from './follow.js';
import { ParticipantControl } from './ParticipantControl.js';
import { AgentWorkspaceOverlay } from './AgentWorkspaceOverlay.js';
import { projectWorkspaceGeometry } from './agent-workspace-follow.js';
import { useAgentWorkspaceView, workspaceIsActive } from './agent-workspace-view.js';
import { PeerCursorOverlay } from './PeerCursorOverlay.js';
import { FocusedDocumentEditors, PeerEditingOverlay } from './PeerEditingOverlay.js';
import { useRoomChromeSnapshot } from './room-snapshot.js';
import { useAgentWorkspaceCamera } from './use-agent-workspace-camera.js';
import { usePeerGestures } from './use-peer-gestures.js';
import './room-presence.css';

export interface RoomPresenceSlot {
  readonly participants: ReactNode;
  readonly notice: ReactNode;
  readonly overlay: ReactNode;
  readonly renderPointerOverlay?: CanvasProps['renderPointerOverlay'];
  readonly focusedDocumentEditors?: ReactNode;
  readonly connection?: 'connecting' | 'reconnecting';
  readonly accessLost: boolean;
  readonly feedbackUpdateKey?: string;
  readonly viewerActorId?: string;
  readonly suggestionsUpdateKey?: string;
  readonly onStopFollowing?: () => void;
  readonly onViewportPreview?: (viewport: RoomPresenceCamera) => void;
  readonly onCursorChange: (point: BoardRoomPoint | undefined) => void;
  readonly onGesturePreviewChange: (gesture: BoardRoomGesturePreview | undefined) => void;
  readonly remoteGesturePreviews?: readonly BoardRoomGesturePreview[];
}

export interface RoomPresenceSurfaceProps {
  readonly participantsOpen?: boolean;
  readonly onParticipantsOpenChange?: (open: boolean) => void;
  readonly session: BoardRoomSession;
  readonly viewport?: RoomPresenceViewport;
  readonly cursor?: BoardRoomPoint;
  readonly editingObjectIds?: readonly string[];
  readonly objectGeometry?: ReadonlyMap<string, BoardRoomGestureGeometry>;
  readonly focusedDocumentId?: string;
  readonly paused: boolean;
  readonly detachSequence: number;
  readonly onViewportRequest: (viewport: RoomPresenceCamera) => void;
  readonly onCanvasFocus?: () => void;
  readonly onContentChanged?: (change: BoardRoomContentChange) => void;
  readonly onTitleChanged?: (title: string) => void;
  readonly onAccessLost?: () => void;
  readonly render: (slot: RoomPresenceSlot) => ReactNode;
}

interface FollowSelection {
  readonly kind: 'person' | 'agent';
  readonly actorId: string;
  readonly session: BoardRoomSession;
  readonly detachSequence: number;
  readonly displayName: string;
}

interface PublishedGesture {
  readonly session: BoardRoomSession;
  readonly preview: BoardRoomGesturePreview;
}

function RoomPresenceNotice({
  status,
  paused,
  waitingForViewport,
  agent,
  name,
  onStop,
}: {
  readonly status: BoardRoomState['status'];
  readonly paused: boolean;
  readonly waitingForViewport: boolean;
  readonly agent: boolean;
  readonly name?: string;
  readonly onStop: () => void;
}) {
  if (status === 'accessLost') {
    return (
      <div className="room-presence-banner" role="status">
        白板访问已撤销
      </div>
    );
  }

  const reconnecting = status === 'reconnecting';
  if (!name) {
    return null;
  }

  let text = '正在跟随 ' + name + (agent ? ' 的工作区' : ' 的视角');
  if (reconnecting) {
    text = '正在重新连接白板 · 暂停跟随 ' + name;
  } else if (paused) {
    text = '已暂停跟随 ' + name;
  } else if (waitingForViewport) {
    text = '正在等待 ' + name + ' 的视口';
  }

  return (
    <div className="room-presence-banner" data-agent-follow={agent || undefined}>
      <Users size={14} aria-hidden="true" />
      <span role="status">{text}</span>
      <button type="button" className="room-presence-link" onClick={onStop}>
        停止跟随
      </button>
    </div>
  );
}

function usePublishPresence(
  session: BoardRoomSession,
  { status, canEdit }: Pick<BoardRoomState, 'status' | 'canEdit'>,
  viewport: BoardRoomViewport | undefined,
  cursor: BoardRoomPoint | undefined,
  following: boolean,
  paused: boolean,
  editingObjectIds: readonly string[] | undefined,
) {
  const pointer = useRef<BoardRoomPoint | undefined>(cursor);
  const liveViewport = useRef(viewport);
  const gesture = useRef<PublishedGesture | undefined>(undefined);
  const canPublishGesture = !paused && status === 'online' && canEdit;
  const centerX = viewport?.centerX;
  const centerY = viewport?.centerY;
  const zoom = viewport?.zoom;
  const width = viewport?.width;
  const height = viewport?.height;
  const cursorX = cursor?.x;
  const cursorY = cursor?.y;
  const restoreCommittedViewport = useEffectEvent(() => {
    liveViewport.current = viewport;
  });
  useLayoutEffect(() => {
    restoreCommittedViewport();
  }, [session, centerX, centerY, zoom, width, height]);
  useEffect(() => {
    pointer.current =
      cursorX === undefined || cursorY === undefined ? undefined : { x: cursorX, y: cursorY };
  }, [session, cursorX, cursorY]);

  function currentGesture() {
    const sample = gesture.current;
    return sample?.session === session ? sample.preview : undefined;
  }

  function sendPresence() {
    session.publishPresence({
      viewport: liveViewport.current,
      cursor: pointer.current,
      following,
      gesture: currentGesture(),
      ...(editingObjectIds?.length ? { editingObjectIds } : {}),
    });
  }

  const publish = useEffectEvent(() => {
    if (paused) {
      pointer.current = undefined;
    }
    if (!canPublishGesture) {
      gesture.current = undefined;
    }

    sendPresence();
  });
  useEffect(() => {
    if (status !== 'accessLost') {
      publish();
    }
  }, [
    session,
    status,
    centerX,
    centerY,
    zoom,
    width,
    height,
    cursorX,
    cursorY,
    following,
    paused,
    canPublishGesture,
    editingObjectIds,
  ]);

  return {
    previewViewport(this: void, next: BoardRoomViewport) {
      liveViewport.current = next;
      sendPresence();
    },
    onCursorChange(this: void, point: BoardRoomPoint | undefined) {
      if (!paused && status !== 'accessLost') {
        pointer.current = point;
        sendPresence();
      }
    },
    onGesturePreviewChange(this: void, preview: BoardRoomGesturePreview | undefined) {
      if (canPublishGesture && preview !== currentGesture()) {
        gesture.current = preview && { session, preview };
        sendPresence();
      }
    },
  };
}

function useRoomSession({
  session,
  onContentChanged,
  onTitleChanged,
  onAccessLost,
}: RoomPresenceSurfaceProps) {
  const snapshot = useRoomChromeSnapshot(session);
  const forwardContentChange = useEffectEvent((change: BoardRoomContentChange) =>
    onContentChanged?.(change),
  );
  const forwardAccessLost = useEffectEvent(() => onAccessLost?.());
  const forwardTitleChange = useEffectEvent((title: string) => onTitleChanged?.(title));
  useEffect(
    () =>
      session.open({
        onContentChanged: (change) => forwardContentChange(change),
        onTitleChanged: (title) => forwardTitleChange(title),
        onAccessLost: () => forwardAccessLost(),
      }),
    [session],
  );

  return snapshot;
}

function useFollowCamera(
  targetId: string | undefined,
  next: RoomPresenceCamera | undefined,
  onViewportRequest: RoomPresenceSurfaceProps['onViewportRequest'],
) {
  const x = next?.x;
  const y = next?.y;
  const zoom = next?.zoom;
  const requestCamera = useEffectEvent((camera: RoomPresenceCamera) => onViewportRequest(camera));
  useEffect(() => {
    if (x !== undefined && y !== undefined && zoom !== undefined) {
      requestCamera({ x, y, zoom });
    }
  }, [targetId, x, y, zoom]);
}

function activeFollow(
  selection: FollowSelection | undefined,
  available: boolean,
  status: BoardRoomState['status'],
  { session, detachSequence }: Pick<RoomPresenceSurfaceProps, 'session' | 'detachSequence'>,
) {
  const ownsSelection =
    selection?.session === session && selection.detachSequence === detachSequence;
  const peerGone = status === 'online' && !available;
  const agentDisconnected = selection?.kind === 'agent' && status !== 'online';
  const stopped = peerGone || agentDisconnected || status === 'accessLost';
  return ownsSelection && !stopped ? selection : undefined;
}

interface FollowCandidates {
  readonly participants: readonly BoardRoomParticipant[];
  readonly workspaces: readonly BoardRoomAgentWorkspace[];
}

function followCandidate(selection: FollowSelection | undefined, candidates: FollowCandidates) {
  const { participants, workspaces } = candidates;
  if (selection?.kind === 'agent') {
    const workspace = workspaces.find(
      ({ agentId, areas }) => agentId === selection.actorId && areas.length > 0,
    );

    return {
      available: workspace !== undefined,
      name: workspace?.label,
      waiting: !workspace?.areas.length,
    };
  }

  const peer = participants.find(({ actorId }) => actorId === selection?.actorId);
  return {
    peer,
    available: Boolean(peer && !peer.following),
    name: peer?.displayName,
    waiting: !peer?.viewport,
  };
}

function useFollowSelection(
  { session, detachSequence }: Pick<RoomPresenceSurfaceProps, 'session' | 'detachSequence'>,
  status: BoardRoomState['status'],
  candidates: FollowCandidates,
  canStartFollow: boolean,
) {
  const [selection, setSelection] = useState<FollowSelection>();
  const { available, peer, name, waiting } = followCandidate(selection, candidates);
  const target = activeFollow(selection, available, status, { session, detachSequence });
  if (selection && !target) {
    setSelection(undefined);
  }

  function handleFollow(participant: BoardRoomParticipant) {
    if (participant.actorId === target?.actorId) {
      setSelection(undefined);
    } else if (canStartFollow && canFollowParticipant(participant)) {
      setSelection({
        kind: 'person',
        actorId: participant.actorId,
        displayName: participant.displayName,
        session,
        detachSequence,
      });
    }
  }

  function handleFollowAgent(id: string) {
    if (target?.kind === 'agent' && id === target.actorId) {
      setSelection(undefined);
      return;
    }

    const workspace = candidates.workspaces.find(
      ({ agentId, areas }) => agentId === id && areas.length > 0,
    );

    if (workspace && canStartFollow) {
      setSelection({
        kind: 'agent',
        actorId: id,
        displayName: workspace.label || 'Agent',
        session,
        detachSequence,
      });
    }
  }

  return {
    target,
    peer,
    handleFollow,
    handleFollowAgent,
    stop: () => setSelection(undefined),
    waitingForViewport: waiting,
    name: target && (name || target.displayName),
  };
}

function roomViewportPreview(
  allowed: boolean,
  viewport: RoomPresenceViewport | undefined,
  publish: (viewport: BoardRoomViewport) => void,
) {
  if (!allowed || !viewport) {
    return undefined;
  }

  return (next: RoomPresenceCamera) => {
    const projected = toRoomViewport({ ...viewport, ...next });
    if (projected) {
      publish(projected);
    }
  };
}

function useRoomFollow(
  props: RoomPresenceSurfaceProps,
  snapshot: ReturnType<typeof useRoomChromeSnapshot>,
  workspaces: readonly BoardRoomAgentWorkspace[],
) {
  const { session, viewport, cursor, paused, onViewportRequest, editingObjectIds } = props;
  const { status, participants } = snapshot;
  const roomViewport = toRoomViewport(viewport);
  const canStartFollow = status === 'online' && !paused && roomViewport !== undefined;
  const follow = useFollowSelection(props, status, { participants, workspaces }, canStartFollow);
  const { target, peer } = follow;
  const canApply = status === 'online' && !paused && target !== undefined;
  const next = canApply ? fitFollowViewport(peer?.viewport, viewport) : undefined;
  useFollowCamera(peer && participantKey(peer), next, onViewportRequest);
  useAgentWorkspaceCamera(
    session.scheduleFrame,
    target?.kind === 'agent' ? target.actorId : undefined,
    workspaces,
    viewport,
    canApply && !editingObjectIds?.length,
    onViewportRequest,
  );
  const canPublishViewport = !paused && !target;
  const publish = usePublishPresence(
    session,
    snapshot,
    canPublishViewport ? roomViewport : undefined,
    cursor,
    Boolean(target),
    paused,
    status === 'online' && snapshot.canEdit ? editingObjectIds : undefined,
  );

  const noOverlays = participants.length === 0 && workspaces.length === 0;
  const canPreviewViewport = canStartFollow && canPublishViewport && noOverlays;
  const onViewportPreview = roomViewportPreview(
    canPreviewViewport,
    viewport,
    publish.previewViewport,
  );

  return { ...follow, participants, canStartFollow, publish, onViewportPreview };
}

export function RoomPresenceSurface(props: RoomPresenceSurfaceProps) {
  const { paused, viewport, render, session, objectGeometry, focusedDocumentId } = props;
  const snapshot = useRoomSession(props);
  const { status } = snapshot;
  const currentWorkspaces = useAgentWorkspaceView(session);
  const workspaces = useMemo(
    () => projectWorkspaceGeometry(currentWorkspaces, objectGeometry),
    [currentWorkspaces, objectGeometry],
  );
  const activeWorkspaces = useMemo(() => workspaces.filter(workspaceIsActive), [workspaces]);
  const follow = useRoomFollow(props, snapshot, activeWorkspaces);
  const remoteGestures = usePeerGestures(session);
  const releaseWorkspace =
    status === 'online' && snapshot.canReleaseAgentActivity
      ? session.releaseAgentWorkspace?.bind(session)
      : undefined;
  const focusedDocumentEditors = focusedDocumentId && (
    <FocusedDocumentEditors session={session} objectId={focusedDocumentId} />
  );
  const overlayViewport = status === 'online' && !paused ? viewport : undefined;

  return render({
    accessLost: status === 'accessLost',
    connection: status === 'connecting' || status === 'reconnecting' ? status : undefined,
    feedbackUpdateKey: snapshot.feedbackUpdateKey,
    viewerActorId: snapshot.actorId,
    suggestionsUpdateKey: snapshot.suggestionsUpdateKey,
    focusedDocumentEditors,
    onStopFollowing: follow.target ? follow.stop : undefined,
    onCursorChange: follow.publish.onCursorChange,
    onGesturePreviewChange: follow.publish.onGesturePreviewChange,
    onViewportPreview: remoteGestures?.length ? undefined : follow.onViewportPreview,
    remoteGesturePreviews: paused ? undefined : remoteGestures,
    participants: status !== 'accessLost' && (
      <ParticipantControl
        panelOpen={props.participantsOpen}
        onPanelOpenChange={props.onParticipantsOpenChange}
        participants={follow.participants}
        targetActor={follow.target?.actorId}
        canStartFollow={follow.canStartFollow}
        preview={paused}
        reconnecting={status === 'reconnecting'}
        onFollow={follow.handleFollow}
        agents={{
          workspaces,
          onlineAgentIds: snapshot.onlineAgentIds,
          readingAgentIds: snapshot.readingAgentIds,
          followedAgentId: follow.target?.kind === 'agent' ? follow.target.actorId : undefined,
          onFollow: follow.handleFollowAgent,
          onRelease: releaseWorkspace,
        }}
      />
    ),
    notice: (
      <RoomPresenceNotice
        status={status}
        paused={paused}
        waitingForViewport={follow.waitingForViewport}
        agent={follow.target?.kind === 'agent'}
        name={follow.name}
        onStop={follow.stop}
      />
    ),
    overlay: overlayViewport && (
      <>
        <AgentWorkspaceOverlay
          workspaces={workspaces}
          viewport={overlayViewport}
          onRelease={releaseWorkspace}
          onCanvasFocus={props.onCanvasFocus}
        />
        <PeerEditingOverlay
          session={session}
          viewport={overlayViewport}
          objectGeometry={objectGeometry}
        />
      </>
    ),
    renderPointerOverlay: overlayViewport
      ? (objectAt) => (
          <PeerCursorOverlay
            session={session}
            viewport={overlayViewport}
            followedActorId={follow.peer?.actorId}
            objectAt={objectAt}
          />
        )
      : undefined,
  });
}
