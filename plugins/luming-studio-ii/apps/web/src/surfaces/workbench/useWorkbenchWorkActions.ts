import { useEffect, useRef, useState } from 'react';
import { catalogWorkId, catalogWorkLabels, catalogWorkSummary } from '../../data/catalog/index.js';
import type {
  CatalogDocumentActions,
  CatalogHtmlPageActions,
  CatalogHtmlPageOperation,
  CatalogWork,
  CatalogWorkbookActions,
} from '../../data/catalog/index.js';

type CreateWorkbenchHtmlPage = (
  commandId: string,
  folderId: string | undefined,
  signal: AbortSignal,
) => Promise<string>;

type CreateWorkbenchWorkbook = (
  commandId: string,
  folderId: string | undefined,
  title: string,
  signal: AbortSignal,
) => Promise<string>;

type CreateWorkbenchDocument = (
  commandId: string,
  folderId: string | undefined,
  title: string,
  template: 'blank' | 'plan',
  signal: AbortSignal,
) => Promise<string>;

export type NamedCreation =
  | { readonly kind: 'workbook'; readonly folderId?: string }
  | { readonly kind: 'document'; readonly folderId?: string; readonly template: 'blank' | 'plan' };

export interface WorkActionsOptions {
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly createHtmlPage?: CreateWorkbenchHtmlPage;
  readonly createWorkbook?: CreateWorkbenchWorkbook;
  readonly workbooks?: CatalogWorkbookActions;
  readonly documents?: CatalogDocumentActions;
  readonly createDocument?: CreateWorkbenchDocument;
  readonly createCommandId: () => string;
}

export function useWorkbenchWorkActions(
  {
    htmlPages,
    createHtmlPage,
    createWorkbook,
    workbooks,
    documents,
    createDocument,
    createCommandId,
  }: WorkActionsOptions,
  onChanged: () => void,
) {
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
  }, [htmlPages, workbooks, documents]);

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
    if (createHtmlPage) {
      run(
        JSON.stringify(['create', folderId]),
        (commandId, signal) => createHtmlPage(commandId, folderId, signal),
        onSaved,
        '新建 HTML 页面失败。',
      );
    }
  }

  function createNamed(target: NamedCreation, title: string, onSaved: (id: string) => void) {
    const { folderId } = target;
    if (target.kind === 'workbook' && createWorkbook) {
      run(
        JSON.stringify(['createWorkbook', folderId, title]),
        (commandId, signal) => createWorkbook(commandId, folderId, title, signal),
        onSaved,
        '新建表格工作簿失败。',
      );
    } else if (target.kind === 'document' && createDocument) {
      const { template } = target;
      run(
        JSON.stringify(['createDocument', folderId, title, template]),
        (commandId, signal) => createDocument(commandId, folderId, title, template, signal),
        onSaved,
        '新建文档失败。',
      );
    }
  }

  function manage(
    work: Exclude<CatalogWork, { kind: 'board' }>,
    operation: CatalogHtmlPageOperation,
    onSaved?: () => void,
  ) {
    const { canManage, entryVersion: expectedEntryVersion } = catalogWorkSummary(work);
    if (!canManage) {
      return;
    }

    const id = catalogWorkId(work);
    const failure = catalogWorkLabels[work.kind] + '操作失败。';
    const saved = () => onSaved?.();
    const request = (commandId: string) => ({ commandId, expectedEntryVersion, operation });
    const key = (name: string) =>
      JSON.stringify([name, id, expectedEntryVersion.toString(), operation]);

    if (work.kind === 'workbook' && workbooks) {
      run(
        key('manageWorkbook'),
        (commandId, signal) => workbooks.manage({ workbookId: id, ...request(commandId) }, signal),
        saved,
        failure,
      );
    } else if (work.kind === 'document' && documents) {
      run(
        key('manageDocument'),
        (commandId, signal) => documents.manage({ documentId: id, ...request(commandId) }, signal),
        saved,
        failure,
      );
    } else if (work.kind === 'htmlPage' && htmlPages) {
      run(
        key('manage'),
        (commandId, signal) => htmlPages.manage({ pageId: id, ...request(commandId) }, signal),
        saved,
        failure,
      );
    }
  }

  return {
    busy,
    error,
    createHtml,
    createNamed,
    manage,
    dismiss: () => setError(undefined),
  };
}
