import {
  HtmlPageLifecycleAction,
  HtmlPageService,
} from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import {
  HtmlPageError,
  type HtmlPageApplication,
  type HtmlPageEntry,
  type HtmlPageSnapshot,
} from '../../modules/html-pages/application/index.js';
import { readEntryChange, workRoutes } from './work-entry.js';
import { asyncUnaryRoute, type RouteEntry } from './unary-route.js';

const errors: Record<HtmlPageError['reason'], string> = {
  forbidden: 'Only the local owner can open HTML pages.',
  invalid: 'Invalid HTML page request.',
  sourceTooLarge: 'The HTML page source exceeds the size limit.',
  notFound: 'The HTML page or revision was not found.',
  folderNotFound: 'The catalog folder was not found.',
  versionConflict: 'The HTML page version changed.',
  commandConflict: 'The command identifier is already used for another HTML page operation.',
  invalidLifecycle: 'The HTML page is not in the required lifecycle state.',
};

const { route, run } = workRoutes((error) =>
  error instanceof HtmlPageError ? [error.reason, errors[error.reason]] : undefined,
);

function toEntry(entry: HtmlPageEntry, canManage = true) {
  return { ...entry, purposes: [...(entry.purposes ?? [])], canManage };
}

function toSnapshot({ entry, revision, source, starter }: HtmlPageSnapshot) {
  return { entry: toEntry(entry), revision, source, starter };
}

export function createHtmlPageRoutes(application: HtmlPageApplication): readonly RouteEntry[] {
  const methods = HtmlPageService.method;
  return [
    route(methods.createHtmlPageNote, (actor, request) => ({
      note: application.createNote(actor, request),
    })),
    route(methods.resolveHtmlPageNote, (actor, { pageId, noteId, commandId }) => ({
      note: application.resolveNote(actor, pageId, noteId, commandId),
    })),
    route(methods.deleteHtmlPageNote, (actor, { pageId, noteId, commandId }) =>
      application.deleteNote(actor, pageId, noteId, commandId),
    ),
    route(methods.getHtmlPageNote, (actor, { pageId, noteId }) =>
      application.getNote(actor, pageId, noteId),
    ),
    route(methods.listHtmlPageNotes, (actor, { pageId, offset, cursor }) =>
      application.listNotes(actor, pageId, offset, cursor),
    ),
    asyncUnaryRoute(
      methods.getHtmlPageThumbnail,
      async (actor, { pageId, revision }, disconnected) => {
        const png = await run(() => application.thumbnail(actor, pageId, revision, disconnected));
        if (png === undefined || disconnected()) {
          return;
        }

        run(() => application.get(actor, pageId, revision));
        return { png };
      },
    ),
    route(methods.createHtmlPage, (actor, request) => {
      const snapshot = application.create(actor, request);
      return { page: toSnapshot(snapshot) };
    }),
    route(methods.getHtmlPage, (actor, { pageId, revision }) => {
      const snapshot = application.get(actor, pageId, revision);
      return { page: toSnapshot(snapshot) };
    }),
    route(methods.saveHtmlPage, (actor, request) => {
      const snapshot = application.save(actor, request);
      return { page: toSnapshot(snapshot) };
    }),
    route(
      methods.manageHtmlPage,
      (actor, { pageId, commandId, expectedEntryVersion, operation }) => {
        const change = readEntryChange(
          operation,
          HtmlPageLifecycleAction,
          'An HTML page management operation is required.',
          'An HTML page lifecycle operation is required.',
        );
        const entry = application.manage(actor, {
          pageId,
          commandId,
          expectedEntryVersion,
          change,
        });

        return { entry: toEntry(entry, change.kind !== 'purge') };
      },
    ),
    route(methods.listHtmlPageRevisions, (actor, { pageId, beforeRevision, pageSize }) => {
      const result = application.listRevisions(actor, pageId, beforeRevision, pageSize);

      return { revisions: [...result.revisions], nextBeforeRevision: result.nextBeforeRevision };
    }),
  ];
}
