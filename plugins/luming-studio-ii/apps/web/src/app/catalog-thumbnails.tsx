import { useCallback, useEffect, useRef, useState } from 'react';

import type { CatalogThumbnailRequest, ReadCatalogThumbnail } from '../data/catalog/index.js';
import type { HtmlPageService } from '../data/html-pages/index.js';
import './catalog-thumbnails.css';

const cacheSize = 32;

interface CatalogThumbnailProps {
  readonly request: CatalogThumbnailRequest;
  readonly read: ReadCatalogThumbnail;
}

function BoardThumbnail({ request: { boardId, revision, trashed }, read }: CatalogThumbnailProps) {
  const load = useCallback(
    (signal: AbortSignal) => read({ boardId, revision, trashed }, signal),
    [boardId, revision, trashed, read],
  );

  return <VisibleThumbnail read={load} />;
}

type ReadHtmlThumbnail = NonNullable<HtmlPageService['getThumbnail']>;
type HtmlThumbnailInput = { pageId: string; revision: bigint };

function HtmlThumbnail({
  pageId,
  revision,
  read,
}: HtmlThumbnailInput & { read: ReadHtmlThumbnail }) {
  const load = useCallback(
    (signal: AbortSignal) => read({ pageId, revision }, signal),
    [pageId, revision, read],
  );

  return <VisibleThumbnail read={load} html />;
}

export function createHtmlThumbnailRenderer(read: ReadHtmlThumbnail) {
  return (request: HtmlThumbnailInput) => (
    <HtmlThumbnail key={request.pageId} {...request} read={read} />
  );
}

type ReadVisibleThumbnail = (signal: AbortSignal) => Promise<string | undefined>;

function VisibleThumbnail({ read, html }: { read: ReadVisibleThumbnail; html?: boolean }) {
  const mount = useRef<HTMLSpanElement>(null);
  const [source, setSource] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [pending, setPending] = useState(true);

  useEffect(() => {
    const element = mount.current;
    if (!element) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    const Observer = element.ownerDocument.defaultView?.IntersectionObserver;
    const observer = Observer ? new Observer(onIntersection) : undefined;
    let started = false;

    function load() {
      if (started || signal.aborted) {
        return;
      }

      started = true;
      read(signal)
        .then((next) => {
          if (!signal.aborted) {
            setSource(next);
            setFailure(undefined);
            setPending(false);
          }
        })
        .catch((error: unknown) => {
          if (!signal.aborted) {
            setFailure(error instanceof Error ? error.message : '读取缩略图失败。');
            setPending(false);
          }
        });
    }

    function onIntersection(entries: IntersectionObserverEntry[]) {
      if (entries.some(({ isIntersecting }) => isIntersecting)) {
        observer?.disconnect();
        load();
      }
    }

    if (observer) {
      observer.observe(element);
    } else {
      load();
    }

    return () => {
      observer?.disconnect();
      controller.abort();
    };
  }, [read]);

  return (
    <span
      ref={mount}
      className="studio-catalog-thumbnail"
      aria-hidden="true"
      title={failure}
      data-preview-pending={pending || undefined}
      data-preview-failed={Boolean(failure) || undefined}
    >
      {source && !failure && (
        <img src={source} alt="" draggable={false} onError={() => setFailure('缩略图无法显示。')} />
      )}
      {html && !pending && !source && !failure && <small>待生成</small>}
      {failure && <small>预览暂不可用</small>}
    </span>
  );
}

function thumbnailKey({ boardId, revision, trashed }: CatalogThumbnailRequest) {
  return JSON.stringify([boardId, revision.toString(), trashed]);
}

export function createCatalogThumbnailRenderer(read: ReadCatalogThumbnail) {
  const cache = new Map<string, string>();

  const readCached: ReadCatalogThumbnail = async (request, signal) => {
    signal?.throwIfAborted();
    const key = thumbnailKey(request);
    const cached = cache.get(key);
    if (cached !== undefined) {
      cache.delete(key);
      cache.set(key, cached);
      return cached;
    }

    const source = await read(request, signal);
    signal?.throwIfAborted();
    if (source) {
      cache.set(key, source);
      if (cache.size > cacheSize) {
        const first = cache.keys().next().value;
        if (first !== undefined) {
          cache.delete(first);
        }
      }
    }

    return source;
  };

  return (request: CatalogThumbnailRequest) => (
    <BoardThumbnail
      key={JSON.stringify([request.boardId, request.trashed])}
      request={request}
      read={readCached}
    />
  );
}
