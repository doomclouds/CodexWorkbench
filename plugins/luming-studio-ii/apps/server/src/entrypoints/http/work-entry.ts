import type { ManageDocumentRequest } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import type { ManageHtmlPageRequest } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import type { ManageWorkbookRequest } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { HttpRequestError } from './request.js';
import { unaryRoute } from './unary-route.js';

const status = {
  forbidden: 403,
  invalid: 400,
  notFound: 404,
  folderNotFound: 404,
  versionConflict: 409,
  commandConflict: 409,
  invalidLifecycle: 409,
  tooLarge: 413,
  sourceTooLarge: 413,
} as const;

type WorkFailure = readonly [reason: keyof typeof status, message: string];

export function workRoutes(describe: (error: unknown) => WorkFailure | undefined) {
  function fail(error: unknown): never {
    const failure = describe(error);
    if (!failure) {
      throw error;
    }

    const [reason, message] = failure;
    throw new HttpRequestError(status[reason], message, { cause: error });
  }

  function run<T>(operation: () => T): T {
    try {
      return operation();
    } catch (error) {
      return fail(error);
    }
  }

  const route: typeof unaryRoute = (method, handle) =>
    unaryRoute(method, (actor, input) => run(() => handle(actor, input)));

  return { route, run, fail };
}

type Operation = (
  | ManageDocumentRequest
  | ManageHtmlPageRequest
  | ManageWorkbookRequest
)['operation'];
type Lifecycle = Readonly<Record<'TRASH' | 'RESTORE' | 'PURGE', number>>;

export function readEntryChange(
  operation: Operation,
  actions: Lifecycle,
  invalidOperation: string,
  invalidLifecycle = invalidOperation,
) {
  switch (operation.case) {
    case 'title':
      return { kind: 'title', title: operation.value } as const;
    case 'pinned':
      return { kind: 'pinned', pinned: operation.value } as const;
    case 'move': {
      const { folderId, projectId } = operation.value;
      return { kind: 'move', folderId, projectId } as const;
    }
    case 'lifecycle':
      if (operation.value === actions.TRASH) {
        return { kind: 'trash' } as const;
      }
      if (operation.value === actions.RESTORE) {
        return { kind: 'restore' } as const;
      }
      if (operation.value === actions.PURGE) {
        return { kind: 'purge' } as const;
      }

      throw new HttpRequestError(400, invalidLifecycle);
    case undefined:
      throw new HttpRequestError(400, invalidOperation);
  }
}
