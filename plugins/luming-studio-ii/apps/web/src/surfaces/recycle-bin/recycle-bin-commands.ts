import { catalogWorkId, catalogWorkKey, catalogWorkSummary } from '../../data/catalog/index.js';
import type {
  CatalogHtmlPageActions,
  CatalogDocumentActions,
  CatalogWorkbookActions,
  CatalogListRequest,
  CatalogManagementReceipt,
  CatalogManagementService,
  CatalogWorkItem,
  CatalogWorkPage,
} from '../../data/catalog/index.js';

export interface RecycleServices {
  readonly management: CatalogManagementService;
  readonly htmlPages?: CatalogHtmlPageActions;
  readonly workbooks?: CatalogWorkbookActions;
  readonly documents?: CatalogDocumentActions;
}

export function recycleFormats({ htmlPages, workbooks, documents }: RecycleServices) {
  return {
    includeHtmlPages: Boolean(htmlPages),
    includeWorkbooks: Boolean(workbooks),
    includeDocuments: Boolean(documents),
  };
}

export interface RecycleTarget {
  readonly kind: CatalogWorkItem['kind'];
  readonly id: string;
  readonly key: string;
  readonly expectedEntryVersion: bigint;
  readonly title: string;
  readonly projectName?: string;
  readonly trashedAtMillis?: bigint;
  readonly canManage: boolean;
}

export interface PurgeScope {
  readonly all: boolean;
  readonly targets: readonly RecycleTarget[];
}

export interface PurgeFailure {
  readonly target: RecycleTarget;
  readonly message: string;
}

type PurgeFeedback = {
  readonly deleted: string[];
  readonly failures: PurgeFailure[];
};

const batchSize = 100;
const uncertainResult = '操作结果待确认，请先刷新回收站核对。';
const rejectionCopy = new Map<string, string>([
  ['stateChanged', '作品已不在回收站。'],
  ['entryVersionChanged', '作品已变化，请刷新回收站后重试。'],
  ['forbidden', '当前账号无权操作此作品。'],
  ['commandIdReuse', '该操作编号已使用，请刷新回收站后重试。'],
]);

export function toRecycleTarget(work: CatalogWorkItem): RecycleTarget {
  const { kind } = work;
  const entry = catalogWorkSummary(work);
  const id = catalogWorkId(work);
  return {
    kind,
    id,
    key: catalogWorkKey(work),
    expectedEntryVersion: entry.entryVersion,
    title: entry.title,
    projectName: entry.projectName,
    trashedAtMillis: work.trashedAtMillis,
    canManage: entry.canManage === true,
  };
}

export async function readRecycleWorks(
  management: CatalogManagementService,
  { includeHtmlPages, includeWorkbooks, includeDocuments }: ReturnType<typeof recycleFormats>,
  page: Pick<CatalogListRequest, 'query' | 'pageSize' | 'cursor'>,
  signal: AbortSignal,
): Promise<CatalogWorkPage> {
  const request: CatalogListRequest = {
    ...page,
    order: 'recent',
    ...(includeWorkbooks && { includeWorkbooks }),
    ...(includeDocuments && { includeDocuments }),
  };
  const includesNonBoardWorks = includeHtmlPages || includeWorkbooks || includeDocuments;
  if (includesNonBoardWorks && management.listTrashedWorks) {
    return management.listTrashedWorks(request, signal);
  }

  const { boards, nextCursor } = await management.listTrashedBoards(request, signal);
  return { items: boards.map((item) => ({ kind: 'board', ...item })), nextCursor };
}

export function describePurgeRejection(reason: string) {
  return rejectionCopy.get(reason) ?? '操作未完成，请刷新回收站后重试。';
}

export function describeRecycleError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : '回收站操作未完成。';
  if (
    /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/i.test(
      message,
    )
  ) {
    return '无法连接作品服务，请检查连接后重试。';
  }

  return message;
}

export async function recoverRecycleReceipt(
  management: CatalogManagementService,
  commandId: string,
  signal: AbortSignal,
  send: () => Promise<CatalogManagementReceipt>,
): Promise<CatalogManagementReceipt> {
  try {
    return await send();
  } catch (cause) {
    signal.throwIfAborted();

    let receipt: CatalogManagementReceipt | undefined;
    try {
      receipt = await management.getReceipt(commandId, signal);
    } catch (lookupError) {
      throw new AggregateError([cause, lookupError], uncertainResult, { cause: lookupError });
    }

    if (!receipt) {
      throw new Error(uncertainResult, { cause });
    }

    return receipt;
  }
}

