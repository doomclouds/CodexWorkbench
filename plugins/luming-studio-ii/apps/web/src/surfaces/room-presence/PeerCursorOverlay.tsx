import type { BoardRoomSession } from '../../data/rooms/index.js';
import type { CanvasObjectAt } from '../../ui/domain/canvas/index.js';
import { cursorLabelColor, participantColor, type RoomPresenceViewport } from './follow.js';
import { useRoomCursorSnapshot } from './room-snapshot.js';

interface PeerCursorOverlayProps {
  readonly session: BoardRoomSession;
  readonly viewport: RoomPresenceViewport;
  readonly followedActorId?: string;
  readonly objectAt: CanvasObjectAt;
}

export function PeerCursorOverlay({
  session,
  viewport,
  followedActorId,
  objectAt,
}: PeerCursorOverlayProps) {
  const cursors = useRoomCursorSnapshot(session);
  return (
    <div className="room-presence-cursors" aria-hidden="true">
      {cursors.map((participant) => {
        const { cursor, actorId, displayName } = participant;
        if (!cursor) {
          return null;
        }

        const x = cursor.x * viewport.zoom + viewport.x;
        const y = cursor.y * viewport.zoom + viewport.y;
        const visibleX = x >= 0 && x <= viewport.width;
        const visibleY = y >= 0 && y <= viewport.height;
        if (!visibleX || !visibleY) {
          return null;
        }

        const color = participantColor(actorId);
        const object =
          actorId === followedActorId && viewport.zoom <= 0.5
            ? objectAt(cursor, viewport.zoom)
            : undefined;
        const target =
          object?.kind === 'shape' ? object.label.trim().split(/\r?\n/u)[0] : undefined;
        const label = target ? displayName + ' · ' + target : displayName;
        const gap = 4;
        const labelOnLeft = x > viewport.width / 2;
        const labelAbove = y + 42 > viewport.height;
        const availableWidth = labelOnLeft ? x - gap * 2 : viewport.width - x - 13 - gap;
        return (
          <div key={actorId} className="room-presence-cursor" style={{ left: x, top: y }}>
            <svg width="18" height="23" viewBox="0 0 18 23" aria-hidden="true">
              <path d="M2 1 16 14 10 15 7 21 2 1Z" fill={color} stroke="#fff" strokeWidth="1.4" />
            </svg>
            <span
              style={{
                backgroundColor: color,
                color: cursorLabelColor(color),
                left: labelOnLeft ? undefined : 13,
                right: labelOnLeft ? gap : undefined,
                top: labelAbove ? undefined : 18,
                bottom: labelAbove ? gap : undefined,
                maxWidth: Math.max(0, Math.min(240, availableWidth)),
              }}
              title={label}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
