import { App, PostMessageTransport } from '@modelcontextprotocol/ext-apps';
import { OpenAIExtensions } from '@openai/mcp-extensions/app';
import { createMcpAssets } from './assets.js';
import { createViewPublisher, readLegacyMcpBoardView, type McpViewContext } from './context.js';
import { reportMcpWarning } from './diagnostics.js';
import { createMcpDownload } from './download.js';
import { createMcpNavigation } from './navigation.js';
import { createMcpPreferences } from './preferences.js';
import { decodeSession, isIdentifier, record, StudioMcpRequestError } from './protocol.js';
import type { HostExchange } from './protocol.js';
import { createMcpSessions } from './session.js';
import { createMcpTransport } from './transport.js';

interface ReviewSourceReference {
  readonly boardId: string;
  readonly feedbackThreadId: string;
  readonly comment: string;
  readonly excerpt?: string;
  readonly targetLabel?: string;
  readonly selectedTargets?: readonly {
    readonly objectId: string;
    readonly kind: string;
    readonly label: string;
  }[];
  readonly sourceId: string;
  readonly capturedBoardRevision: bigint;
  readonly targetsBoardRevision: bigint;
  readonly targets: readonly {
    readonly objectId: string;
    readonly kind: string;
    readonly geometryVersion: bigint;
    readonly payloadVersion?: bigint;
  }[];
}

const appToolName = 'studio_app_request';
const handshakeTimeout = 15_000;

export function createMcpCommandId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function createViewSync(
  viewId: string,
  transport: ReturnType<typeof createMcpTransport>,
  navigation: ReturnType<typeof createMcpNavigation>,
) {
  let sequence = 0;

  return createViewPublisher(async (state) => {
    const current = navigation.read();
    if (state && (current.kind !== 'whiteboard' || current.boardId !== state.boardId)) {
      return;
    }

    await transport.syncView({ viewId, sequence: ++sequence, state: state ?? undefined });
  });
}

function openingBoard(args: unknown) {
  const incoming = record(args);
  if (!incoming) {
    return { valid: false } as const;
  }

  const { boardId, projectId } = incoming;
  const validBoard = boardId === undefined || isIdentifier(boardId);
  const validProject = projectId === undefined || isIdentifier(projectId);
  if (validBoard && validProject) {
    return { valid: true, boardId, projectId } as const;
  }

  return { valid: false } as const;
}

function createDraftSender(app: App, extensions: OpenAIExtensions) {
  const message = extensions.message;
  if (!message || !app.getHostCapabilities()?.message?.text) {
    return undefined;
  }

  return async (title: string, text: string, signal: AbortSignal) => {
    signal.throwIfAborted();
    const response = await message.send(
      {
        role: 'user',
        content: [{ type: 'text', text, _meta: { 'openai/title': title } }],
        _meta: { 'openai/message': { target: 'active', send: false } },
      },
      { signal },
    );
    signal.throwIfAborted();
    if (response.isError) {
      throw new Error('宿主尚未确认已附加备注或指令，请检查对话输入框后重试。');
    }
  };
}

function createReviewAttachment(
  sendDraft: ReturnType<typeof createDraftSender>,
  navigation: ReturnType<typeof createMcpNavigation>,
  lifetime: AbortSignal,
) {
  if (!sendDraft) {
    return undefined;
  }

  return async (reference: ReviewSourceReference, attachSignal?: AbortSignal) => {
    const signal = attachSignal ? AbortSignal.any([lifetime, attachSignal]) : lifetime;
    signal.throwIfAborted();
    const { boardId, feedbackThreadId, sourceId, comment, excerpt, targetLabel, selectedTargets } =
      reference;
    const location = navigation.read();
    const sameBoard = location.kind === 'whiteboard' && location.boardId === boardId;
    const validReference = [boardId, feedbackThreadId, sourceId].every(isIdentifier);
    if (!sameBoard || !validReference) {
      throw new Error('请从当前白板附加具体备注。');
    }

    const text = [
      '鹿鸣白板备注',
      JSON.stringify({
        boardId,
        feedbackThreadId,
        sourceId,
        sourceRef: { kind: 'feedback', boardId, feedbackThreadId },
        read: { boardId, mode: 'context', feedbackId: feedbackThreadId },
        comment: comment.length > 3000 ? comment.slice(0, 2999) + '…' : comment,
        excerpt,
        targetLabel,
        selectedTargets: selectedTargets?.slice(0, 30),
        capturedBoardRevision: reference.capturedBoardRevision.toString(),
        targetsBoardRevision: reference.targetsBoardRevision.toString(),
        targets: reference.targets.map(({ objectId, kind, geometryVersion, payloadVersion }) => ({
          objectId,
          kind,
          geometryVersion: geometryVersion.toString(),
          payloadVersion: payloadVersion?.toString(),
        })),
      }),
      '以用户在当前对话中发送的任务为准。',
    ].join('\n');
    await sendDraft(
      targetLabel ? '白板备注 · ' + targetLabel.slice(0, 48) : '白板备注',
      text,
      signal,
    );
  };
}

function readAppIcon() {
  const src = document.querySelector('link[rel="icon"]')?.getAttribute('href');

  return src?.startsWith('data:image/png;base64,')
    ? { src, mimeType: 'image/png', sizes: ['64x64'] }
    : undefined;
}

