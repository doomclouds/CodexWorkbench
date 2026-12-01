import { expect, test } from 'vitest';
import {
  createRoomsApplication,
  RoomAccessError,
  RoomRoleChangedError,
  type RoomAccess,
} from '../../src/modules/rooms/application/index.js';
import type { RoomReader } from '../../src/modules/rooms/ports/index.js';

test('room subscriptions distinguish permission changes from loss of board access', () => {
  const original: RoomAccess = {
    role: 'editor',
    canEdit: true,
    displayName: 'Editor',
    boardRevision: 1n,
  };
  let access: RoomAccess | undefined = original;
  const reader: RoomReader = {
    access: () => access,
    timer: () => undefined,
    receipt: () => undefined,
  };
  const rooms = createRoomsApplication(
    {
      read: (work) => work(reader),
      write: () => {
        throw new Error('Subscription access is read-only');
      },
    },
    { nowMillis: () => 0 },
    'instance',
  );
  const key = { actorId: 'editor', viewId: 'view' };
  const listener = { deliver: () => undefined, close: () => undefined };
  const subscriptions = [
    rooms.subscribe('board', key, listener),
    rooms.subscribeAfter('board', key, undefined, listener),
  ];

  try {
    access = { ...original, displayName: 'Renamed', boardRevision: 2n };
    for (const subscription of subscriptions) {
      expect(subscription.currentAccess()).toEqual(access);
    }
    for (const changed of [
      { ...original, role: 'owner' as const },
      { ...original, canEdit: false },
    ]) {
      access = changed;
      for (const subscription of subscriptions) {
        expect(subscription.currentAccess).toThrow(RoomRoleChangedError);
      }
    }
    access = undefined;
    for (const subscription of subscriptions) {
      expect(subscription.currentAccess).toThrow(RoomAccessError);
      expect(subscription.currentAccess).not.toThrow(RoomRoleChangedError);
    }
  } finally {
    for (const subscription of subscriptions) {
      subscription.release();
    }
    rooms.close();
  }
});
