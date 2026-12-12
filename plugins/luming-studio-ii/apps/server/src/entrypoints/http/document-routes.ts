import {
  DocumentExportFormat,
  DocumentLifecycleAction,
  DocumentService,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import {
  isDocumentError,
  maxDocumentBytes,
  type DocumentApplication,
  type DocumentFormat,
} from '../../modules/documents/application/index.js';
import { HttpRequestError } from './request.js';
import { readEntryChange, workRoutes } from './work-entry.js';
import { asyncUnaryRoute, type HttpActor, type RouteEntry } from './unary-route.js';

const methods = DocumentService.method;
export const documentCreatePath =
  '/' + DocumentService.typeName + '/' + methods.createDocument.name;
export const documentUpdatePath =
  '/' + DocumentService.typeName + '/' + methods.updateDocument.name;
export const documentWriteRequestLimit = maxDocumentBytes + 64 * 1024;

const { route, fail } = workRoutes((error) =>
  isDocumentError(error) ? [error.code, error.message] : undefined,
);

function documentOwner(actor: HttpActor): string {
  if (actor.guestScope !== undefined) {
    throw new HttpRequestError(403, '只有本地所有者可以访问文档。');
  }

  return actor.id;
}

const formats = new Map<DocumentExportFormat, DocumentFormat>([
  [DocumentExportFormat.DOCX, 'docx'],
  [DocumentExportFormat.MARKDOWN, 'markdown'],
  [DocumentExportFormat.HTML, 'html'],
]);

type Entry = NonNullable<ReturnType<DocumentApplication['manage']>>;
type Snapshot = ReturnType<DocumentApplication['get']>;

function encodeEntry(entry: Entry) {
  return { ...entry, canManage: true, purposes: [...(entry.purposes ?? [])] };
}

function encodeSnapshot(snapshot: Snapshot) {
  return { ...snapshot, entry: encodeEntry(snapshot.entry) };
}

export function createDocumentRoutes(application: DocumentApplication): RouteEntry[] {
  return [
    route(methods.createDocument, (actor, input) => ({
      document: encodeSnapshot(application.create(documentOwner(actor), input)),
    })),
    route(methods.readDocument, (actor, { documentId, revision }) => ({
      document: encodeSnapshot(application.get(documentOwner(actor), documentId, revision)),
    })),
    route(
      methods.updateDocument,
      (actor, { documentId, commandId, expectedRevision, blocksJson }) => ({
        document: encodeSnapshot(
          application.update(
            documentOwner(actor),
            documentId,
            commandId,
            expectedRevision,
            blocksJson,
          ),
        ),
      }),
    ),
    route(
      methods.manageDocument,
      (actor, { documentId, commandId, expectedEntryVersion, operation }) => {
        const change = readEntryChange(
          operation,
          DocumentLifecycleAction,
          '请选择有效的文档操作。',
        );
        const entry = application.manage(
          documentOwner(actor),
          documentId,
          commandId,
          expectedEntryVersion,
          change,
        );

        return { entry: entry && encodeEntry(entry) };
      },
    ),
    route(methods.listDocumentRevisions, (actor, { documentId, beforeRevision, pageSize }) => {
      const page = application.listRevisions(
        documentOwner(actor),
        documentId,
        beforeRevision,
        pageSize,
      );

      return { ...page, revisions: [...page.revisions] };
    }),
    asyncUnaryRoute(methods.exportDocument, async (actor, { documentId, revision, format }) => {
      const exportFormat = formats.get(format);
      if (exportFormat === undefined) {
        throw new HttpRequestError(400, '请选择文档导出格式。');
      }

      try {
        return await application.export(documentOwner(actor), documentId, revision, exportFormat);
      } catch (error) {
        return fail(error);
      }
    }),
  ];
}
