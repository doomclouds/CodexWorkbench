import { useMemo, type ComponentProps } from 'react';
import type { BoardRoomSession } from '../data/rooms/index.js';
import { studioPages } from './routes.js';

const { whiteboard: WhiteboardPage } = studioPages;

type WhiteboardPageProps = ComponentProps<typeof WhiteboardPage>;

export type CreateRoomSession = (boardId: string) => BoardRoomSession;

type WhiteboardAppProps = WhiteboardPageProps & {
  readonly createRoomSession?: CreateRoomSession;
};

export function WhiteboardApp({ boardId, room, createRoomSession, ...props }: WhiteboardAppProps) {
  const session = useMemo(
    () => room ?? (boardId ? createRoomSession?.(boardId) : undefined),
    [room, boardId, createRoomSession],
  );

  return <WhiteboardPage {...props} boardId={boardId} room={session} />;
}
