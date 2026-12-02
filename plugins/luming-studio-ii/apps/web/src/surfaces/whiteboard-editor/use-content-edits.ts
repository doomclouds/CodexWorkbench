import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type {
  BoardEditReceipt,
  EditObjectContentCommand,
  WhiteboardEditService,
} from '../../data/whiteboard/index.js';
import type {
  CanvasObjectIntent,
  CanvasObjectKind,
  CanvasObjectReceipt,
} from '../../ui/domain/canvas/index.js';
import type { DocumentCommit } from '../../ui/domain/objects/document/index.js';
import { projectEditablePayload } from './canvas-projection.js';
import { isWritableContentKind, readContentEdit } from './content-edit-command.js';
import { record } from './content-edit-value.js';
import {
  useLocalBoardDrafts,
  type BoardDraftAccess,
  type CapturedDraft,
  type LocalBoardDraft,
  type LocalBoardDraftConfig,
} from './local-board-drafts.js';

type ContentEditPort = Pick<WhiteboardEditService, 'editContent' | 'getReceipt'>;
type AppliedReceipt = Extract<BoardEditReceipt, { kind: 'applied' }>;
type ConflictReceipt = Extract<BoardEditReceipt, { kind: 'conflict' }>;

interface ContentEditOptions {
  readonly boardId: string;
  readonly service?: ContentEditPort;
  readonly canEdit?: boolean;
  readonly createCommandId: () => string;
  readonly onApplied: (receipt: AppliedReceipt) => void;
  readonly onRecovered: (receipt: AppliedReceipt) => void;
  readonly onConflict?: (receipt: ConflictReceipt) => void;
  readonly localDrafts?: LocalBoardDraftConfig;
}

interface PendingContentEdit {
  readonly service: ContentEditPort;
  readonly signature: string;
  draft?: CapturedDraft;
  intent: CanvasObjectIntent;
  command: EditObjectContentCommand;
  textBase?: string;
  controller?: AbortController;
}

interface UnknownContentReceipt {
  readonly pending: PendingContentEdit;
  readonly message: string;
}

type ContentAttempt =
  | { readonly kind: 'receipt'; readonly receipt: BoardEditReceipt }
  | { readonly kind: 'unknown'; readonly message: string };

const unknownReceipt = '正文保存结果未知。';
const editUnavailable = '当前对象不可编辑。';
const rejectionMessages = new Map<string, string>([
  ['forbidden', '当前没有编辑权限。'],
  ['invalidEdit', '正文内容无效。'],
  ['objectNotFound', '该对象已不在当前白板。'],
  ['geometryLocked', '该对象已锁定。'],
  ['commandIdReuse', '保存命令已被另一项更改使用。'],
  ['unsupportedKind', '该对象暂不支持正文编辑。'],
  ['tooLarge', '正文超过单次保存的容量。'],
  ['inlineHtmlResource', 'HTML 含有新增的 data: 资源。请改用系统回退字体或已导入的白板素材。'],
]);

function rejection(message: string): CanvasObjectReceipt {
  return { ok: false, message };
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '请求失败。';
}

function validateReceipt(
  receipt: BoardEditReceipt,
  command: Pick<EditObjectContentCommand, 'boardId' | 'commandId'>,
) {
  if (receipt.boardId !== command.boardId || receipt.commandId !== command.commandId) {
    throw new Error('保存回执与本次操作不符。');
  }

  return receipt;
}

async function readReceipt(pending: PendingContentEdit, signal: AbortSignal) {
  const { service, command } = pending;
  const receipt = await service.getReceipt(command.boardId, command.commandId, signal);

  return receipt && validateReceipt(receipt, command);
}

