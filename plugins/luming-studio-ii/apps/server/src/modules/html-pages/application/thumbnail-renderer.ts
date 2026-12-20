export type CancelIfUnused = (allowReturn?: boolean) => boolean;

interface PendingThumbnail {
  readonly task: Promise<Uint8Array | undefined>;
  readonly viewers: Set<() => boolean>;
}

export function createHtmlThumbnailRenderer(
  renderSource: (source: string, cancelIfUnused: CancelIfUnused) => Promise<Uint8Array | undefined>,
) {
  const cache = new Map<string, Uint8Array>();
  const pending = new Map<string, PendingThumbnail>();
  const slots: Promise<void>[] = [Promise.resolve(), Promise.resolve()];
  let nextSlot = 0;

  return function renderHtmlThumbnail(
    pageId: string,
    revision: bigint,
    source: string,
    disconnected: () => boolean,
  ): Promise<Uint8Array | undefined> {
    const key = pageId + ':' + revision;
    const cached = cache.get(key);
    if (cached) {
      cache.delete(key);
      cache.set(key, cached);
      return Promise.resolve(cached);
    }
    const running = pending.get(key);
    if (running) {
      running.viewers.add(disconnected);
      return running.task;
    }
    if (pending.size >= 24) {
      return Promise.reject(new Error('HTML 缩略图任务繁忙，请稍后重试。'));
    }

    const viewers = new Set([disconnected]);
    let emptyCheck = false;
    const slot = nextSlot;
    nextSlot = (nextSlot + 1) % slots.length;

    function forget() {
      if (pending.get(key)?.task === task) {
        pending.delete(key);
      }
    }

    function cancelIfUnused(allowReturn = false) {
      if ([...viewers].some((gone) => !gone())) {
        emptyCheck = false;
        return false;
      }
      if (allowReturn && !emptyCheck) {
        emptyCheck = true;
        return false;
      }

      forget();
      return true;
    }

    const task = slots[slot]!.then(async () => {
      if (cancelIfUnused()) {
        return;
      }

      const bytes = await renderSource(source, cancelIfUnused);
      if (bytes) {
        cache.set(key, bytes);
        if (cache.size > 32) {
          cache.delete(cache.keys().next().value!);
        }
      }
      return bytes;
    }).finally(forget);
    pending.set(key, { task, viewers });
    slots[slot] = Promise.allSettled([task]).then(() => undefined);
    return task;
  };
}
