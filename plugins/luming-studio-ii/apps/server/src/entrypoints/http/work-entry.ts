import type { ManageDocumentRequest } from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import type { ManageHtmlPageRequest } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import type { ManageWorkbookRequest } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { HttpRequestError } from './request.js';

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
