import { createRoot } from 'react-dom/client';
import { createWorkbenchPreferencesService } from '../data/catalog/index.js';
import { createBoardServices, createLibraryServices } from './services.js';
import { createSuggestionService, type SuggestionService } from '../data/suggestions/index.js';
import {
  createBoardHistoryService,
  createWhiteboardEditService,
  createWhiteboardService,
} from '../data/whiteboard/index.js';
import type {
  BoardEditReceipt,
  WhiteboardDocumentContent,
  WhiteboardPayloadResult,
} from '../data/whiteboard/index.js';
import { createBoardDraftStorage, renderBrowserVectorExport } from '../platform/browser/index.js';
import { connectMcpApp, createMcpCommandId, observeMcpRoomEvents } from '../platform/mcp/index.js';
import { StudioApp, withMcpPayloadAssets } from './index.js';
import type { StudioAppProps } from './index.js';
import { resolveMcpPayloads, restoreMcpDocument } from './mcp-whiteboard-assets.js';

type Bridge = Awaited<ReturnType<typeof connectMcpApp>>;

function services(bridge: Bridge) {
  const { assets, postProtobuf } = bridge;
  const scene = createWhiteboardService(postProtobuf);
  const edits = createWhiteboardEditService(postProtobuf);
  const history = createBoardHistoryService(postProtobuf, undefined, renderBrowserVectorExport);
  const normalizeDocument = (value: WhiteboardDocumentContent) => restoreMcpDocument(value, assets);

  function resolvePayloads(payloads: readonly WhiteboardPayloadResult[], signal?: AbortSignal) {
    return resolveMcpPayloads(payloads, assets, signal);
  }

  async function resolveReceipt(
    receipt: BoardEditReceipt,
    signal?: AbortSignal,
  ): Promise<BoardEditReceipt> {
    if (receipt.kind === 'rejected') {
      return receipt;
    }

    return { ...receipt, payloads: await resolvePayloads(receipt.payloads, signal) };
  }

  function withReceipt<Command>(
    apply: (command: Command, signal?: AbortSignal) => Promise<BoardEditReceipt>,
  ) {
    return async (command: Command, signal?: AbortSignal) =>
      resolveReceipt(await apply(command, signal), signal);
  }

  const service: StudioAppProps['service'] = {
    ...withMcpPayloadAssets(scene, assets),
    async getScene(boardId, signal) {
      try {
        return await scene.getScene(boardId, signal);
      } catch (error) {
        if (!signal?.aborted) {
          bridge.handleBoardLoadFailure(boardId, error);
        }
        throw error;
      }
    },
  };
  const editService: StudioAppProps['editService'] = {
    uploadDocumentImage: edits.uploadDocumentImage,
    editGeometry: withReceipt(edits.editGeometry),
    async editContent(command, signal) {
      const { edit } = command;
      const stable =
        edit.kind === 'document'
          ? { ...command, edit: { ...edit, value: normalizeDocument(edit.value) } }
          : command;

      return resolveReceipt(await edits.editContent(stable, signal), signal);
    },
    reverseEdit: withReceipt(edits.reverseEdit),
    attachImage: withReceipt(edits.attachImage),
    attachVideo: withReceipt(edits.attachVideo),
    async getReceipt(boardId, commandId, signal) {
      const receipt = await edits.getReceipt(boardId, commandId, signal);
      return receipt && resolveReceipt(receipt, signal);
    },
  };
  const historyService: StudioAppProps['historyService'] = {
    ...history,
    async getVersionPayloads(boardId, revision, ids, signal) {
      return resolvePayloads(
        await history.getVersionPayloads(boardId, revision, ids, signal),
        signal,
      );
    },
    restoreVersion: withReceipt(history.restoreVersion.bind(history)),
    async getRestoreReceipt(boardId, commandId, signal) {
      const receipt = await history.getRestoreReceipt(boardId, commandId, signal);
      return receipt && resolveReceipt(receipt, signal);
    },
  };

  const review = createSuggestionService(postProtobuf, editService);
  const suggestions: SuggestionService = {
    ...review,
    async previewSuggestion(query, signal) {
      const result = await review.previewSuggestion(query, signal);
      if (result.kind !== 'preview') {
        return result;
      }

      const { frame } = result;
      const payloads = await resolvePayloads(frame.changes.payloads, signal);
      return { ...result, frame: { ...frame, changes: { ...frame.changes, payloads } } };
    },
    acceptSuggestion: withReceipt(review.acceptSuggestion.bind(review)),
  };

  const localDrafts = {
    actorId: 'mcp-owner',
    storage: createBoardDraftStorage(createMcpCommandId),
    normalizeDocument,
  };

  return { service, editService, historyService, suggestions, localDrafts };
}

async function mount(bridge: Bridge) {
  const { postProtobuf, navigation, preferences } = bridge;
  if (!(await preferences.initialize(createWorkbenchPreferencesService(postProtobuf)))) {
    return;
  }

  const events = { waitForEvents: observeMcpRoomEvents };

  root.render(
    <StudioApp
      {...services(bridge)}
      {...createLibraryServices(postProtobuf, bridge.postArchive, bridge.assets.readBoardAsset)}
      {...createBoardServices(postProtobuf, events, createMcpCommandId, 'snapshot')}
      downloadExport={bridge.downloadFile}
      readDocumentAsset={(boardId, source, signal) =>
        bridge.assets.readImage(boardId, source, signal)
      }
      createCommandId={createMcpCommandId}
      navigation={navigation}
      preferences={{ ...preferences, ...preferences.read() }}
      onViewContext={bridge.updateViewContext}
      onAttachReviewSource={bridge.attachReviewSource}
      attachHtmlDraft={bridge.attachHtmlDraft}
      attachWorkbookContext={bridge.attachWorkbookContext}
      attachDocumentContext={bridge.attachDocumentContext}
    />,
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('缺少白板面板挂载点。');
}

const root = createRoot(container);
root.render(
  <div className="studio-mcp-startup" role="status">
    <span className="studio-mcp-startup__spinner" aria-hidden="true" />
    <span className="studio-mcp-startup__label">正在连接鹿鸣工作台…</span>
  </div>,
);
connectMcpApp(() => root.unmount())
  .then(mount)
  .catch((error: unknown) => {
    const message = (error instanceof Error && error.message) || '鹿鸣面板连接失败。';
    root.render(
      <div className="studio-mcp-startup">
        <p className="studio-mcp-startup__error" role="alert">
          {message}
        </p>
      </div>,
    );
  });
