import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  HtmlPageEntry,
  HtmlPageService,
  HtmlPageSnapshot,
} from '../../data/html-pages/index.js';
import { describePageProblem } from './page-problem.js';

export type WatchHtmlPageChanges = (onChange: () => void, signal: AbortSignal) => void;

type ViewerState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | {
      readonly kind: 'ready';
      readonly page: HtmlPageSnapshot;
      readonly latest: bigint;
      readonly historical: boolean;
      readonly warning?: string;
    };

export function useHtmlPage(
  pageId: string,
  service: HtmlPageService,
  watchChanges?: WatchHtmlPageChanges,
) {
  const [state, setState] = useState<ViewerState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const checkForUpdates = useRef<() => void>(() => {});
  const selection = useRef<AbortController | null>(null);
  const loaded = useRef(false);

  const observeLatest = useCallback((latest: bigint) => {
    setState((prev) => {
      if (prev.kind !== 'ready' || latest < prev.latest) {
        return prev;
      }
      if (latest === prev.latest && prev.warning === undefined) {
        return prev;
      }

      return { ...prev, latest, warning: undefined };
    });
  }, []);

  function failed(error: unknown) {
    const message = describePageProblem(error, 'HTML 页面加载失败。');
    const lost =
      error instanceof Error && 'status' in error && (error.status === 403 || error.status === 404);

    if (lost) {
      loaded.current = false;
      selection.current?.abort();
    }
    setState((prev) =>
      prev.kind === 'ready' && !lost ? { ...prev, warning: message } : { kind: 'error', message },
    );
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loaded.current = false;
    let queued = false;
    let pending = Promise.resolve();

    async function load() {
      queued = false;
      if (signal.aborted) {
        return;
      }

      try {
        if (!loaded.current) {
          const page = await service.get({ pageId }, signal);
          if (!signal.aborted) {
            loaded.current = true;
            setState({ kind: 'ready', page, latest: page.revision, historical: false });
          }
          return;
        }
        const result = await service.listRevisions({ pageId, pageSize: 1 }, signal);
        if (signal.aborted) {
          return;
        }

        const latest = result.revisions[0]?.revision;
        if (latest === undefined) {
          selection.current?.abort();
          setState({ kind: 'error', message: '找不到这个 HTML 页面。' });
          loaded.current = false;
        } else {
          observeLatest(latest);
        }
      } catch (error) {
        if (!signal.aborted) {
          failed(error);
        }
      }
    }

    function refresh() {
      if (!queued && !signal.aborted) {
        queued = true;
        pending = pending.then(load);
      }
    }
    checkForUpdates.current = refresh;
    refresh();
    watchChanges?.(refresh, signal);
    return () => {
      controller.abort();
      selection.current?.abort();
    };
  }, [attempt, pageId, service, watchChanges, observeLatest]);

  async function select(revision: bigint, historical: boolean): Promise<boolean> {
    selection.current?.abort();
    const controller = new AbortController();
    selection.current = controller;
    try {
      const page = await service.get({ pageId, revision }, controller.signal);
      if (!controller.signal.aborted) {
        setState((prev) => {
          if (prev.kind !== 'ready' || controller.signal.aborted) {
            return prev;
          }

          const latest = page.entry.headRevision ?? page.revision;
          const entry =
            prev.page.entry.entryVersion > page.entry.entryVersion ? prev.page.entry : page.entry;

          return {
            kind: 'ready',
            page: { ...page, entry },
            latest: latest > prev.latest ? latest : prev.latest,
            historical,
          };
        });

        return true;
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        failed(error);
      }
    }

    return false;
  }

  function updateEntry(entry: HtmlPageEntry) {
    setState((prev) =>
      prev.kind === 'ready' && entry.entryVersion >= prev.page.entry.entryVersion
        ? { ...prev, page: { ...prev.page, entry } }
        : prev,
    );
  }
  function retry() {
    setState({ kind: 'loading' });
    setAttempt((previous) => previous + 1);
  }
  return {
    state,
    retry,
    refresh: () => checkForUpdates.current(),
    select,
    updateEntry,
    failed,
    observeLatest,
  };
}
