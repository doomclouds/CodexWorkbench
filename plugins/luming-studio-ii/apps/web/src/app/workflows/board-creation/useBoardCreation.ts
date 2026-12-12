import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type {
  BoardCatalogService,
  CatalogCreateRequest,
  CatalogDuplicateRequest,
  CatalogReceipt,
  CatalogRejectionReason,
} from '../../../data/catalog/index.js';
import type { studioPages } from '../../routes.js';

type WorkbenchPageProps = ComponentProps<(typeof studioPages)['workbench']>;
type CreationState = WorkbenchPageProps['creation']['state'];
type CreationAction = Exclude<CreationState, { kind: 'idle' }>['action'];

type CreationRequest = CatalogCreateRequest | CatalogDuplicateRequest;
type CreationInput =
  | Pick<CatalogCreateRequest, 'title' | 'folderId'>
  | Pick<CatalogDuplicateRequest, 'sourceBoardId'>;

interface CreationAttempt {
  readonly request: CreationRequest;
  readonly controller: AbortController;
  readonly routeGeneration: number;
  running: boolean;
}

function actionOf(request: CreationInput): CreationAction {
  return 'sourceBoardId' in request ? 'duplicate' : 'create';
}

type AttemptResult = { readonly receipt: CatalogReceipt } | { readonly detail: string };

interface BoardCreationOptions {
  readonly service: BoardCatalogService;
  readonly createCommandId: () => string;
  readonly onOpenBoard: (boardId: string) => void;
  readonly readRouteGeneration: () => number;
  readonly onLateConfirmation: (action: CreationAction) => void;
}

const defaultBoardTitle = '未命名白板';
const actionLabel = { create: '创建', duplicate: '复制' };
const rejectionMessages: Record<
  Exclude<CatalogRejectionReason, 'commandIdReuse' | 'unknown'>,
  string
> = {
  invalidTitle: '白板名称无效。',
  forbidden: '当前权限无法执行这项操作。',
  folderNotFound: '目标文件夹已不存在。',
  entryVersionChanged: '来源作品已更新，请刷新后再试。',
  stateChanged: '来源作品目前无法复制。',
  invalidCommand: '作品操作无效。',
};

function rejectionDetail(action: CreationAction, reason: CatalogRejectionReason) {
  const label = actionLabel[action];
  if (reason === 'commandIdReuse') {
    return label + '命令 ID 已被另一条命令使用。';
  }
  if (reason === 'unknown') {
    return '服务端拒绝了这次' + label + '。';
  }

  return rejectionMessages[reason];
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function lookup(
  service: BoardCatalogService,
  attempt: CreationAttempt,
  sendError?: string,
): Promise<AttemptResult> {
  const { request } = attempt;
  let detail: string;
  try {
    const receipt = await service.getReceipt(request.commandId, attempt.controller.signal);
    if (receipt) {
      return { receipt };
    }

    detail = '服务端暂无这条' + actionLabel[actionOf(request)] + '命令的回执。';
  } catch (error) {
    detail = '查询回执失败。' + errorMessage(error);
  }

  return { detail: sendError ? sendError + ' ' + detail : detail };
}

function send(service: BoardCatalogService, { request, controller }: CreationAttempt) {
  const { signal } = controller;
  if (!('sourceBoardId' in request)) {
    return service.createBoard(request, signal);
  }
  if (service.duplicateBoard) {
    return service.duplicateBoard(request, signal);
  }

  throw new Error('当前无法复制作品。');
}

async function submit(
  service: BoardCatalogService,
  attempt: CreationAttempt,
): Promise<AttemptResult> {
  try {
    return { receipt: await send(service, attempt) };
  } catch (error) {
    const detail = errorMessage(error);
    if (attempt.controller.signal.aborted) {
      return { detail };
    }

    return lookup(service, attempt, detail);
  }
}

function checkReceipt(receipt: CatalogReceipt, request: CreationRequest) {
  if (receipt.commandId !== request.commandId) {
    return actionLabel[actionOf(request)] + '回执与当前命令不匹配。';
  }
  if (receipt.kind !== 'created') {
    return;
  }

  if ('sourceBoardId' in request) {
    if (receipt.board.boardId === request.sourceBoardId) {
      return '复制回执未返回新的作品。';
    }
  } else if (receipt.folderId !== request.folderId) {
    return '创建回执与请求的目录不匹配。';
  }
}

export function useBoardCreation({
  service,
  createCommandId,
  onOpenBoard,
  readRouteGeneration,
  onLateConfirmation,
}: BoardCreationOptions) {
  const [state, setState] = useState<CreationState>({ kind: 'idle' });
  const pending = useRef<CreationAttempt | undefined>(undefined);

  useEffect(
    () => () => {
      pending.current?.controller.abort();
      pending.current = undefined;
    },
    [service],
  );

  function complete(attempt: CreationAttempt, result: AttemptResult) {
    if (pending.current !== attempt || attempt.controller.signal.aborted) {
      return;
    }

    const action = actionOf(attempt.request);
    attempt.running = false;
    if ('detail' in result) {
      setState({ kind: 'unknown', action, detail: result.detail });
      return;
    }

    const mismatch = checkReceipt(result.receipt, attempt.request);
    if (mismatch) {
      setState({ kind: 'unknown', action, detail: mismatch });
      return;
    }

    pending.current = undefined;
    if (result.receipt.kind === 'rejected') {
      setState({
        kind: 'rejected',
        action,
        detail: rejectionDetail(action, result.receipt.reason),
      });

      return;
    }

    setState({ kind: 'idle' });
    if (attempt.routeGeneration === readRouteGeneration()) {
      onOpenBoard(result.receipt.board.boardId);
    } else {
      onLateConfirmation(action);
    }
  }

  function run(kind: 'creating' | 'checking') {
    const attempt = pending.current;
    if (!attempt || attempt.running) {
      return;
    }

    attempt.running = true;
    setState({ kind, action: actionOf(attempt.request) });
    const request = kind === 'creating' ? submit(service, attempt) : lookup(service, attempt);
    request
      .then((result) => complete(attempt, result))
      .catch((error: unknown) => complete(attempt, { detail: errorMessage(error) }));
  }

  function begin(input: CreationInput) {
    if (pending.current) {
      return;
    }

    let commandId: string;
    try {
      commandId = createCommandId();
    } catch (error) {
      setState({ kind: 'rejected', action: actionOf(input), detail: errorMessage(error) });
      return;
    }

    pending.current = {
      request: { commandId, ...input },
      controller: new AbortController(),
      routeGeneration: readRouteGeneration(),
      running: false,
    };
    run('creating');
  }

  const busy = state.kind === 'creating' || state.kind === 'checking';
  return {
    state,
    createBusy: busy && state.action === 'create',
    blocked: busy || state.kind === 'unknown',
    create: (folderId?: string) => begin({ title: defaultBoardTitle, folderId }),
    duplicate(sourceBoardId: string) {
      if (service.duplicateBoard) {
        begin({ sourceBoardId });
      }
    },
    retry: () => run('creating'),
    query: () => run('checking'),
  };
}
