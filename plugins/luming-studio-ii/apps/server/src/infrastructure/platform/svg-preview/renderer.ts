import { Worker } from 'node:worker_threads';

interface PreviewImage {
  readonly edge: number;
  readonly png: Uint8Array;
}

type PreviewReply = { readonly images: readonly PreviewImage[] } | { readonly error: string };

export function createSvgPreviewRenderer(url: URL, onError: (error: unknown) => void) {
  let worker: Worker | undefined;
  let finish: ((images: readonly PreviewImage[]) => void) | undefined;
  let disabled = false;

  function settle(images: readonly PreviewImage[]) {
    const complete = finish;
    finish = undefined;
    complete?.(images);
  }

  function launch() {
    const instance = new Worker(url);
    worker = instance;
    instance.on('message', (reply: PreviewReply) => {
      if ('error' in reply) {
        settle([]);
        onError(new Error('SVG preview rendering failed (' + reply.error + ').'));
      } else {
        settle(reply.images);
      }
    });
    instance.once('error', (error) => {
      disabled = true;
      settle([]);
      onError(error);
    });
    instance.once('exit', (code) => {
      worker = undefined;
      settle([]);
      if (code !== 0 && !disabled) {
        disabled = true;
        onError(new Error('The SVG preview renderer exited.'));
      }
    });

    return instance;
  }

  function render(source: string): Promise<readonly PreviewImage[]> {
    if (disabled || finish) {
      return Promise.resolve([]);
    }

    return new Promise((resolve) => {
      try {
        const active = worker ?? launch();
        finish = resolve;
        active.postMessage(source);
      } catch (error) {
        disabled = true;
        finish = undefined;
        resolve([]);
        onError(error);
      }
    });
  }

  async function close() {
    disabled = true;
    settle([]);
    await worker?.terminate();
  }

  return { render, close };
}
