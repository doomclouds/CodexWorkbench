import { useSyncExternalStore } from 'react';
import type { CanvasViewport } from '../../ui/domain/canvas/index.js';

export function createWorkspaceFeed<T>(initial: T) {
  let current = initial;
  const listeners = new Set<() => void>();
  function publish() {
    for (const notify of listeners) {
      notify();
    }
  }

  function stage(next: T) {
    current = next;
    return publish;
  }

  return {
    read: () => current,
    stage,
    subscribe(this: void, notify: () => void) {
      listeners.add(notify);

      return () => {
        listeners.delete(notify);
      };
    },
    update(next: T) {
      if (next !== current) {
        stage(next)();
      }
    },
  };
}

export type WorkspaceViewportFeed = ReturnType<typeof createWorkspaceFeed<CanvasViewport>>;

const noopSubscribe = () => () => {};

export function useViewportFeed<T extends CanvasViewport>(
  viewport: T,
  feed?: WorkspaceViewportFeed,
) {
  return useSyncExternalStore(feed?.subscribe ?? noopSubscribe, feed?.read ?? (() => viewport));
}
