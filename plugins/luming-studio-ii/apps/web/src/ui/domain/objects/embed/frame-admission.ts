interface FrameQueue {
  readonly pending: Set<() => void>;
  readonly requests: Map<Element, () => void>;
  observer?: IntersectionObserver;
  frame?: number;
}

const admissionsPerAnimationFrame = 4;
const queues = new WeakMap<Window, FrameQueue>();

function createFrameQueue(view: NonNullable<Document['defaultView']>): FrameQueue {
  const queue: FrameQueue = { pending: new Set(), requests: new Map() };
  if (typeof view.IntersectionObserver === 'function') {
    queue.observer = new view.IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const admit = queue.requests.get(target);
        if (!admit) {
          continue;
        }

        if (isIntersecting) {
          queue.pending.add(admit);
        } else {
          queue.pending.delete(admit);
        }
      }
      schedule(view, queue);
    });
  }

  return queue;
}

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

export function requestFrameAdmission(host: HTMLElement, admit: () => void) {
  const view = host.ownerDocument.defaultView;
  if (!view) {
    return;
  }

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
    queue = createFrameQueue(view);
    queues.set(view, queue);
  }

  const current = queue;
  function cancel() {
    if (current.requests.get(host) === activate) {
      current.requests.delete(host);
      current.observer?.unobserve(host);
    }

    current.pending.delete(activate);
    if (current.pending.size === 0 && current.frame !== undefined) {
      view?.cancelAnimationFrame(current.frame);
      current.frame = undefined;
    }
  }

  function activate() {
    cancel();
    admit();
  }

  if (current.observer) {
    current.requests.set(host, activate);
    current.observer.observe(host);
  } else {
    current.pending.add(activate);
    schedule(view, current);
  }

  return cancel;
}
