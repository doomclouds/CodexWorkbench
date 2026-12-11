import { catalogWorkKey } from './work-identities.js';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import type { DescMessage, DescMethodUnary, MessageInitShape } from '@bufbuild/protobuf';
import {
  BoardCatalogService as wireService,
  BoardSortOrder,
  CatalogPurposeAction,
  CatalogDocumentPreviewLineKind,
  CatalogTagMatch,
  CatalogWorkKind,
  CatalogRejectionReason,
  type BoardSummary,
  type CatalogFolder as WireFolder,
  type DeletedCatalogFolder as WireDeletedFolder,
  type CatalogFolderItem as WireFolderItem,
  type CatalogHtmlPageSummary as WireHtmlPageSummary,
  type CatalogWorkbookSummary as WireWorkbookSummary,
  type CatalogDocumentSummary as WireDocumentSummary,
  type CatalogPurpose as WirePurpose,
  type CatalogWorkItem as WireWorkItem,
  type CatalogCommandReceipt,
  type GetCatalogCommandReceiptResponse,
  type GetBoardThumbnailResponse,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import type {
  BoardCatalogService,
  CatalogBoardSummary,
  CatalogDocumentPreviewLine,
  CatalogDocumentSummary,
  CatalogFolder,
  CatalogFolderItem,
  CatalogFolderLifecycle,
  CatalogFolderService,
  CatalogHtmlPageSummary,
  CatalogListRequest,
  CatalogPost,
  CatalogProjectService,
  CatalogPurpose,
  CatalogPurposeInput,
  CatalogReceipt,
  CatalogRejectionReason as RejectionReason,
  CatalogSortOrder,
  CatalogTagFilter,
  CatalogWorkItem,
  ObserveCatalogVisibility,
} from './contracts.js';
import { defaultCatalogTagColor } from './contracts.js';
import { watchCatalogChanges } from './directory-watch.js';

const orders: Readonly<Record<CatalogSortOrder, BoardSortOrder>> = {
  recent: BoardSortOrder.RECENT,
  title: BoardSortOrder.TITLE,
};
const reasons = new Map<CatalogRejectionReason, RejectionReason>([
  [CatalogRejectionReason.INVALID_TITLE, 'invalidTitle'],
  [CatalogRejectionReason.COMMAND_ID_REUSE, 'commandIdReuse'],
  [CatalogRejectionReason.FORBIDDEN, 'forbidden'],
  [CatalogRejectionReason.ENTRY_VERSION_CHANGED, 'entryVersionChanged'],
  [CatalogRejectionReason.STATE_CHANGED, 'stateChanged'],
  [CatalogRejectionReason.INVALID_COMMAND, 'invalidCommand'],
  [CatalogRejectionReason.FOLDER_NOT_FOUND, 'folderNotFound'],
]);

export function readCatalogRejection(reason: CatalogRejectionReason): RejectionReason {
  return reasons.get(reason) ?? 'unknown';
}

export async function request<Input extends DescMessage, Output extends DescMessage>(
  post: CatalogPost,
  method: DescMethodUnary<Input, Output>,
  input: MessageInitShape<Input>,
  signal?: AbortSignal,
) {
  const path = '/' + method.parent.typeName + '/' + method.name;
  const bytes = toBinary(method.input, create(method.input, input));
  const response = await post(path, bytes, signal);

  return fromBinary(method.output, response, { readUnknownFields: false });
}

function readPurpose({
  purposeId,
  name,
  retired,
  version,
  color,
  affectedWorks,
}: WirePurpose): CatalogPurpose {
  return {
    purposeId,
    name,
    retired,
    version,
    color: color || defaultCatalogTagColor,
    affectedWorks,
  };
}

export function readBoard({
  boardId,
  title,
  updatedAtMillis,
  pinned,
  entryVersion,
  canManage,
  previewRevision,
  folderId,
  projectId,
  projectName,
  purposes,
}: BoardSummary): CatalogBoardSummary {
  if (!boardId.trim()) {
    throw new Error('Catalog response is missing a board ID.');
  }
  if (entryVersion === undefined) {
    throw new Error('Catalog response is missing a board entry version.');
  }

  return {
    boardId,
    title,
    updatedAtMillis,
    pinned,
    entryVersion,
    canManage,
    ...(folderId && { folderId }),
    ...(projectId && { projectId, projectName, purposes: purposes.map(readPurpose) }),
    ...(previewRevision === undefined ? {} : { previewRevision }),
  };
}

export function listInput(input: CatalogListRequest) {
  return { ...input, order: orders[input.order] };
}

function readHtmlPage({
  headRevision,
  pageId,
  title,
  updatedAtMillis,
  pinned,
  entryVersion,
  canManage,
  folderId,
  projectId,
  projectName,
  purposes,
}: Omit<WireHtmlPageSummary, '$typeName'>): CatalogHtmlPageSummary {
  if (!pageId.trim() || entryVersion === undefined) {
    throw new Error('目录响应缺少 HTML 页面资料。');
  }

  return {
    headRevision,
    pageId,
    title,
    updatedAtMillis,
    pinned,
    entryVersion,
    canManage,
    folderId,
    ...(projectId && { projectId, projectName, purposes: purposes.map(readPurpose) }),
  };
}

function readWorkbook({ workbookId, preview, ...value }: WireWorkbookSummary) {
  const { pageId, ...summary } = readHtmlPage({ ...value, pageId: workbookId });
  return { ...summary, workbookId: pageId, ...(preview && { preview }) };
}

const documentCoverKinds = new Map<number, CatalogDocumentPreviewLine['kind']>([
  [CatalogDocumentPreviewLineKind.HEADING, 'heading'],
  [CatalogDocumentPreviewLineKind.TEXT, 'text'],
  [CatalogDocumentPreviewLineKind.TABLE, 'table'],
  [CatalogDocumentPreviewLineKind.FIGURE, 'figure'],
]);

function readDocument({
  documentId,
  preview,
  ...value
}: WireDocumentSummary): CatalogDocumentSummary {
  const { pageId, ...summary } = readHtmlPage({ ...value, pageId: documentId });
  const lines = preview?.lines.flatMap(({ kind, text }) => {
    const lineKind = documentCoverKinds.get(kind);

    return lineKind && text.trim() ? [{ kind: lineKind, text }] : [];
  });

  return { ...summary, documentId: pageId, ...(lines?.length ? { preview: { lines } } : {}) };
}

function readWorkItem({ item, trashedAtMillis }: WireWorkItem): CatalogWorkItem {
  switch (item.case) {
    case 'board':
      return { kind: 'board', board: readBoard(item.value), trashedAtMillis };
    case 'htmlPage':
      return { kind: 'htmlPage', page: readHtmlPage(item.value), trashedAtMillis };
    case 'workbook':
      return { kind: 'workbook', workbook: readWorkbook(item.value), trashedAtMillis };
    case 'document':
      return { kind: 'document', documentEntry: readDocument(item.value), trashedAtMillis };
    case undefined:
      throw new Error('目录响应缺少作品资料。');
  }
}

const tagMatches = { all: CatalogTagMatch.ALL, any: CatalogTagMatch.ANY };

function writeTagFilter(filter: CatalogTagFilter) {
  return 'untaggedOnly' in filter
    ? { untaggedOnly: true }
    : { ids: [...filter.ids], match: tagMatches[filter.match] };
}

export async function listCatalogWorks(
  post: CatalogPost,
  input: CatalogListRequest,
  trashed: boolean,
  signal?: AbortSignal,
) {
  const { tagFilter, ...scope } = input;
  const { items, nextCursor, catalogCursor } = await request(
    post,
    wireService.method.listWorks,
    {
      ...listInput(scope),
      trashed,
      includeWorkbookPreviews: !trashed && input.includeWorkbooks,
      kinds: input.workKind ? [workKinds[input.workKind]] : [],
      tagFilter: tagFilter && writeTagFilter(tagFilter),
    },
    signal,
  );
  const seen = new Set<string>();
  const works = items.map((record) => {
    const work = readWorkItem(record);
    const key = catalogWorkKey(work);
    if (seen.has(key) || (work.trashedAtMillis !== undefined) !== trashed) {
      throw new Error('目录响应包含重复或状态不符的作品。');
    }

    seen.add(key);
    return work;
  });

  return { items: works, nextCursor, ...(catalogCursor ? { catalogCursor } : {}) };
}

const thumbnailMaxBytes = 128 * 1024;
const thumbnailMime = 'image/svg+xml';
const base64ChunkSize = 8192;

function readThumbnail({ thumbnail }: GetBoardThumbnailResponse, expectedRevision: bigint) {
  if (thumbnail?.revision !== expectedRevision) {
    return;
  }

  const { mimeType, content } = thumbnail;
  if (mimeType !== thumbnailMime || !content.length || content.length > thumbnailMaxBytes) {
    throw new Error('目录缩略图的格式或大小无效。');
  }

  let binary = '';
  for (let offset = 0; offset < content.length; offset += base64ChunkSize) {
    const chunk = content.subarray(offset, offset + base64ChunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return 'data:' + thumbnailMime + ';base64,' + btoa(binary);
}

function readBoards(boards: readonly BoardSummary[]): readonly CatalogBoardSummary[] {
  const seen = new Set<string>();

  return boards.map((board) => {
    if (seen.has(board.boardId)) {
      throw new Error('Catalog response contains a duplicate board ID.');
    }

    seen.add(board.boardId);

    return readBoard(board);
  });
}

export function requireCommandId(commandId: string): void {
  if (!commandId.trim()) {
    throw new Error('Catalog command ID is required.');
  }
}

function matchCommandId(actual: string, expected: string): void {
  if (actual !== expected) {
    throw new Error('Catalog response has an unexpected command ID.');
  }
}

export function readCommandOutcome(receipt: CatalogCommandReceipt | undefined, commandId: string) {
  if (receipt === undefined) {
    throw new Error('Catalog response is missing a command receipt.');
  }

  matchCommandId(receipt.commandId, commandId);

  return receipt.outcome;
}

function readReceipt(
  receipt: CatalogCommandReceipt | undefined,
  commandId: string,
): CatalogReceipt {
  const { case: kind, value } = readCommandOutcome(receipt, commandId);

  switch (kind) {
    case 'created':
      return {
        kind,
        commandId,
        board: readBoard(value),
        ...(receipt?.folderId === undefined ? {} : { folderId: receipt.folderId }),
      };
    case 'rejected':
      return { kind, commandId, reason: readCatalogRejection(value.reason) };
    case undefined:
      throw new Error('Catalog receipt is missing a command outcome.');
    case 'changed':
    case 'purged':
      throw new Error('Catalog receipt has an unexpected creation outcome.');
  }
}

export function readReceiptLookup<Receipt>(
  { result }: GetCatalogCommandReceiptResponse,
  commandId: string,
  read: (receipt: CatalogCommandReceipt, commandId: string) => Receipt,
): Receipt | undefined {
  switch (result.case) {
    case 'receipt':
      return read(result.value, commandId);
    case 'notRecorded':
      matchCommandId(result.value.commandId, commandId);

      return undefined;
    case undefined:
      throw new Error('Catalog response is missing a receipt lookup result.');
  }
}

function readFolder(folder: WireFolder | undefined, expectedId?: string): CatalogFolder {
  if (!folder?.folderId.trim() || !folder.name.trim()) {
    throw new Error('目录响应缺少文件夹资料。');
  }
  if (expectedId !== undefined && folder.folderId !== expectedId) {
    throw new Error('目录响应包含意外的文件夹 ID。');
  }

  return {
    folderId: folder.folderId,
    name: folder.name,
    ...(folder.projectId && { projectId: folder.projectId }),
  };
}

function readFolderItem({ item, hasChildFolders }: WireFolderItem): CatalogFolderItem {
  switch (item.case) {
    case 'folder':
      return { kind: 'folder', folder: readFolder(item.value), hasChildFolders };
    case 'board':
      return { kind: 'board', board: readBoard(item.value) };
    case 'htmlPage':
      return { kind: 'htmlPage', page: readHtmlPage(item.value) };
    case 'workbook':
      return { kind: 'workbook', workbook: readWorkbook(item.value) };
    case 'document':
      return { kind: 'document', documentEntry: readDocument(item.value) };
    case undefined:
      throw new Error('目录响应缺少目录项。');
  }
}

function readDeletedFolder(value: WireDeletedFolder | undefined) {
  if (!value?.batchId || !value.counts) {
    throw new Error('缺少文件夹回收记录。');
  }

  return {
    batchId: value.batchId,
    folder: readFolder(value.folder),
    recursive: value.recursive,
    parentFolderId: value.parentFolderId,
    counts: value.counts,
    trashedAtMillis: value.trashedAtMillis,
    originalProjectId: value.originalProjectId,
    originalProjectName: value.originalProjectName,
    originalPath: value.originalPath.map((folder) => readFolder(folder)),
  };
}

function createFolderLifecycle(post: CatalogPost): CatalogFolderLifecycle {
  const {
    previewFolderDelete,
    deleteFolder,
    listDeletedFolders,
    restoreFolder,
    previewFolderPurge,
    purgeFolder,
  } = wireService.method;

  return {
    async preview(folderId, signal) {
      const { preview } = await request(post, previewFolderDelete, { folderId }, signal);
      if (!preview?.version || !preview.direct || !preview.recursive) {
        throw new Error('缺少文件夹删除范围。');
      }

      return {
        folder: readFolder(preview.folder, folderId),
        parentFolderId: preview.parentFolderId,
        direct: preview.direct,
        recursive: preview.recursive,
        conflicts: preview.conflicts,
        version: preview.version,
      };
    },
    async delete(input, signal) {
      const { batch, purgedBatchId } = await request(post, deleteFolder, input, signal);
      if (purgedBatchId !== undefined) {
        if (purgedBatchId !== input.commandId || batch !== undefined) {
          throw new Error('永久删除回执与原回收命令不符。');
        }

        return { purgedBatchId };
      }

      const result = readDeletedFolder(batch);
      if (result.folder.folderId !== input.folderId || result.recursive !== input.recursive) {
        throw new Error('回收记录与要删除的文件夹不符。');
      }

      return result;
    },
    async restore(input, signal) {
      const { folder } = await request(post, restoreFolder, input, signal);
      return readFolder(folder);
    },
    async previewPurge(input, signal) {
      const { preview } = await request(post, previewFolderPurge, input, signal);
      if (preview?.batchId !== input.batchId || !preview.counts || !preview.version) {
        throw new Error('缺少该文件夹的永久删除范围。');
      }

      return { batchId: preview.batchId, counts: preview.counts, version: preview.version };
    },
    async purge(input, signal) {
      const { receipt } = await request(post, purgeFolder, input, signal);
      if (receipt?.batchId !== input.batchId || !receipt.counts) {
        throw new Error('未确认文件夹永久删除结果。');
      }

      return { batchId: receipt.batchId, counts: receipt.counts };
    },
    async list(input, signal) {
      const { batches, nextCursor, nextOffset } = await request(
        post,
        listDeletedFolders,
        input,
        signal,
      );

      return { batches: batches.map(readDeletedFolder), nextCursor, nextOffset };
    },
  };
}

function createCatalogFolderService(post: CatalogPost): CatalogFolderService {
  const { listFolder, createFolder, renameFolder, moveBoardToFolder } = wireService.method;

  return {
    async listFolder(input, signal) {
      const { path, items, nextOffset } = await request(
        post,
        listFolder,
        { ...input, includeWorkbookPreviews: input.includeWorkbooks },
        signal,
      );

      return {
        path: path.map((folder) => readFolder(folder)),
        items: items.map(readFolderItem),
        nextOffset,
      };
    },
    async createFolder(input, signal) {
      const { folder } = await request(post, createFolder, input, signal);

      return readFolder(folder, input.folderId);
    },
    async renameFolder(input, signal) {
      const { folder } = await request(post, renameFolder, input, signal);

      return readFolder(folder, input.folderId);
    },
    async moveBoardToFolder(input, signal) {
      await request(post, moveBoardToFolder, input, signal);
    },
  };
}

const purposeActions = {
  create: CatalogPurposeAction.CREATE,
  update: CatalogPurposeAction.UPDATE,
  attach: CatalogPurposeAction.ATTACH,
  detach: CatalogPurposeAction.DETACH,
  previewRetire: CatalogPurposeAction.PREVIEW_RETIRE,
  retire: CatalogPurposeAction.RETIRE,
  undoRetire: CatalogPurposeAction.UNDO_RETIRE,
} satisfies Record<CatalogPurposeInput['action'], CatalogPurposeAction>;
const workKinds = {
  board: CatalogWorkKind.WHITEBOARD,
  htmlPage: CatalogWorkKind.HTML_PAGE,
  workbook: CatalogWorkKind.WORKBOOK,
  document: CatalogWorkKind.DOCUMENT,
};

function createProjectService(post: CatalogPost): CatalogProjectService {
  return {
    async resolve(projectId, signal) {
      const { project, purposes } = await request(
        post,
        wireService.method.resolveProject,
        { projectId },
        signal,
      );

      return { project, purposes: purposes.map(readPurpose) };
    },
    list: (input, signal) => request(post, wireService.method.listProjects, input, signal),
    async managePurpose(input, signal) {
      const { purpose, purposes, affectedWorks, created, catalogCursor } = await request(
        post,
        wireService.method.managePurpose,
        {
          ...input,
          action: purposeActions[input.action],
          workKind: input.workKind && workKinds[input.workKind],
        },
        signal,
      );

      return {
        purpose: purpose && readPurpose(purpose),
        purposes: purposes.map(readPurpose),
        affectedWorks,
        created,
        catalogCursor,
      };
    },
  };
}

export function createBoardCatalogService(
  post: CatalogPost,
  observeVisibility?: ObserveCatalogVisibility,
) {
  const {
    listBoards,
    waitForBoardCatalogChange,
    createBoard,
    duplicateBoard,
    getCatalogCommandReceipt,
    getBoardThumbnail,
  } = wireService.method;

  return {
    projects: createProjectService(post),
    folders: createCatalogFolderService(post),
    folderLifecycle: createFolderLifecycle(post),
    listWorks(input, signal?: AbortSignal) {
      return listCatalogWorks(post, input, false, signal);
    },
    async listBoards(input, signal?: AbortSignal) {
      const { boards, nextCursor, catalogCursor } = await request(
        post,
        listBoards,
        listInput(input),
        signal,
      );

      return {
        boards: readBoards(boards),
        nextCursor,
        ...(catalogCursor ? { catalogCursor } : {}),
      };
    },
    watchChanges(cursor, onChange, signal) {
      watchCatalogChanges(
        async (afterCursor, scope) => {
          const { catalogCursor } = await request(
            post,
            waitForBoardCatalogChange,
            { afterCursor },
            scope,
          );

          return catalogCursor;
        },
        cursor,
        onChange,
        signal,
        observeVisibility,
      );
    },
    async getBoardThumbnail(input, signal?: AbortSignal) {
      signal?.throwIfAborted();
      const response = await request(post, getBoardThumbnail, input, signal);
      signal?.throwIfAborted();
      return readThumbnail(response, input.revision);
    },
    async createBoard({ commandId, tagIds, ...input }, signal?: AbortSignal) {
      requireCommandId(commandId);

      const response = await request(
        post,
        createBoard,
        { ...input, commandId, tagIds: tagIds && [...tagIds] },
        signal,
      );

      return readReceipt(response.receipt, commandId);
    },
    async duplicateBoard({ sourceBoardId, commandId }, signal?: AbortSignal) {
      requireCommandId(commandId);
      if (!sourceBoardId.trim()) {
        throw new Error('Catalog source board ID is required.');
      }

      const response = await request(post, duplicateBoard, { sourceBoardId, commandId }, signal);
      const receipt = readReceipt(response.receipt, commandId);
      if (receipt.kind === 'created' && receipt.board.boardId === sourceBoardId) {
        throw new Error('Catalog duplicate receipt returned the source board ID.');
      }

      return receipt;
    },
    async getReceipt(commandId, signal?: AbortSignal) {
      requireCommandId(commandId);

      const response = await request(post, getCatalogCommandReceipt, { commandId }, signal);

      return readReceiptLookup(response, commandId, readReceipt);
    },
  } satisfies BoardCatalogService;
}
