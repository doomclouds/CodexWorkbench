import { useEffect, useState } from 'react';
import type { HtmlPageService, HtmlPageSnapshot } from '../../data/html-pages/index.js';
import { describePageProblem } from './page-problem.js';

export type WatchHtmlPageChanges = (onChange: () => void, signal: AbortSignal) => void;

type ViewerState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly page: HtmlPageSnapshot };

function accessLost(error: unknown) {
  return (
    error instanceof Error && 'status' in error && (error.status === 403 || error.status === 404)
  );
}

export function useHtmlPage(
  pageId: string,
  service: Pick<HtmlPageService, 'get' | 'listRevisions'>,
  watchChanges: WatchHtmlPageChanges | undefined,
) {
  const [state, setState] = useState<ViewerState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let revision: bigint | undefined;
    let queued = false;
    let pending = Promise.resolve();

    async function load() {
      queued = false;
      if (signal.aborted) {
        return;
      }

      try {
        if (revision !== undefined) {
          const { revisions } = await service.listRevisions({ pageId, pageSize: 1 }, signal);
          if (signal.aborted || revisions[0]?.revision === revision) {
            return;
          }
        }

        const page = await service.get({ pageId }, signal);
        if (!signal.aborted) {
          revision = page.revision;
          setState({ kind: 'ready', page });
        }
      } catch (error) {
        if (!signal.aborted && (revision === undefined || accessLost(error))) {
          revision = undefined;
          setState({ kind: 'error', message: describePageProblem(error, 'HTML 页面加载失败。') });
        }
      }
    }

    function refresh() {
      if (!queued && !signal.aborted) {
        queued = true;
        pending = pending.then(load);
      }
    }

    refresh();
    watchChanges?.(refresh, signal);

    return () => controller.abort();
  }, [attempt, pageId, service, watchChanges]);

  function retry() {
    setState({ kind: 'loading' });
    setAttempt((previous) => previous + 1);
  }

  return { state, retry };
}
