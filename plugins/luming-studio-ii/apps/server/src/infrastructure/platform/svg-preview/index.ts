import { platform, release } from 'node:os';
import { createSvgPreviewFiles, svgPreviewFileName } from './files.js';
import { createSvgPreviewRenderer } from './renderer.js';

interface SvgObjectVersion {
  readonly objectId: string;
  readonly payloadVersion: bigint;
}

interface SvgPreviewJob extends SvgObjectVersion {
  readonly boardId: string;
}

interface SvgPreviewCacheOptions {
  readonly directory: string;
  readonly worker: URL;
  readonly edges: readonly number[];
  readonly source: (job: SvgPreviewJob) => string | undefined;
  readonly current: (job: SvgPreviewJob) => boolean;
  readonly list: (boardId: string) => readonly SvgObjectVersion[];
  readonly onError: (error: unknown) => void;
}

const maximumPending = 512;
const maximumCompleted = 1024;
const namespace = JSON.stringify(['svg-preview-1', platform(), release()]);

function fileName(job: SvgPreviewJob, edge: number) {
  return svgPreviewFileName(namespace, job.boardId, job.objectId, job.payloadVersion, edge);
}

export function createSvgPreviewCache(options: SvgPreviewCacheOptions) {
  const files = createSvgPreviewFiles(options.directory);
  const renderer = createSvgPreviewRenderer(options.worker, options.onError);
  type RenderedImages = Awaited<ReturnType<typeof renderer.render>>;
  const pending = new Map<string, SvgPreviewJob>();
  const boards = new Set<string>();
  const completed = new Set<string>();
  let active: string | undefined;
  let draining: Promise<void> | undefined;
  let closed = false;
  let previous: { source: string; images: RenderedImages } | undefined;

  function forgetOldest(set: Set<string>, limit: number) {
    if (set.size > limit) {
      const first = set.values().next().value;
      if (first !== undefined) {
        set.delete(first);
      }
    }
  }

  function remember(job: SvgPreviewJob) {
    const key = fileName(job, 0);
    if (key === active || completed.has(key)) {
      return;
    }

    if (pending.size < maximumPending) {
      pending.set(key, job);
    }
  }

  function addBoardEntries(boardId: string) {
    try {
      for (const target of options.list(boardId)) {
        remember({ boardId, ...target });
      }
    } catch (error) {
      options.onError(error);
    }
  }

  function next() {
    if (pending.size === 0) {
      const boardId = boards.values().next().value;
      if (boardId !== undefined) {
        boards.delete(boardId);
        addBoardEntries(boardId);
      }
    }
    const entry = pending.entries().next().value;
    if (entry) {
      pending.delete(entry[0]);
    }

    return entry;
  }

  async function generate(job: SvgPreviewJob) {
    const existing = await Promise.all(
      options.edges.map((edge) => files.read(fileName(job, edge), edge)),
    );

    if (closed || existing.every(Boolean)) {
      return true;
    }

    const source = options.source(job);
    if (!source) {
      return false;
    }

    const images = previous?.source === source ? previous.images : await renderer.render(source);
    const current = () => !closed && options.current(job);
    let count = 0;
    for (const { edge, png } of images) {
      if (options.edges.includes(edge)) {
        const stored = await files.write(fileName(job, edge), edge, png, current);
        count += Number(stored);
      }
    }

    const complete = count === options.edges.length;
    previous = complete ? { source, images } : undefined;

    return complete;
  }

  async function drain() {
    while (!closed && (pending.size > 0 || boards.size > 0)) {
      const entry = next();
      if (!entry) {
        continue;
      }

      const [key, job] = entry;
      active = key;
      try {
        if (!(await generate(job))) {
          completed.add(key);
          forgetOldest(completed, maximumCompleted);
        }
      } catch (error) {
        options.onError(error);
      } finally {
        active = undefined;
      }
    }
  }

  function schedule() {
    if (draining || closed) {
      return;
    }

    draining = new Promise<void>((resolve) => {
      setImmediate(resolve);
    })
      .then(drain)
      .catch(options.onError)
      .finally(() => {
        previous = undefined;
        draining = undefined;
        if (pending.size || boards.size) {
          schedule();
        }
      });
  }

  return {
    async read(boardId: string, target: SvgObjectVersion & { readonly edge: number }) {
      try {
        return await files.read(fileName({ ...target, boardId }, target.edge), target.edge);
      } catch (error) {
        options.onError(error);

        return undefined;
      }
    },
    enqueue(boardId: string, objectId: string, payloadVersion: bigint) {
      remember({ boardId, objectId, payloadVersion });
      schedule();
    },
    enqueueBoard(boardId: string) {
      boards.add(boardId);
      forgetOldest(boards, maximumPending);
      schedule();
    },
    async close() {
      closed = true;
      pending.clear();
      boards.clear();
      await renderer.close();
      await draining;
    },
  };
}
