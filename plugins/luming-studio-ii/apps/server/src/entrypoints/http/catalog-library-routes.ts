import {
  BoardCatalogService,
  CatalogPurposeAction,
  CatalogWorkKind,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type {
  CatalogApplication,
  CatalogChangeEvents,
  DeletedCatalogFolder,
} from '../../modules/catalog/application/index.js';
import { requireLocalCatalogActor } from './catalog-folder-routes.js';
import { HttpRequestError } from './request.js';
import { unaryRoute, type RouteEntry } from './unary-route.js';

const actions = {
  [CatalogPurposeAction.LIST]: 'list',
  [CatalogPurposeAction.ENABLE]: 'enable',
  [CatalogPurposeAction.ATTACH]: 'attach',
  [CatalogPurposeAction.DETACH]: 'detach',
  [CatalogPurposeAction.PREVIEW_RETIRE]: 'preview_retire',
  [CatalogPurposeAction.RETIRE]: 'retire',
  [CatalogPurposeAction.UNDO_RETIRE]: 'undo_retire',
  [CatalogPurposeAction.CREATE]: 'create',
  [CatalogPurposeAction.UPDATE]: 'update',
} as const;

export function catalogWorkKind(
  kind: CatalogWorkKind,
): 'board' | 'htmlPage' | 'workbook' | 'document' {
  switch (kind) {
    case CatalogWorkKind.WHITEBOARD:
      return 'board';
    case CatalogWorkKind.HTML_PAGE:
      return 'htmlPage';
    case CatalogWorkKind.WORKBOOK:
      return 'workbook';
    case CatalogWorkKind.DOCUMENT:
      return 'document';
    case CatalogWorkKind.UNSPECIFIED:
    default:
      throw new HttpRequestError(400, 'Unsupported catalog work kind.');
  }
}

export function createProjectCatalogRoutes(
  application: CatalogApplication,
  changes: CatalogChangeEvents,
): readonly RouteEntry[] {
  const { listProjects, resolveProject, syncProject, managePurpose } = BoardCatalogService.method;

  return [
    unaryRoute(listProjects, (actor, request) => {
      requireLocalCatalogActor(actor);
      const page = application.listProjects(actor, request);
      return { projects: [...page.projects], nextOffset: page.nextOffset };
    }),
    unaryRoute(resolveProject, (actor, request) => {
      requireLocalCatalogActor(actor);
      const result = application.resolveProject(actor, request);
      return { ...result, purposes: [...result.purposes] };
    }),
    unaryRoute(syncProject, (actor, request) => {
      requireLocalCatalogActor(actor);
      if (!request.hostRef) {
        throw new HttpRequestError(400, 'Supply the confirmed host project reference.');
      }

      return { project: application.syncProject(actor, request.hostRef) };
    }),
    unaryRoute(managePurpose, (actor, request) => {
      requireLocalCatalogActor(actor);
      const { action, workKind } = request;
      if (action === CatalogPurposeAction.UNSPECIFIED || !actions[action]) {
        throw new HttpRequestError(400, 'A valid purpose action is required.');
      }

      const purposeAction = actions[action];
      const priorCursor = changes.cursor;
      const result = application.managePurpose(actor, {
        projectId: request.projectId,
        purposeId: request.purposeId,
        name: request.name,
        color: request.color,
        workId: request.workId,
        commandId: request.commandId,
        expectedVersion: request.expectedVersion,
        action: purposeAction,
        workKind: workKind === CatalogWorkKind.UNSPECIFIED ? undefined : catalogWorkKind(workKind),
      });

      const cursor = changes.cursor;
      return {
        ...result,
        purposes: [...result.purposes],
        catalogCursor: cursor !== priorCursor ? cursor : undefined,
      };
    }),
  ];
}

function folderBatch(batch: DeletedCatalogFolder) {
  return { ...batch, originalPath: [...batch.originalPath] };
}

const purgeWorkKinds = {
  board: CatalogWorkKind.WHITEBOARD,
  htmlPage: CatalogWorkKind.HTML_PAGE,
  workbook: CatalogWorkKind.WORKBOOK,
  document: CatalogWorkKind.DOCUMENT,
};

export function createFolderLifecycleRoutes(
  application: CatalogApplication,
): readonly RouteEntry[] {
  const {
    previewFolderDelete,
    deleteFolder,
    restoreFolder,
    previewFolderPurge,
    purgeFolder,
    listDeletedFolders,
  } = BoardCatalogService.method;

  return [
    unaryRoute(previewFolderDelete, (actor, request) => {
      requireLocalCatalogActor(actor);
      const preview = application.previewFolderDelete(actor, request);
      return { preview: { ...preview, conflicts: [...preview.conflicts] } };
    }),
    unaryRoute(deleteFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      if (request.recursive === undefined) {
        throw new HttpRequestError(400, 'Specify whether to include the folder contents.');
      }

      const result = application.deleteFolder(actor, { ...request, recursive: request.recursive });
      return 'purgedBatchId' in result ? result : { batch: folderBatch(result) };
    }),
    unaryRoute(restoreFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      return { folder: application.restoreFolder(actor, request) };
    }),
    unaryRoute(previewFolderPurge, (actor, request) => {
      requireLocalCatalogActor(actor);
      const preview = application.previewFolderPurge(actor, request);
      return {
        preview: {
          ...preview,
          works: preview.works.map(({ title, kind, folderPath }) => ({
            title,
            kind: purgeWorkKinds[kind],
            folderPath: [...folderPath],
          })),
        },
      };
    }),
    unaryRoute(purgeFolder, (actor, request) => {
      requireLocalCatalogActor(actor);
      return { receipt: application.purgeFolder(actor, request) };
    }),
    unaryRoute(listDeletedFolders, (actor, request) => {
      requireLocalCatalogActor(actor);
      const result = application.listDeletedFolders(actor, request);
      return {
        batches: result.batches.map(folderBatch),
        nextOffset: result.nextOffset,
        nextCursor: result.nextCursor,
      };
    }),
  ];
}
