import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogFolderPage, CatalogFolderService } from '../../data/catalog/index.js';

const pageSize = 50;

interface FolderRequest {
  readonly service: CatalogFolderService;
  readonly folderId?: string;
}

interface FolderResult {
  readonly request: FolderRequest;
  readonly page?: CatalogFolderPage;
  readonly error?: string;
  readonly loadingMore?: boolean;
}

function readFolder(
  request: FolderRequest,
  signal: AbortSignal,
  previous: CatalogFolderPage | undefined,
  deliver: (result: FolderResult) => void,
  finish?: () => void,
) {
  request.service
    .listFolder({ folderId: request.folderId, pageSize, offset: previous?.nextOffset }, signal)
    .then((page) => {
      finish?.();
      if (!signal.aborted) {
        deliver({
          request,
          page: previous ? { ...page, items: [...previous.items, ...page.items] } : page,
        });
      }
    })
    .catch((error: unknown) => {
      finish?.();
      if (!signal.aborted) {
        const detail = error instanceof Error ? error.message : '';
        deliver({ request, page: previous, error: '读取文件夹失败。' + detail });
      }
    });
}

export function useFolderContents(service: CatalogFolderService | undefined, folderId?: string) {
  const [refresh, setRefresh] = useState(0);
  const request = useMemo(
    () => (service ? { service, folderId, refresh } : undefined),
    [service, folderId, refresh],
  );
  const pending = useRef<AbortController>(undefined);
  const [loaded, setLoaded] = useState<FolderResult>();
  const current = loaded?.request === request ? loaded : undefined;
  const sameFolder = loaded?.request.service === service && loaded?.request.folderId === folderId;
  const visible = current ?? (sameFolder ? loaded : undefined);
  const reload = useCallback(() => setRefresh((value) => value + 1), []);

  useEffect(() => {
    if (!request) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    readFolder(request, signal, undefined, setLoaded);

    return () => {
      controller.abort();
      pending.current?.abort();
      pending.current = undefined;
    };
  }, [request]);

  function loadMore() {
    if (!current || current.page?.nextOffset === undefined || pending.current) {
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setLoaded({ ...current, loadingMore: true, error: undefined });
    readFolder(current.request, controller.signal, current.page, setLoaded, () => {
      if (pending.current === controller) {
        pending.current = undefined;
      }
    });
  }

  return {
    page: visible?.page,
    error: current?.error,
    loading: request !== undefined && current === undefined,
    loadingMore: current?.loadingMore === true,
    loadMore,
    reload,
  };
}

export type FolderContents = ReturnType<typeof useFolderContents>;
