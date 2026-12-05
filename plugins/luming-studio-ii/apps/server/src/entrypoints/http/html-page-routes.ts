import {
  HtmlPageLifecycleAction,
  HtmlPageService,
  type ManageHtmlPageRequest,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import {
  HtmlPageError,
  type HtmlPageApplication,
  type HtmlPageChange,
  type HtmlPageEntry,
  type HtmlPageSnapshot,
} from '../../modules/html-pages/application/index.js';
import { HttpRequestError } from './request.js';
import { asyncUnaryRoute, unaryRoute, type RouteEntry } from './unary-route.js';

const errors: Record<HtmlPageError['reason'], readonly [400 | 403 | 404 | 409 | 413, string]> = {
  forbidden: [403, 'Only the local owner can open HTML pages.'],
  invalid: [400, 'Invalid HTML page request.'],
  sourceTooLarge: [413, 'The HTML page source exceeds the size limit.'],
  notFound: [404, 'The HTML page or revision was not found.'],
  folderNotFound: [404, 'The catalog folder was not found.'],
  versionConflict: [409, 'The HTML page version changed.'],
  commandConflict: [409, 'The command identifier is already used for another HTML page operation.'],
  invalidLifecycle: [409, 'The HTML page is not in the required lifecycle state.'],
};

function reply<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof HtmlPageError) {
      const [status, message] = errors[error.reason];
      throw new HttpRequestError(status, message, { cause: error });
    }

    throw error;
  }
}

function lifecycle(action: HtmlPageLifecycleAction): HtmlPageChange {
  switch (action) {
    case HtmlPageLifecycleAction.TRASH:
      return { kind: 'trash' };
    case HtmlPageLifecycleAction.RESTORE:
      return { kind: 'restore' };
    case HtmlPageLifecycleAction.PURGE:
      return { kind: 'purge' };
    case HtmlPageLifecycleAction.UNSPECIFIED:
      break;
  }

  throw new HttpRequestError(400, 'An HTML page lifecycle operation is required.');
}

function readChange(operation: ManageHtmlPageRequest['operation']): HtmlPageChange {
  switch (operation.case) {
    case 'title':
      return { kind: 'title', title: operation.value };
    case 'pinned':
      return { kind: 'pinned', pinned: operation.value };
    case 'move':
      return {
        kind: 'move',
        folderId: operation.value.folderId,
        projectId: operation.value.projectId,
      };
    case 'lifecycle':
      return lifecycle(operation.value);
    case undefined:
      throw new HttpRequestError(400, 'An HTML page management operation is required.');
  }
}

function toEntry(entry: HtmlPageEntry, canManage = true) {
  return { ...entry, purposes: [...(entry.purposes ?? [])], canManage };
}

function toSnapshot({ entry, revision, source, starter }: HtmlPageSnapshot) {
  return { entry: toEntry(entry), revision, source, starter };
}

export function createHtmlPageRoutes(application: HtmlPageApplication): readonly RouteEntry[] {
  const { createHtmlPage, getHtmlPage, saveHtmlPage, manageHtmlPage, listHtmlPageRevisions } =
    HtmlPageService.method;

  const methods = HtmlPageService.method;
  return [
    unaryRoute(methods.createHtmlPageNote, (actor, request) => ({
      note: reply(() => application.createNote(actor, request)),
    })),
    unaryRoute(methods.resolveHtmlPageNote, (actor, { pageId, noteId, commandId }) => ({
      note: reply(() => application.resolveNote(actor, pageId, noteId, commandId)),
    })),
    unaryRoute(methods.deleteHtmlPageNote, (actor, { pageId, noteId, commandId }) =>
      reply(() => application.deleteNote(actor, pageId, noteId, commandId)),
    ),
    unaryRoute(methods.getHtmlPageNote, (actor, { pageId, noteId }) =>
      reply(() => application.getNote(actor, pageId, noteId)),
    ),
    unaryRoute(methods.listHtmlPageNotes, (actor, { pageId, offset, cursor }) =>
      reply(() => application.listNotes(actor, pageId, offset, cursor)),
    ),
    asyncUnaryRoute(methods.getHtmlPageThumbnail, async (actor, { pageId, revision }) => {
      const png = await reply(() => application.thumbnail(actor, pageId, revision));
      reply(() => application.get(actor, pageId, revision));
      return { png };
    }),
    unaryRoute(createHtmlPage, (actor, request) => {
      const snapshot = reply(() => application.create(actor, request));
      return { page: toSnapshot(snapshot) };
    }),
    unaryRoute(getHtmlPage, (actor, { pageId, revision }) => {
      const snapshot = reply(() => application.get(actor, pageId, revision));
      return { page: toSnapshot(snapshot) };
    }),
    unaryRoute(saveHtmlPage, (actor, request) => {
      const snapshot = reply(() => application.save(actor, request));
      return { page: toSnapshot(snapshot) };
    }),
    unaryRoute(manageHtmlPage, (actor, { pageId, commandId, expectedEntryVersion, operation }) => {
      const change = readChange(operation);
      const entry = reply(() =>
        application.manage(actor, { pageId, commandId, expectedEntryVersion, change }),
      );

      return { entry: toEntry(entry, change.kind !== 'purge') };
    }),
    unaryRoute(listHtmlPageRevisions, (actor, { pageId, beforeRevision, pageSize }) => {
      const result = reply(() =>
        application.listRevisions(actor, pageId, beforeRevision, pageSize),
      );

      return { revisions: [...result.revisions], nextBeforeRevision: result.nextBeforeRevision };
    }),
  ];
}
