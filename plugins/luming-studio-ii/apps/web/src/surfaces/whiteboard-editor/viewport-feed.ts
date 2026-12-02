import { useSyncExternalStore } from 'react';
import type { CanvasViewport } from '../../ui/domain/canvas/index.js';

export function createViewportFeed(initial: CanvasViewport) {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    subscribe(this: void, notify: () => void) {
      listeners.add(notify);

      return () => {
        listeners.delete(notify);
      };
    },
    update(next: CanvasViewport) {
      if (next !== current) {
        current = next;
        listeners.forEach((notify) => notify());
      }
    },
  };
}

export type WorkspaceViewportFeed = ReturnType<typeof createViewportFeed>;

const noopSubscribe = () => () => {};

export function useViewportFeed<T extends CanvasViewport>(
  viewport: T,
  feed?: WorkspaceViewportFeed,
) {
  return useSyncExternalStore(feed?.subscribe ?? noopSubscribe, feed?.read ?? (() => viewport));
}