async function submitContent(
  pending: PendingContentEdit,
  retry: boolean,
  signal: AbortSignal,
): Promise<ContentAttempt> {
  const { service, command } = pending;
  if (retry) {
    try {
      const receipt = await readReceipt(pending, signal);
      if (receipt) {
        return { kind: 'receipt', receipt };
      }
    } catch (error) {
      return { kind: 'unknown', message: '查询正文回执失败。' + errorMessage(error) };
    }
  }
  if (signal.aborted) {
    return { kind: 'unknown', message: '正文保存已中止。' };
  }

  try {
    const receipt = await service.editContent(command, signal);

    return { kind: 'receipt', receipt: validateReceipt(receipt, command) };
  } catch (error) {
    const message = unknownReceipt + errorMessage(error);
    if (signal.aborted) {
      return { kind: 'unknown', message };
    }

    try {
      const receipt = await readReceipt(pending, signal);

      return receipt ? { kind: 'receipt', receipt } : { kind: 'unknown', message };
    } catch (lookupError) {
      return {
        kind: 'unknown',
        message: message + '查询正文回执失败。' + errorMessage(lookupError),
      };
    }
  }
}

function originalText(intent: CanvasObjectIntent): string | undefined {
  const { value } = intent;
  if (intent.name === 'text.commit' && record(value) && typeof value.baseText === 'string') {
    return value.baseText;
  }
}

function compatibleTextVersion(request: PendingContentEdit, attempt: ContentAttempt) {
  const { command, textBase } = request;
  if (textBase === undefined || command.edit.kind !== 'text' || command.edit.deleteEmpty) {
    return undefined;
  }
  if (attempt.kind !== 'receipt' || attempt.receipt.kind !== 'conflict') {
    return undefined;
  }

  for (const result of attempt.receipt.payloads) {
    if (result.kind === 'loaded') {
      const { id, version, body } = result.payload;
      if (id === command.objectId && body.kind === 'text' && body.value.text === textBase) {
        return version > command.expectedPayloadVersion && Number.isSafeInteger(Number(version))
          ? version
          : undefined;
      }
    }
  }
}

function payloadForReceipt(
  receipt: Exclude<BoardEditReceipt, { kind: 'rejected' }>,
  command: EditObjectContentCommand,
) {
  const editKind = command.edit.kind;
  const payloadKind = contentPayloadKind(editKind);
  for (const result of receipt.payloads) {
    if (result.kind !== 'loaded') {
      continue;
    }

    const { payload } = result;
    if (payload.id === command.objectId && payload.body.kind === payloadKind) {
      if (receipt.kind === 'applied' && payload.version <= command.expectedPayloadVersion) {
        return undefined;
      }

      const object =
        payloadKind === 'table' ? receipt.objects.find(({ id }) => id === payload.id) : undefined;

      return projectEditablePayload(payload, object);
    }
  }
}

function contentPayloadKind(kind: EditObjectContentCommand['edit']['kind']) {
  if (kind === 'embedSource' || kind === 'embedState') {
    return 'embed';
  }
  if (kind === 'svgSource' || kind === 'convertEmbedToSvg') {
    return 'svg';
  }

  return kind === 'crop' ? 'image' : kind;
}

function contentReceipt(
  receipt: BoardEditReceipt,
  command: EditObjectContentCommand,
): CanvasObjectReceipt {
  if (receipt.kind === 'rejected') {
    return rejection(rejectionMessages.get(receipt.reason) ?? '服务端拒绝了这次正文保存。');
  }

  if (receipt.kind === 'applied' && receipt.removedIds.includes(command.objectId)) {
    const removed = command.edit.kind === 'text' && command.edit.deleteEmpty;
    if (removed) {
      return {
        ok: true,
        payload: { version: Number(command.expectedPayloadVersion), value: { removed: true } },
      };
    }
  }

  const payload = payloadForReceipt(receipt, command);
  if (receipt.kind === 'conflict') {
    return { ok: false, message: '正文已被其他操作修改。', current: payload, conflict: true };
  }
  if (receipt.detailsExpired && !payload) {
    return { ok: false, message: '原保存已确认，需重新读取最新正文。', conflict: true };
  }

  return payload ? { ok: true, payload } : rejection('保存回执缺少有效正文。');
}

