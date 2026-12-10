import { useEffect, useRef, useState } from 'react';
import type {
  CatalogHtmlPageActions,
  CatalogHtmlPageOperation,
  CatalogWork,
  CatalogWorkbookActions,
} from '../../data/catalog/index.js';

export type CreateWorkbenchHtmlPage = (
  commandId: string,
  folderId: string | undefined,
  signal: AbortSignal,
) => Promise<string>;

export type CreateWorkbenchWorkbook = (
  commandId: string,
  folderId: string | undefined,
  title: string,
  signal: AbortSignal,
) => Promise<string>;

interface WorkActionsOptions {
  readonly service?: CatalogHtmlPageActions;
  readonly createPage?: CreateWorkbenchHtmlPage;
  readonly createWorkbook?: CreateWorkbenchWorkbook;
  readonly workbooks?: CatalogWorkbookActions;
  readonly createCommandId: () => string;
  readonly onChanged: () => void;
}

export function useWorkbenchWorkActions({
  service,
  createPage,
  createWorkbook,
  workbooks,
  createCommandId,
  onChanged,
}: WorkActionsOptions) {
  const pending = useRef<AbortController>(undefined);
  const attempted = useRef(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const commands = attempted.current;
    return () => {
      pending.current?.abort();
      pending.current = undefined;
      commands.clear();
    };
  }, [service, workbooks]);

  function commandFor(key: string) {
    const existing = attempted.current.get(key);
    if (existing) {
      return existing;
    }

    const commandId = createCommandId();
    attempted.current.set(key, commandId);
    return commandId;
  }

  function run<Result>(
    key: string,
    request: (commandId: string, signal: AbortSignal) => Promise<Result>,
    onSaved: (result: Result) => void,
    failure: string,
  ) {
    if (pending.current) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setError(undefined);
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return request(commandFor(key), signal);
      })
      .then((result) => {
        if (!signal.aborted) {
          attempted.current.delete(key);
          onChanged();
          onSaved(result);
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted) {
          const detail = cause instanceof Error ? cause.message : '';
          setError(failure + detail);
        }
      })
      .finally(() => {
        if (pending.current === controller) {
          pending.current = undefined;
          setBusy(false);
        }
      });
  }

  function createHtml(folderId: string | undefined, onSaved: (pageId: string) => void) {
    if (createPage) {
      run(
        JSON.stringify(['create', folderId]),
        (commandId, signal) => createPage(commandId, folderId, signal),
        onSaved,
        '新建 HTML 页面失败。',
      );
    }
  }

  function createBook(folderId: string | undefined, title: string, onSaved: (id: string) => void) {
    if (createWorkbook) {
      run(
        JSON.stringify(['createWorkbook', folderId, title]),
        (commandId, signal) => createWorkbook(commandId, folderId, title, signal),
        onSaved,
        '新建表格工作簿失败。',
      );
    }
  }

  function manage(
    work: Exclude<CatalogWork, { kind: 'board' }>,
    operation: CatalogHtmlPageOperation,
    onSaved?: () => void,
  ) {
    if (work.kind === 'workbook') {
      const { workbookId, entryVersion, canManage } = work.workbook;
      if (workbooks && canManage) {
        run(
          JSON.stringify(['manageWorkbook', workbookId, entryVersion.toString(), operation]),
          (commandId, signal) =>
            workbooks.manage(
              { workbookId, commandId, expectedEntryVersion: entryVersion, operation },
              signal,
            ),
          () => onSaved?.(),
          '表格工作簿操作失败。',
        );
      }

      return;
    }

    if (service && work.page.canManage) {
      const { pageId, entryVersion } = work.page;
      run(
        JSON.stringify(['manage', pageId, entryVersion.toString(), operation]),
        (commandId, signal) =>
          service.manage(
            { pageId, commandId, expectedEntryVersion: entryVersion, operation },
            signal,
          ),
        () => onSaved?.(),
        'HTML 页面操作失败。',
      );
    }
  }

  return { busy, error, createHtml, createBook, manage, dismiss: () => setError(undefined) };
}