export async function collectPurgeScope(services: RecycleServices, signal: AbortSignal) {
  const formats = recycleFormats(services);
  const targets = new Map<string, RecycleTarget>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    signal.throwIfAborted();

    const page = await readRecycleWorks(
      services.management,
      formats,
      {
        query: '',
        pageSize: batchSize,
        cursor,
      },
      signal,
    );

    for (const item of page.items) {
      const target = toRecycleTarget(item);
      if (target.canManage) {
        targets.set(target.key, target);
      }
    }

    cursor = page.nextCursor;
    if (cursor) {
      if (cursors.has(cursor)) {
        throw new Error('回收站分页发生重复，请刷新后重试。');
      }

      cursors.add(cursor);
    }
  } while (cursor);

  return [...targets.values()];
}

function recordBatch(
  feedback: PurgeFeedback,
  targets: readonly RecycleTarget[],
  receipt: CatalogManagementReceipt,
) {
  if (receipt.kind !== 'purged') {
    const message =
      receipt.kind === 'rejected' ? describePurgeRejection(receipt.reason) : uncertainResult;
    feedback.failures.push(...targets.map((target) => ({ target, message })));
    return;
  }

  const items = new Map(receipt.items.map((item) => [item.boardId, item]));
  for (const target of targets) {
    const outcome = items.get(target.id);
    if (outcome?.deleted) {
      feedback.deleted.push(target.key);
    } else {
      const message = outcome ? describePurgeRejection(outcome.reason) : uncertainResult;
      feedback.failures.push({ target, message });
    }
  }
}

async function purgeWhiteboards(
  feedback: PurgeFeedback,
  management: CatalogManagementService,
  targets: readonly RecycleTarget[],
  createCommandId: () => string,
  signal: AbortSignal,
) {
  for (let offset = 0; offset < targets.length; offset += batchSize) {
    signal.throwIfAborted();

    const batch = targets.slice(offset, offset + batchSize);
    try {
      const commandId = createCommandId();
      const receipt = await recoverRecycleReceipt(management, commandId, signal, () =>
        management.purgeBoards(
          {
            commandId,
            targets: batch.map(({ id, expectedEntryVersion }) => ({
              boardId: id,
              expectedEntryVersion,
            })),
          },
          signal,
        ),
      );
      recordBatch(feedback, batch, receipt);
    } catch (cause) {
      signal.throwIfAborted();

      const message = describeRecycleError(cause);
      feedback.failures.push(...batch.map((target) => ({ target, message })));
    }
  }
}

export async function manageRecycledDocument(
  { htmlPages, workbooks, documents }: RecycleServices,
  target: RecycleTarget,
  commandId: string,
  kind: 'restore' | 'purge',
  signal: AbortSignal,
) {
  const request = {
    commandId,
    expectedEntryVersion: target.expectedEntryVersion,
    operation: { kind },
  };

  if (target.kind === 'document') {
    if (!documents) {
      throw new Error('文档操作不可用。');
    }

    await documents.manage({ documentId: target.id, ...request }, signal);
    return;
  }
  if (target.kind === 'workbook') {
    if (!workbooks) {
      throw new Error('表格工作簿操作不可用。');
    }

    await workbooks.manage({ workbookId: target.id, ...request }, signal);
    return;
  }
  if (!htmlPages) {
    throw new Error('HTML 页面操作不可用。');
  }

  await htmlPages.manage({ pageId: target.id, ...request }, signal);
}

export async function purgeRecycleTargets(
  services: RecycleServices,
  targets: readonly RecycleTarget[],
  createCommandId: () => string,
  signal: AbortSignal,
) {
  const feedback: PurgeFeedback = { deleted: [], failures: [] };
  const boards = targets.filter(({ kind }) => kind === 'board');
  await purgeWhiteboards(feedback, services.management, boards, createCommandId, signal);
  for (const target of targets) {
    if (target.kind !== 'board') {
      signal.throwIfAborted();
      try {
        await manageRecycledDocument(services, target, createCommandId(), 'purge', signal);
        feedback.deleted.push(target.key);
      } catch (cause) {
        signal.throwIfAborted();
        feedback.failures.push({ target, message: describeRecycleError(cause) });
      }
    }
  }

  return feedback;
}
