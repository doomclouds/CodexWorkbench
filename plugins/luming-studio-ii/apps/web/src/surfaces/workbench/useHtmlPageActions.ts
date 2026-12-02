import { useEffect, useRef, useState } from 'react';
import type {
  CatalogHtmlPageActions,
  CatalogHtmlPageOperation,
  CatalogHtmlPageSummary,
} from '../../data/catalog/index.js';

interface HtmlPageActionsOptions {
  readonly service?: CatalogHtmlPageActions;
  readonly createCommandId: () => string;
  readonly onChanged: () => void;
}

export function useHtmlPageActions({
  service,
  createCommandId,
  onChanged,
}: HtmlPageActionsOptions) {
  const pending = useRef<AbortController>(undefined);
  const attempted = useRef<{ key: string; commandId: string }>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = undefined;
      attempted.current = undefined;
    },
    [service],
  );

  function commandFor(key: string) {
    if (attempted.current?.key !== key) {
      attempted.current = { key, commandId: createCommandId() };
    }

    return attempted.current.commandId;
  }

  function manage(
    page: CatalogHtmlPageSummary,
    operation: CatalogHtmlPageOperation,
    onSaved?: () => void,
  ) {
    if (!service || !page.canManage || pending.current) {
      return;
    }

    const { pageId, entryVersion } = page;
    const commandId = commandFor(JSON.stringify([pageId, entryVersion.toString(), operation]));
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return service.manage(
          { pageId, commandId, expectedEntryVersion: entryVersion, operation },
          signal,
        );
      })
      .then(() => {
        if (!signal.aborted) {
          attempted.current = undefined;
          onChanged();
          onSaved?.();
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          const detail = cause instanceof Error ? cause.message : '';
          setError('HTML 页面操作失败。' + detail);
        }
      })
      .finally(() => {
        if (pending.current === controller) {
          pending.current = undefined;
          setBusy(false);
        }
      });
  }

  return { busy, error, manage, dismiss: () => setError(undefined) };
}
