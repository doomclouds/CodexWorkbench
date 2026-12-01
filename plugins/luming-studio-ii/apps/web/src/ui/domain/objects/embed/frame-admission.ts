interface FrameQueue {
  readonly pending: Set<() => void>;
  frame?: number;
}

const admissionsPerAnimationFrame = 4;
const queues = new WeakMap<Window, FrameQueue>();

function schedule(view: Window, queue: FrameQueue) {
  if (queue.frame !== undefined || queue.pending.size === 0) {
    return;
  }

  queue.frame = view.requestAnimationFrame(() => {
    queue.frame = undefined;
    let remaining = admissionsPerAnimationFrame;
    for (const admit of queue.pending) {
      queue.pending.delete(admit);
      admit();
      remaining -= 1;
      if (remaining === 0) {
        break;
      }
    }
    schedule(view, queue);
  });
}

export function requestFrameAdmission(view: Window, admit: () => void) {
  if (typeof view.requestAnimationFrame !== 'function') {
    let pending = true;
    view.queueMicrotask(() => {
      if (pending) {
        admit();
      }
    });

    return () => {
      pending = false;
    };
  }

  let queue = queues.get(view);
  if (!queue) {
    queue = { pending: new Set() };
    queues.set(view, queue);
  }

  const current = queue;
  current.pending.add(admit);
  schedule(view, current);

  return () => {
    current.pending.delete(admit);
    if (current.pending.size === 0 && current.frame !== undefined) {
      view.cancelAnimationFrame(current.frame);
      current.frame = undefined;
    }
  };
}