export async function connectMcpApp(onClosed: () => void) {
  if (window.parent === window) {
    throw new Error('请从 Codex 对话面板打开鹿鸣。');
  }

  const icon = readAppIcon();
  const app = new App(
    {
      name: 'Luming Studio II',
      title: '鹿鸣 · Luming Studio II',
      version: '1.0.0',
      icons: icon ? [icon] : undefined,
    },
    {},
    { autoResize: false },
  );
  const extensions = new OpenAIExtensions(app);
  const controller = new AbortController();
  const { signal } = controller;
  const readOpeningId = () => app.getHostContext()?.toolInfo?.id;
  const navigation = createMcpNavigation(readOpeningId);
  const preferences = createMcpPreferences(signal);
  const call: HostExchange = (arguments_, signal) =>
    app.callServerTool({ name: appToolName, arguments: { ...arguments_ } }, { signal });
  const sessions = createMcpSessions({
    call,
    boardId() {
      const location = navigation.read();
      return location.kind === 'whiteboard' ? location.boardId : undefined;
    },
    lifetime: signal,
  });
  const transport = createMcpTransport({
    call,
    session: sessions.read,
    invalidateSession: sessions.invalidate,
    lifetime: signal,
  });
  const assets = createMcpAssets(transport.getAsset, signal);
  const publish = createViewSync(createMcpCommandId(), transport, navigation);
  let closing: Promise<void> | undefined;
  let ready = false;

  async function release() {
    await preferences.flush();
    controller.abort(new Error('白板面板已关闭。'));
    publish.close();
    assets.close();
    window.removeEventListener('pagehide', handlePageHide);
    await sessions.close();
    if (ready) {
      onClosed();
    }
  }

  function beginRelease() {
    closing ??= release();
    return closing;
  }

  async function close() {
    await beginRelease();
    await app.close();
  }

  function handlePageHide(event: PageTransitionEvent) {
    if (event.persisted) {
      return;
    }

    close().catch((error: unknown) => {
      reportMcpWarning('鹿鸣面板释放失败。', error);
    });
  }

  function route(boardId: string | undefined) {
    return navigation.applyHostLocation(boardId, readOpeningId());
  }

  app.addEventListener('toolinput', ({ arguments: args }) => {
    const opening = openingBoard(args);
    if (!signal.aborted && opening.valid) {
      route(opening.boardId);
    }
  });
  app.addEventListener('toolresult', (result) => {
    const value = record(result.structuredContent);
    const data = openingBoard(value?.data);
    const ignored = signal.aborted || result.isError === true || value?.ok !== true;
    if (ignored || !data.valid) {
      return;
    }

    navigation.receiveProject(data.projectId);
    route(data.boardId);
    const lease = decodeSession(result, data.boardId);
    if (lease) {
      sessions.accept(lease);
    }
  });
  app.addEventListener('hostcontextchanged', (context) => preferences.receive(context));
  app.onteardown = async () => {
    await beginRelease();

    return {};
  };
  window.addEventListener('pagehide', handlePageHide);
  try {
    await app.connect(new PostMessageTransport(window.parent, window.parent), {
      timeout: handshakeTimeout,
      signal,
    });
    signal.throwIfAborted();
  } catch (error) {
    if (!signal.aborted) {
      await close();
    }
    throw error;
  }

  preferences.receive(app.getHostContext());
  const restoredView = readLegacyMcpBoardView(extensions.modelContext?.getCurrent());
  if (restoredView) {
    navigation.restore(restoredView);
  }
  if (restoredView !== undefined && app.getHostCapabilities()?.updateModelContext) {
    app.updateModelContext({ content: [] }, { signal }).catch((error: unknown) => {
      if (!signal.aborted) {
        reportMcpWarning('无法清除先前自动附加的白板视图。', error);
      }
    });
  }
  ready = true;
  const sendDraft = createDraftSender(app, extensions);

  return {
    navigation,
    preferences,
    assets,
    postProtobuf: transport.postProtobuf,
    postArchive: transport.postArchive,
    downloadFile: createMcpDownload(app, signal),
    attachReviewSource: createReviewAttachment(sendDraft, navigation, signal),
    attachHtmlDraft:
      sendDraft &&
      (async (pageId: string, title: string, text: string) => {
        const location = navigation.read();
        if (location.kind !== 'html-page' || location.pageId !== pageId || !isIdentifier(pageId)) {
          throw new Error('请从当前 HTML 页面附加指令。');
        }

        await sendDraft(title.slice(0, 64), text, signal);
      }),
    attachWorkbookContext:
      sendDraft &&
      (async (workbookId: string, title: string, text: string) => {
        const location = navigation.read();
        if (
          location.kind !== 'workbook' ||
          location.workbookId !== workbookId ||
          !isIdentifier(workbookId)
        ) {
          throw new Error('请从当前工作簿附加选区上下文。');
        }

        await sendDraft(title.slice(0, 64), text, signal);
      }),
    attachDocumentContext:
      sendDraft &&
      (async (documentId: string, title: string, text: string) => {
        const location = navigation.read();
        if (
          location.kind !== 'document' ||
          location.documentId !== documentId ||
          !isIdentifier(documentId)
        ) {
          throw new Error('请从当前文档附加选区上下文。');
        }

        await sendDraft(title.slice(0, 64), text, signal);
      }),
    handleBoardLoadFailure(boardId: string, error: unknown) {
      const unavailable =
        error instanceof StudioMcpRequestError && (error.status === 403 || error.status === 404);

      if (unavailable && navigation.discardRestoredView(boardId)) {
        publish.update(null);
      }
    },
    updateViewContext: (context: McpViewContext | undefined) => {
      publish.update(context ?? null);
    },
    close,
  };
}