export function useContentEdits({
  boardId,
  service,
  canEdit = true,
  createCommandId,
  onApplied,
  onRecovered,
  onConflict,
  localDrafts,
}: ContentEditOptions) {
  const pending = useRef(new Map<string, PendingContentEdit>());
  const [unknownReceipts, setUnknownReceipts] = useState<readonly UnknownContentReceipt[]>([]);
  const [receiptError, setReceiptError] = useState<string>();
  const vault = useLocalBoardDrafts(localDrafts, boardId, canEdit);
  const stageDraft = useRef(vault.stage);
  const checkedScope = useRef<
    { readonly scope: string; readonly service?: ContentEditPort } | undefined
  >(undefined);

  useLayoutEffect(() => {
    stageDraft.current = vault.stage;
  }, [vault.stage]);

  useLayoutEffect(() => {
    const requests = pending.current;

    return () => {
      for (const request of requests.values()) {
        request.controller?.abort();
      }

      requests.clear();
    };
  }, [boardId, service]);

  function clearNotice(request: PendingContentEdit) {
    setUnknownReceipts((receipts) => receipts.filter((entry) => entry.pending !== request));
  }

  function publishUnknown(request: PendingContentEdit, message: string) {
    setUnknownReceipts((receipts) => [
      ...receipts.filter((entry) => entry.pending !== request),
      { pending: request, message },
    ]);

    return rejection(message);
  }

  function complete(request: PendingContentEdit, attempt: ContentAttempt): CanvasObjectReceipt {
    const { objectId } = request.command;
    if (pending.current.get(objectId) !== request) {
      return rejection('该对象的保存已经离开当前视图。');
    }

    if (attempt.kind === 'unknown') {
      vault.retain(request.draft);

      return publishUnknown(request, attempt.message);
    }

    const { receipt } = attempt;
    if (receipt.kind === 'applied') {
      vault.confirm(request.draft);
      onApplied(receipt);
    } else if (receipt.kind === 'conflict') {
      vault.retain(request.draft);
      onConflict?.(receipt);
    } else if (receipt.reason === 'forbidden') {
      vault.revoke();
    } else {
      vault.retain(request.draft);
    }

    pending.current.delete(objectId);
    clearNotice(request);

    return contentReceipt(receipt, request.command);
  }

  async function run(request: PendingContentEdit, retry: boolean): Promise<CanvasObjectReceipt> {
    if (!canEdit || pending.current.get(request.command.objectId) !== request) {
      return rejection(editUnavailable);
    }
    if (request.controller) {
      return rejection('正在保存该对象的正文。');
    }

    const controller = new AbortController();
    request.controller = controller;

    try {
      let attempt = await submitContent(request, retry, controller.signal);
      const version = compatibleTextVersion(request, attempt);
      if (version !== undefined && !controller.signal.aborted) {
        request.command = {
          ...request.command,
          expectedPayloadVersion: version,
          commandId: createCommandId(),
        };
        request.textBase = undefined;
        request.intent = { ...request.intent, expectedVersion: Number(version) };
        request.draft =
          vault.remember(request.intent, {
            commandId: request.command.commandId,
            previous: request.draft,
          }) ?? request.draft;
        attempt = await submitContent(request, false, controller.signal);
      }

      return complete(request, attempt);
    } catch (error) {
      return complete(request, { kind: 'unknown', message: errorMessage(error) });
    } finally {
      request.controller = undefined;
    }
  }

  const canWriteObject = useCallback(
    (kind: CanvasObjectKind) => Boolean(canEdit && service && isWritableContentKind(kind)),
    [canEdit, service],
  );

  async function handleObjectIntent(
    intent: CanvasObjectIntent,
    restored?: LocalBoardDraft,
  ): Promise<CanvasObjectReceipt> {
    if (!service || !canWriteObject(intent.kind)) {
      return rejection(editUnavailable);
    }

    const { objectId, expectedVersion } = intent;
    const edit = readContentEdit(intent);
    const validVersion = Number.isSafeInteger(expectedVersion) && expectedVersion >= 0;
    if (!objectId || !edit || !validVersion) {
      return rejection('正文更改或版本无效。');
    }

    const signature = JSON.stringify([expectedVersion, edit], (_key, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    const current = pending.current.get(objectId);
    if (current) {
      return current.signature === signature
        ? run(current, true)
        : rejection('此对象还有一条待确认的保存。请先重试原保存。');
    }

    let commandId: string;
    try {
      commandId = restored?.commandId ?? createCommandId();
    } catch (error) {
      return rejection(errorMessage(error));
    }

    const command = {
      boardId,
      commandId,
      objectId,
      expectedPayloadVersion: BigInt(expectedVersion),
      edit,
    };
    const request: PendingContentEdit = {
      service,
      command,
      signature,
      intent,
      draft: vault.capture(intent, commandId, restored),
      textBase: originalText(intent),
    };
    pending.current.set(objectId, request);

    return run(request, restored?.commandId !== undefined);
  }

  const stageDocumentDraft = useCallback((objectId: string, draft: DocumentCommit | undefined) => {
    stageDraft.current(
      objectId,
      draft && {
        objectId,
        kind: 'document',
        name: 'document.commit',
        expectedVersion: draft.expectedVersion,
        value: draft,
      },
    );
  }, []);

  async function confirmDraftReceipt(draft: LocalBoardDraft, signal: AbortSignal) {
    const { commandId } = draft;
    const access = vault.access;
    const recoverable = commandId !== undefined && !pending.current.has(draft.intent.objectId);
    if (!access?.active() || !service || !recoverable) {
      return false;
    }

    const receipt = await service.getReceipt(boardId, commandId, signal);
    if (!receipt || signal.aborted || !access.active()) {
      return false;
    }

    validateReceipt(receipt, { boardId, commandId });
    if (receipt.kind !== 'applied' || !access.remove(draft)) {
      return false;
    }

    access.list();
    setReceiptError(undefined);
    onRecovered(receipt);
    return true;
  }

  function restoreDraft(draft: LocalBoardDraft): Promise<CanvasObjectReceipt> {
    if (!vault.access?.active() || pending.current.has(draft.intent.objectId)) {
      return Promise.resolve(rejection('请先处理该对象的当前保存，再恢复本机草稿。'));
    }

    return handleObjectIntent(draft.intent, draft);
  }

  function reportRecoveryFailure(error: unknown, signal: AbortSignal) {
    if (!signal.aborted) {
      setReceiptError('启动时未能核对原保存，请打开本机草稿重试。' + errorMessage(error));
    }
  }

  const checkSavedDrafts = useEffectEvent(async (signal: AbortSignal) => {
    for (const draft of vault.access?.list() ?? []) {
      if (signal.aborted) {
        return;
      }

      if (draft.commandId !== undefined) {
        try {
          await confirmDraftReceipt(draft, signal);
        } catch (error) {
          reportRecoveryFailure(error, signal);
        }
      }
    }
  });
  const scope = vault.access?.scope;

  useEffect(() => {
    if (scope === undefined) {
      return;
    }

    const checked = checkedScope.current;
    if (checked?.scope === scope && checked.service === service) {
      return;
    }

    const controller = new AbortController();
    queueMicrotask(() => {
      const { signal } = controller;
      if (!signal.aborted) {
        checkedScope.current = { scope, service };
        checkSavedDrafts(signal).catch((error: unknown) => reportRecoveryFailure(error, signal));
      }
    });

    return () => controller.abort();
  }, [scope, service]);

  function getNotice(isCovered: (objectId: string) => boolean) {
    const waiting = unknownReceipts.find(
      ({ pending: request }) =>
        request.service === service &&
        request.command.boardId === boardId &&
        !isCovered(request.command.objectId),
    );

    if (!waiting || !canEdit) {
      return undefined;
    }

    const retry = () => {
      run(waiting.pending, true).catch((error: unknown) =>
        publishUnknown(waiting.pending, errorMessage(error)),
      );
    };

    return { message: waiting.message, retry };
  }

  const draftAccess: BoardDraftAccess | undefined = vault.access
    ? { ...vault.access, receiptError, restore: restoreDraft, confirmReceipt: confirmDraftReceipt }
    : undefined;

  return { canWriteObject, handleObjectIntent, getNotice, draftAccess, stageDocumentDraft };
}
