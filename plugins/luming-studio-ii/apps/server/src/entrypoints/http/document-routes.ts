import {
  DocumentExportFormat,
  DocumentLifecycleAction,
  DocumentService,
  type ManageDocumentRequest,
} from '@codexworkbench/luming-studio-ii-contracts/documents/service';
import {
  isDocumentError,
  maxDocumentBytes,
  type DocumentApplication,
  type DocumentChange,
  type DocumentFormat,
} from '../../modules/documents/application/index.js';
import { HttpRequestError } from './request.js';
import { asyncUnaryRoute, unaryRoute, type HttpActor, type RouteEntry } from './unary-route.js';

const methods = DocumentService.method;
export const documentCreatePath =
  '/' + DocumentService.typeName + '/' + methods.createDocument.name;
export const documentUpdatePath =
  '/' + DocumentService.typeName + '/' + methods.updateDocument.name;
export const documentWriteRequestLimit = maxDocumentBytes + 64 * 1024;

const errorStatus = {
  invalid: 400,
  notFound: 404,
  versionConflict: 409,
  commandConflict: 409,
  invalidLifecycle: 409,
  tooLarge: 413,
} as const;

function handleError(error: unknown): never {
  if (isDocumentError(error)) {
    throw new HttpRequestError(errorStatus[error.code], error.message, { cause: error });
  }

  throw error;
}

function documentOwner(actor: HttpActor): string {
  if (actor.guestScope !== undefined) {
    throw new HttpRequestError(403, '只有本地所有者可以访问文档。');
  }

  return actor.id;
}

function reply<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    return handleError(error);
  }
}

const lifecycle = new Map<DocumentLifecycleAction, 'trash' | 'restore' | 'purge'>([
  [DocumentLifecycleAction.TRASH, 'trash'],
  [DocumentLifecycleAction.RESTORE, 'restore'],
  [DocumentLifecycleAction.PURGE, 'purge'],
]);

function decodeDocumentChange(operation: ManageDocumentRequest['operation']): DocumentChange {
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
    case 'lifecycle': {
      const kind = lifecycle.get(operation.value);
      if (kind) {
        return { kind };
      }

      break;
    }
    case undefined:
      break;
  }

  throw new HttpRequestError(400, '请选择有效的文档操作。');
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
    unaryRoute(methods.createDocument, (actor, input) => ({
      document: encodeSnapshot(reply(() => application.create(documentOwner(actor), input))),
    })),
    unaryRoute(methods.readDocument, (actor, { documentId, revision }) => ({
      document: encodeSnapshot(
        reply(() => application.get(documentOwner(actor), documentId, revision)),
      ),
    })),
    unaryRoute(
      methods.updateDocument,
      (actor, { documentId, commandId, expectedRevision, blocksJson }) => ({
        document: encodeSnapshot(
          reply(() =>
            application.update(
              documentOwner(actor),
              documentId,
              commandId,
              expectedRevision,
              blocksJson,
            ),
          ),
        ),
      }),
    ),
    unaryRoute(
      methods.manageDocument,
      (actor, { documentId, commandId, expectedEntryVersion, operation }) => {
        const change = decodeDocumentChange(operation);
        const entry = reply(() =>
          application.manage(
            documentOwner(actor),
            documentId,
            commandId,
            expectedEntryVersion,
            change,
          ),
        );

        return { entry: entry && encodeEntry(entry) };
      },
    ),
    unaryRoute(methods.listDocumentRevisions, (actor, { documentId, beforeRevision, pageSize }) => {
      const page = reply(() =>
        application.listRevisions(documentOwner(actor), documentId, beforeRevision, pageSize),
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
        return handleError(error);
      }
    }),
  ];
}
