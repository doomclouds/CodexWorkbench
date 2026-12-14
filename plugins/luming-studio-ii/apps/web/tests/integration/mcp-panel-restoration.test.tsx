import { act, type ComponentProps } from 'react';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import {
  BoardCatalogService,
  type WorkbenchPreferences,
} from '@codexworkbench/luming-studio-ii-contracts/catalog/service';
import { HtmlPageService } from '@codexworkbench/luming-studio-ii-contracts/html-pages/service';
import { WhiteboardService as wireService } from '@codexworkbench/luming-studio-ii-contracts/whiteboard/service';
import { WorkbookService } from '@codexworkbench/luming-studio-ii-contracts/workbooks/service';
import { expect, test } from 'vitest';
import { StudioApp, withMcpPayloadAssets } from '../../src/app/index.js';
import { createWorkbenchPreferencesService } from '../../src/data/catalog/index.js';
import { createHtmlPageService } from '../../src/data/html-pages/index.js';
import {
  createWhiteboardService,
  type WhiteboardObject,
  type WhiteboardService,
} from '../../src/data/whiteboard/index.js';
import { createWorkbookService } from '../../src/data/workbooks/index.js';
import { connectMcpApp, type McpViewContext } from '../../src/platform/mcp/index.js';
import { WhiteboardExportSurface } from '../../src/surfaces/whiteboard-export/index.js';
import { createControlFixture } from '../support/render-control.js';
import { createAppMock } from '../support/whiteboard-app-mock.js';

type Message = Readonly<Record<string, unknown>>;
type Bridge = Awaited<ReturnType<typeof connectMcpApp>>;

const boardId = 'restored-board';
const cardId = 'restored-card';
const camera = { x: 42, y: 66, zoom: 1.35 };
const returnCamera = { x: 11, y: -13, zoom: 0.75 };
const boardScenePath = '/luming.studio.v1.WhiteboardService/GetBoardScene';

const shape: WhiteboardObject = {
  id: cardId,
  kind: 'shape',
  label: '已选对象',
  geometry: { x: 40, y: 40, width: 160, height: 100, rotation: 0 },
  geometryVersion: 0n,
  locked: false,
  detail: { kind: 'shape', outline: 'rectangle' },
};

const service: WhiteboardService = {
  getScene: async (id) => ({
    boardId: id,
    revision: 0n,
    title: '恢复的白板',
    objects: [shape],
    canEdit: true,
  }),
  getPayloads: async () => [],
  moveObjects: async () => {
    throw new Error('Unexpected whiteboard mutation');
  },
  getReceipt: async () => undefined,
};

const catalog: ComponentProps<typeof StudioApp>['catalog'] = {
  listBoards: async () => ({ boards: [] }),
  createBoard: async () => {
    throw new Error('Unexpected board creation');
  },
  getReceipt: async () => undefined,
};

const savedView = {
  appId: 'luming-studio-ii',
  panelOpen: true,
  viewId: 'original-view',
  boardId,
  selectedIds: [cardId, 'missing-card', cardId],
  viewport: camera,
  focusedObjectId: cardId,
  returnViewport: returnCamera,
};

const capabilities = {
  updateModelContext: { structuredContent: {} },
  experimental: { 'openai/modelContext': {} },
};

function toolContext(id: string) {
  return { id, tool: { name: 'studio_open', inputSchema: { type: 'object' } } };
}

interface HostOptions {
  readonly deferAsset?: (resume: () => void) => void;
  readonly modelContext?: Message;
  readonly hostCapabilities?: Message;
  readonly availableDisplayModes?: readonly string[];
  readonly responseStatus?: number;
  readonly downloadError?: boolean | (() => boolean);
  readonly messageError?: boolean | (() => boolean);
  readonly postWorkbenchPreferences?: (input: Message) => Uint8Array | undefined;
  readonly respondToTool?: (input: Message) => Message | undefined;
}

function withHost({
  deferAsset,
  modelContext = { updateId: 'prior-state', structuredContent: savedView },
  hostCapabilities = capabilities,
  availableDisplayModes,
  responseStatus = 200,
  downloadError = false,
  messageError = false,
  postWorkbenchPreferences,
  respondToTool,
}: HostOptions = {}) {
  const recorder: Message[] = [];
  const modelContextUpdates: Message[] = [];
  const tools: Message[] = [];
  let initialize: Message | undefined;
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const host = iframe.contentWindow;
  if (!host) {
    throw new Error('Expected a host window');
  }

  function dispatch(message: Message) {
    window.dispatchEvent(
      new MessageEvent('message', { data: { jsonrpc: '2.0', ...message }, source: host }),
    );
  }

  function respond(request: Message, result: Message) {
    dispatch({ id: request.id, result });
  }

  host.postMessage = (request: Message) => {
    if (request.method === 'notifications/cancelled') {
      recorder.push(request);
      return;
    }
    if (request.method === 'ui/initialize') {
      initialize = request;
      respond(request, {
        protocolVersion: '2026-01-26',
        hostInfo: { name: 'Fixture', version: '1' },
        hostCapabilities,
        hostContext: {
          toolInfo: toolContext('original-call'),
          'openai/modelContext': modelContext,
          ...(availableDisplayModes ? { displayMode: 'inline', availableDisplayModes } : {}),
        },
      });

      return;
    }
    if (request.method === 'ui/request-display-mode') {
      recorder.push(request);
      respond(request, { mode: 'fullscreen' });

      return;
    }
    if (request.method === 'ui/update-model-context') {
      modelContextUpdates.push(request);
      respond(request, {});

      return;
    }
    if (request.method === 'ui/download-file') {
      recorder.push(request);
      const isError = typeof downloadError === 'function' ? downloadError() : downloadError;
      respond(request, { isError });

      return;
    }
    if (request.method === 'ui/message') {
      recorder.push(request);
      const isError = typeof messageError === 'function' ? messageError() : messageError;
      respond(request, { isError });

      return;
    }
    if (request.method === 'tools/call') {
      const params = request.params as { arguments: Message };
      tools.push(params.arguments);
      const payload = postWorkbenchPreferences?.(params.arguments);
      const result = {
        structuredContent: { ok: true },
        _meta:
          respondToTool?.(params.arguments) ??
          callMetadata(params.arguments.action, responseStatus, payload),
      };

      if (deferAsset && params.arguments.action === 'asset') {
        deferAsset(() => respond(request, result));
      } else {
        respond(request, result);
      }
    }
  };
  const parent = window.parent;
  window.parent = host;

  return {
    recorder,
    modelContextUpdates,
    tools,
    readInitialize: () => initialize,
    notify: (method: string, params: Message) => dispatch({ method, params }),
    dispose() {
      window.parent = parent;
      iframe.remove();
    },
  };
}

function callMetadata(action: unknown, status: number, payload?: Uint8Array) {
  if (action === 'connect') {
    return { session: { id: 'fixture-session', expiresAtMillis: Number.MAX_SAFE_INTEGER } };
  }
  if (action === 'request') {
    return {
      response: {
        status,
        size: payload?.length ?? 0,
        contentType: 'application/protobuf',
        ...(payload ? { body: btoa(String.fromCharCode(...payload)) } : {}),
      },
    };
  }

  return {};
}

async function withBridge(
  verify: (bridge: Bridge, host: ReturnType<typeof withHost>) => Promise<void>,
  options?: HostOptions,
) {
  const host = withHost(options);
  let bridge: Bridge | undefined;
  try {
    bridge = await connectMcpApp(() => undefined);
    await verify(bridge, host);
  } finally {
    await bridge?.close();
    host.dispose();
  }
}

function workbenchPreferencesFixture() {
  const { getWorkbenchPreferences: read, updateWorkbenchPreferences: update } =
    BoardCatalogService.method;
  let saved: Partial<WorkbenchPreferences> = {};

  return {
    modelContext: {},
    postWorkbenchPreferences(input: Message) {
      switch (input.method) {
        case read.name:
          return toBinary(read.output, create(read.output, { preferences: saved }));
        case update.name: {
          const bytes = Uint8Array.from(atob(String(input.body)), (value) => value.charCodeAt(0));
          const { changes } = fromBinary(update.input, bytes);
          saved = { ...saved, ...changes };
          return toBinary(update.output, create(update.output));
        }
      }
    },
    read: () => saved,
  };
}

async function renderWorkbench(bridge: Bridge, fixture: ReturnType<typeof createControlFixture>) {
  const { preferences } = bridge;
  await preferences.initialize(createWorkbenchPreferencesService(bridge.postProtobuf));
  await act(async () =>
    fixture.render(
      <StudioApp
        catalog={catalog}
        service={service}
        navigation={bridge.navigation}
        preferences={{ ...preferences.read(), ...preferences }}
        createCommandId={() => 'command'}
      />,
    ),
  );
}

function workbenchButton(fixture: ReturnType<typeof createControlFixture>, label: string) {
  const button = fixture.host.querySelector<HTMLButtonElement>(
    'button[aria-label="' + label + '"]',
  );

  if (!button) {
    throw new Error('Expected workbench control: ' + label);
  }

  return button;
}

test('restores the chosen workbench layout, theme and fixed scope in a new MCP panel', async () => {
  const savedPreferences = workbenchPreferencesFixture();
  await withBridge(async (bridge) => {
    const fixture = createControlFixture();
    try {
      await renderWorkbench(bridge, fixture);
      await act(async () => workbenchButton(fixture, '切换为卡片视图').click());
      await act(async () => workbenchButton(fixture, '切换为暗色主题').click());
      await act(async () => workbenchButton(fixture, '筛选作品').click());
      const pinned = Array.from(
        fixture.host.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]'),
      ).find((button) => button.textContent === '已固定');
      expect(pinned).toBeDefined();
      await act(async () => pinned?.click());
    } finally {
      fixture.dispose();
    }
  }, savedPreferences);
  expect(savedPreferences.read()).toMatchObject({
    layout: 'grid',
    theme: 'dark',
    pinnedOnly: true,
  });

  await withBridge(async (bridge, host) => {
    const fixture = createControlFixture();
    try {
      await renderWorkbench(bridge, fixture);
      expect(workbenchButton(fixture, '切换为列表视图')).toBeTruthy();
      expect(workbenchButton(fixture, '切换为明亮主题')).toBeTruthy();
      expect(fixture.host.querySelector('h1')?.textContent).toBe('已固定');
      await act(async () =>
        host.notify('ui/notifications/host-context-changed', { theme: 'light' }),
      );
      expect(workbenchButton(fixture, '切换为明亮主题')).toBeTruthy();
      expect(fixture.host.querySelector('[aria-label="搜索作品名称"]')).toBeNull();
    } finally {
      fixture.dispose();
    }
  }, savedPreferences);
});

test('retains the MCP transport across a browser page-cache round trip', async () => {
  await withBridge(async (bridge, host) => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await expect(bridge.postProtobuf(boardScenePath, new Uint8Array())).resolves.toEqual(
      new Uint8Array(),
    );
    expect(host.tools.some(({ action }) => action === 'close')).toBe(false);
  });
});

const archivedImageId = 'imported-photo';
const archivedAssetId = 'asset-photo';
const archivedImageLabel = '归档照片';
const archivedImagePath = '/studio-archive-assets/' + boardId + '/' + archivedAssetId;
const archivedTextId = 'archive-description';
const archivedText = '归档说明的正文';
const jpeg =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwC0AdJP/9k=';

const { getBoardScene, getObjectPayloads } = wireService.method;

function readPayloadRequest(input: Message) {
  const bytes = Uint8Array.from(atob(String(input.body)), (value) => value.charCodeAt(0));

  return fromBinary(getObjectPayloads.input, bytes);
}

function jpegResponse(input: Message) {
  if (input.action === 'asset') {
    return {
      response: { status: 200, size: atob(jpeg).length, contentType: 'image/jpeg', body: jpeg },
    };
  }
}

function archivedPhotoResponse(input: Message, bounded: boolean) {
  if (input.action === 'asset') {
    expect(input).toMatchObject({ boardId, assetId: archivedAssetId });

    return jpegResponse(input);
  }
  if (input.method === getBoardScene.name) {
    const scene = create(getBoardScene.output, {
      boundedPayloadRead: bounded,
      scene: {
        boardId,
        title: '导入的图片白板',
        access: { canEdit: false },
        boardRevision: 1n,
        objects: [
          {
            objectId: archivedImageId,
            kind: 'image',
            label: archivedImageLabel,
            geometry: { x: 40, y: 40, width: 160, height: 100 },
            geometryVersion: 0n,
            payloadVersion: 1n,
          },
          {
            objectId: archivedTextId,
            kind: 'text',
            label: '归档说明',
            geometry: { x: 260, y: 40, width: 160, height: 100 },
            geometryVersion: 0n,
            payloadVersion: 1n,
          },
        ],
      },
    });

    return callMetadata('request', 200, toBinary(getBoardScene.output, scene));
  }
  if (input.method === getObjectPayloads.name) {
    const { objectIds } = readPayloadRequest(input);
    const processed = bounded ? 1 : objectIds.length;
    const page = create(getObjectPayloads.output, {
      boardId,
      deferredObjectIds: objectIds.slice(processed),
      results: objectIds.slice(0, processed).map((objectId) => ({
        objectId,
        result: {
          case: 'payload' as const,
          value: {
            payloadVersion: 1n,
            body:
              objectId === archivedImageId
                ? { case: 'image' as const, value: { src: archivedImagePath } }
                : { case: 'text' as const, value: { text: archivedText } },
          },
        },
      })),
    });

    return callMetadata('request', 200, toBinary(getObjectPayloads.output, page));
  }
}

test.each([true, false])(
  'renders an archived JPEG when bounded payload reads are %s',
  async (bounded) => {
    const source = 'blob:https://studio.test/archived-photo';
    const blobs: Blob[] = [];
    const revoked: string[] = [];
    const OriginalUrl = window.URL;
    window.URL = class extends OriginalUrl {
      static createObjectURL(blob: Blob) {
        blobs.push(blob);

        return source;
      }
      static revokeObjectURL(url: string) {
        revoked.push(url);
      }
    };

    try {
      await withBridge(
        async (bridge, host) => {
          const app = createAppMock(
            withMcpPayloadAssets(createWhiteboardService(bridge.postProtobuf), bridge.assets),
          );
          const picture = () =>
            app.host.querySelector<HTMLImageElement>('img[alt="' + archivedImageLabel + '"]');

          try {
            await app.open(boardId, 'visit-one');
            expect(picture()?.src).toBe(source);
            expect(app.host.textContent).toContain(archivedText);
            const reads = host.tools
              .filter(({ method }) => method === getObjectPayloads.name)
              .map(readPayloadRequest);
            expect(reads.map(({ objectIds }) => objectIds)).toEqual(
              bounded
                ? [[archivedImageId, archivedTextId], [archivedTextId]]
                : [[archivedImageId, archivedTextId]],
            );
            expect(reads.map(({ maxPayloadJsonBytes }) => Boolean(maxPayloadJsonBytes))).toEqual(
              bounded ? [true, true] : [false],
            );
            expect(blobs).toHaveLength(1);
            expect(blobs[0]?.type).toBe('image/jpeg');
            expect(new Uint8Array(await blobs[0]!.arrayBuffer())).toEqual(
              Uint8Array.from(atob(jpeg), (value) => value.charCodeAt(0)),
            );

            await app.open(boardId, 'visit-two');
            const reopened = picture();
            expect(reopened?.src).toBe(source);
            expect(revoked).toEqual([]);
            expect(host.tools.filter(({ action }) => action === 'asset')).toHaveLength(1);

            await app.update(() => reopened!.dispatchEvent(new Event('error')));
            expect(picture()).toBeNull();
            expect(app.host.querySelector('[role="alert"]')?.textContent).toBe('媒体加载失败。');
          } finally {
            app.dispose();
          }
        },
        { respondToTool: (input) => archivedPhotoResponse(input, bounded) },
      );
      expect(revoked).toEqual([source]);
    } finally {
      window.URL = OriginalUrl;
    }
  },
);

test('releases archived media on leaving a board and fetches fresh URLs on return', async () => {
  const revoked: string[] = [];
  let created = 0;
  const OriginalUrl = window.URL;
  window.URL = class extends OriginalUrl {
    static createObjectURL() {
      return 'blob:https://studio.test/archived-' + ++created;
    }
    static revokeObjectURL(url: string) {
      revoked.push(url);
    }
  };

  try {
    await withBridge(
      async (bridge, host) => {
        const { assets, navigation, preferences } = bridge;
        const fixture = createControlFixture();
        const openBoard = async (name: string) => {
          await act(async () => {
            host.notify('ui/notifications/host-context-changed', { toolInfo: toolContext(name) });
            host.notify('ui/notifications/tool-input', { arguments: { boardId: name } });
          });
          expect(navigation.read()).toEqual({ kind: 'whiteboard', boardId: name });
        };

        try {
          navigation.write({ kind: 'whiteboard', boardId });
          await act(async () =>
            fixture.render(
              <StudioApp
                catalog={catalog}
                service={service}
                navigation={navigation}
                preferences={{ ...preferences.read(), ...preferences }}
                createCommandId={() => 'command'}
                releaseBoardAssets={assets.release}
              />,
            ),
          );
          const controller = new AbortController();
          const first = assets.resolve(archivedImagePath, controller.signal);
          const shared = assets.resolve(archivedImagePath);
          controller.abort();
          await expect(first).rejects.toMatchObject({ name: 'AbortError' });
          const url = await shared;
          expect(assets.restore(url)).toBe(archivedImagePath);
          await openBoard(boardId);
          expect(await assets.resolve(archivedImagePath)).toBe(url);
          expect(revoked).toEqual([]);
          await act(async () => workbenchButton(fixture, '返回 Luming Studio II').click());
          expect(navigation.read()).toEqual({ kind: 'workbench' });
          expect(revoked).toEqual([url]);
          expect(
            host.recorder.filter(({ method }) => method === 'notifications/cancelled'),
          ).toHaveLength(0);
          expect(assets.restore(url)).toBe(url);
          await openBoard('second-board');
          const other = await assets.resolve(archivedImagePath.replace(boardId, 'second-board'));
          await openBoard(boardId);
          expect(revoked).toEqual([url, other]);
          expect(await assets.resolve(archivedImagePath)).not.toBe(url);
          expect(host.tools.filter(({ action }) => action === 'asset')).toHaveLength(3);
        } finally {
          fixture.dispose();
        }
      },
      { respondToTool: jpegResponse },
    );
    expect(revoked).toHaveLength(3);
  } finally {
    window.URL = OriginalUrl;
  }
});

test('drops queued and late media on board release while an independent export can finish', async () => {
  const held: (() => void)[] = [];
  await withBridge(
    async ({ assets }, host) => {
      const pending = Promise.allSettled(
        Array.from({ length: 8 }, (_, i) => assets.resolve(archivedImagePath + i)),
      );
      await expect.poll(() => held.length).toBe(4);
      const exported = assets.readBoardAsset(boardId, archivedImagePath);
      await expect.poll(() => held.length).toBe(5);
      assets.release();
      held.forEach((respond) => respond());
      const settled = await pending;
      for (const result of settled) {
        expect(result).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } });
      }
      expect((await exported)?.content.length).toBe(atob(jpeg).length);
      expect(host.tools.filter(({ action }) => action === 'asset')).toHaveLength(5);
    },
    {
      deferAsset: (respond) => held.push(respond),
      respondToTool: jpegResponse,
    },
  );
});

test('closing the panel cancels an outstanding asset response and closes its session', async () => {
  const held: (() => void)[] = [];
  await withBridge(
    async (bridge, host) => {
      const pending = Promise.allSettled([bridge.assets.resolve(archivedImagePath)]);
      await expect.poll(() => held.length).toBe(1);
      await bridge.close();
      expect(host.tools.at(-1)?.action).toBe('close');
      expect((await pending)[0]?.status).toBe('rejected');
      held[0]?.();
    },
    { deferAsset: (respond) => held.push(respond), respondToTool: jpegResponse },
  );
});

test('advertises its bundled icon and leaves the initial display mode to the host', async () => {
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = 'data:image/png;base64,iVBORw0KGgo=';
  document.head.append(icon);

  try {
    await withBridge(
      async (bridge, host) => {
        expect(host.readInitialize()).toMatchObject({
          method: 'ui/initialize',
          params: {
            appInfo: {
              name: 'Luming Studio II',
              title: '鹿鸣 · Luming Studio II',
              icons: [{ src: icon.href, mimeType: 'image/png', sizes: ['64x64'] }],
            },
          },
        });
        expect(bridge.navigation.read()).toEqual({ kind: 'workbench' });
        expect(host.recorder.filter(({ method }) => method === 'ui/request-display-mode')).toEqual(
          [],
        );
      },
      { modelContext: {}, availableDisplayModes: ['inline', 'fullscreen'] },
    );
  } finally {
    icon.remove();
  }
});

test('restores the legacy board and camera before clearing the old attachment', async () => {
  await withBridge(
    async (bridge, host) => {
      expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId });
      expect(bridge.navigation.readBoardView()).toMatchObject({
        boardId,
        viewport: camera,
        focusedObjectId: cardId,
        returnViewport: returnCamera,
      });
      expect(host.recorder.filter(({ method }) => method === 'ui/request-display-mode')).toEqual(
        [],
      );
      expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);
    },
    { availableDisplayModes: ['inline', 'fullscreen'] },
  );
});

const downloadFile = {
  filename: '发布白板.svg',
  mimeType: 'image/svg+xml' as const,
  content: new TextEncoder().encode('<svg/>'),
};

const feedbackReference = {
  boardId,
  feedbackThreadId: 'notation-1',
  sourceId: 'source-1',
  comment: '把节点移到标题下方',
  excerpt: '节点原文',
  targetLabel: '图形 A',
  selectedTargets: [{ objectId: cardId, kind: 'shape', label: '图形 A' }],
  capturedBoardRevision: 2n,
  targetsBoardRevision: 5n,
  targets: [{ objectId: cardId, kind: 'shape', geometryVersion: 3n, payloadVersion: 4n }],
};

const draftCapabilities = {
  ...capabilities,
  message: { text: {} },
  experimental: { ...capabilities.experimental, 'openai/message': {} },
};

test('attaches only the chosen note as an unsent draft in the active Codex conversation', async () => {
  await withBridge(
    async (bridge, host) => {
      const attach = bridge.attachReviewSource;
      if (!attach) {
        throw new Error('The Studio panel did not detect the draft capability.');
      }

      expect(host.recorder).toHaveLength(0);
      const contextUpdates = host.modelContextUpdates.length;
      await attach(feedbackReference);
      expect(host.modelContextUpdates).toHaveLength(contextUpdates);

      const context = {
        boardId,
        feedbackThreadId: feedbackReference.feedbackThreadId,
        sourceId: feedbackReference.sourceId,
        sourceRef: {
          kind: 'feedback',
          boardId,
          feedbackThreadId: feedbackReference.feedbackThreadId,
        },
        read: { boardId, mode: 'context', feedbackId: feedbackReference.feedbackThreadId },
        comment: feedbackReference.comment,
        excerpt: feedbackReference.excerpt,
        targetLabel: feedbackReference.targetLabel,
        selectedTargets: feedbackReference.selectedTargets,
        capturedBoardRevision: '2',
        targetsBoardRevision: '5',
        targets: [{ objectId: cardId, kind: 'shape', geometryVersion: '3', payloadVersion: '4' }],
      };
      expect(host.recorder).toMatchObject([
        {
          method: 'ui/message',
          params: {
            role: 'user',
            _meta: { 'openai/message': { target: 'active', send: false } },
            content: [
              {
                type: 'text',
                text: [
                  '鹿鸣白板备注',
                  JSON.stringify(context),
                  '以用户在当前对话中发送的任务为准。',
                ].join('\n'),
                _meta: { 'openai/title': '白板备注 · 图形 A' },
              },
            ],
          },
        },
      ]);
    },
    { hostCapabilities: draftCapabilities },
  );
});

test('HTML drafts require the active page and never send a message or publish view context', async () => {
  await withBridge(
    async (bridge, host) => {
      const attach = bridge.attachHtmlDraft;
      if (!attach) {
        throw new Error('Expected the draft capability.');
      }

      const contextUpdates = host.modelContextUpdates.length;
      bridge.navigation.write({ kind: 'html-page', pageId: 'page-a' });
      await expect(attach('page-b', '原型', '修改')).rejects.toThrow('当前 HTML');
      expect(host.recorder).toHaveLength(0);
      await attach('page-a', '原型', '修改');
      expect(host.modelContextUpdates).toHaveLength(contextUpdates);
      expect(host.recorder).toMatchObject([
        {
          method: 'ui/message',
          params: {
            _meta: { 'openai/message': { target: 'active', send: false } },
            content: [{ type: 'text', text: '修改' }],
          },
        },
      ]);
    },
    { hostCapabilities: draftCapabilities },
  );
});

test('workbook context requires the active workbook ID even when titles match', async () => {
  await withBridge(async (bridge) => {
    expect(bridge.attachWorkbookContext).toBeUndefined();
    expect(bridge.attachHtmlDraft).toBeUndefined();
  });

  await withBridge(
    async (bridge, host) => {
      const attach = bridge.attachWorkbookContext;
      if (!attach) {
        throw new Error('Expected the draft capability.');
      }

      const title = '项目收支明细';
      const text = JSON.stringify({ workbookId: ledgerId, title, addresses: ['D3'] });
      bridge.navigation.write({ kind: 'workbook', workbookId: ledgerId });
      await expect(attach('same-title-other-workbook', title, text)).rejects.toThrow('当前工作簿');
      expect(host.recorder).toHaveLength(0);

      await attach(ledgerId, title, text);
      expect(host.modelContextUpdates).toHaveLength(0);
      expect(readDraftContext(host.recorder[0])).toEqual(JSON.parse(text) as unknown);
    },
    { hostCapabilities: draftCapabilities, modelContext: {} },
  );
});

const ledgerId = 'workbook-ledger';
const sheetId = 'ledger-detail';
const ledgerRevision = 4n;
const workbookRequest = '把验收尾款改成 2,500 元，并核对期末余额。';

function workbookSelectionReply(input: Message) {
  const { getWorkbook, readWorkbookRange } = WorkbookService.method;
  const columns = ['摘要', '类别', '支出', '收入', '余额'].map((name, index) => ({
    name,
    columnId: 'column-' + String(index),
  }));
  const rows = [8000, 2000].map((number, index) => ({
    rowId: 'receipt-' + String(index),
    values: [
      ...columns.slice(0, 3).map(() => ({})),
      { value: { case: 'number' as const, value: number } },
      {},
    ],
  }));

  if (input.method === getWorkbook.name) {
    const response = create(getWorkbook.output, {
      workbook: {
        workbookId: ledgerId,
        revision: ledgerRevision,
        title: '项目收支明细',
        sheets: [{ sheetId, name: '明细', columns, rowCount: rows.length }],
      },
    });

    return callMetadata('request', 200, toBinary(getWorkbook.output, response));
  }
  if (input.method === readWorkbookRange.name) {
    const response = create(readWorkbookRange.output, {
      sheetId,
      revision: ledgerRevision,
      totalRows: rows.length,
      columns,
      rows,
    });

    return callMetadata('request', 200, toBinary(readWorkbookRange.output, response));
  }
}

function setFieldValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype =
    field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;

  return act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
    field.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
  });
}

async function selectWorkbookAddress(host: HTMLElement, address: string) {
  const name = host.querySelector<HTMLInputElement>('[aria-label="名称框"]');
  if (!name) {
    throw new Error('Expected the workbook address field.');
  }

  await setFieldValue(name, address);
  await act(async () => {
    name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

function findDialog(name: string) {
  return Array.from(document.querySelectorAll<HTMLElement>('dialog,[role="dialog"]')).find(
    (element) => {
      const label = element.getAttribute('aria-labelledby');
      return (
        element.getAttribute('aria-label') === name ||
        (label && document.getElementById(label)?.textContent === name)
      );
    },
  );
}

function dialog(name: string) {
  const result = findDialog(name);
  if (!result) {
    throw new Error('Expected dialog: ' + name);
  }

  return result;
}

function exactButton(scope: HTMLElement, label: string) {
  const button = Array.from(scope.querySelectorAll('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label,
  );

  if (!button) {
    throw new Error('Expected control: ' + label);
  }

  return button;
}

function clickControl(scope: HTMLElement, label: string) {
  return act(async () => exactButton(scope, label).click());
}

function exactTextarea(scope: HTMLElement, label: string) {
  const field = Array.from(scope.querySelectorAll('textarea')).find(
    (item) =>
      item.getAttribute('aria-label') === label ||
      Array.from(item.labels ?? []).some((itemLabel) => itemLabel.textContent?.trim() === label),
  );

  if (!field) {
    throw new Error('Expected input: ' + label);
  }

  return field;
}

function readDraftContext(request: Message | undefined): unknown {
  if (!request) {
    throw new Error('Expected a Codex draft request.');
  }

  expect(request).toMatchObject({
    method: 'ui/message',
    params: {
      role: 'user',
      _meta: { 'openai/message': { target: 'active', send: false } },
      content: [{ type: 'text', text: expect.any(String) }],
    },
  });
  const { content } = request.params as { content: { text: string }[] };
  const json = content[0]?.text.split('\n').find((line) => line.startsWith('{'));
  expect(json).toBeDefined();

  return JSON.parse(json ?? 'null') as unknown;
}

function noDocumentWrites(host: ReturnType<typeof withHost>, service: string, reads: string[]) {
  const methods = host.tools
    .filter((input) => input.service === service && input.action === 'request')
    .map((input) => input.method);
  expect(methods.length).toBeGreaterThan(0);
  expect(methods.every((method) => typeof method === 'string' && reads.includes(method))).toBe(
    true,
  );
}

test.each([
  { label: '单格直接附加', address: 'D3', supported: true, rejectFirst: false },
  {
    label: '框选直接附加，拒绝后保留指令重试',
    address: 'D2:E3',
    supported: true,
    rejectFirst: true,
  },
  { label: '宿主没有草稿能力时保留指令', address: 'D3', supported: false, rejectFirst: false },
])('表格选区 · $label', async ({ address, supported, rejectFirst }) => {
  let rejectAttachment = rejectFirst;
  await withBridge(
    async (bridge, host) => {
      const fixture = createControlFixture();
      try {
        bridge.navigation.write({ kind: 'workbook', workbookId: ledgerId });
        const preferences = bridge.preferences;
        const workbooks = createWorkbookService(bridge.postProtobuf);
        await import('../../src/pages/workbook/index.js');
        await act(async () => {
          fixture.render(
            <StudioApp
              catalog={catalog}
              service={service}
              workbooks={workbooks}
              navigation={bridge.navigation}
              preferences={{ ...preferences.read(), ...preferences }}
              createCommandId={() => 'workbook-context'}
              attachWorkbookContext={bridge.attachWorkbookContext}
            />,
          );
        });
        await expect.poll(() => fixture.host.textContent).toContain('项目收支明细');
        await clickControl(fixture.host, '选取上下文');
        await selectWorkbookAddress(fixture.host, address);
        const bubble = dialog('附加表格上下文');
        expect(bubble.textContent).toContain(address);
        const field = exactTextarea(bubble, '修改指令');
        const submit = '附加到草稿';
        expect(exactButton(bubble, submit).disabled).toBe(true);

        if (!supported) {
          expect(bubble.querySelector('[role="status"]')?.textContent).toBe(
            '请在 Codex 中打开这个工作簿，再附加所选上下文。',
          );
          expect(field.disabled).toBe(false);
          await setFieldValue(field, workbookRequest);
          expect(exactButton(bubble, submit).disabled).toBe(true);
          await clickControl(bubble, submit);
          expect(host.recorder).toHaveLength(0);
          expect(dialog('附加表格上下文')).toBe(bubble);
          expect(field.value).toBe(workbookRequest);
          await clickControl(bubble, '取消');
          expect(findDialog('附加表格上下文')).toBeUndefined();
          noDocumentWrites(host, 'luming.studio.v1.WorkbookService', [
            'GetWorkbook',
            'ReadWorkbookRange',
          ]);
          expect(host.modelContextUpdates).toHaveLength(0);
          return;
        }

        await setFieldValue(field, '   ');
        expect(exactButton(bubble, submit).disabled).toBe(true);
        expect(host.recorder).toHaveLength(0);
        await setFieldValue(field, workbookRequest);
        await clickControl(bubble, submit);
        expect(host.recorder).toHaveLength(1);
        const source = readDraftContext(host.recorder[0]);
        expect(source).toMatchObject({
          workbookId: ledgerId,
          title: '项目收支明细',
          sheetId,
          sheetName: '明细',
          revision: String(ledgerRevision),
          addresses: [address],
          text: workbookRequest,
          read: {
            action: 'range',
            workbookId: ledgerId,
            sheetId,
            revision: String(ledgerRevision),
            address,
          },
        });
        expect(source).not.toHaveProperty('noteId');
        expect(source).not.toHaveProperty('ranges');
        expect(JSON.stringify((source as Message).preview)).toContain('2000');

        if (rejectFirst) {
          expect(dialog('附加表格上下文')).toBe(bubble);
          expect(field.value).toBe(workbookRequest);
          expect(bubble.querySelector('[role="alert"]')?.textContent).toContain('尚未确认');
          rejectAttachment = false;
          await clickControl(bubble, submit);
          expect(host.recorder).toHaveLength(2);
          expect(readDraftContext(host.recorder[1])).toEqual(source);
        }

        expect(findDialog('附加表格上下文')).toBeUndefined();
        expect(host.modelContextUpdates).toHaveLength(0);
        noDocumentWrites(host, 'luming.studio.v1.WorkbookService', [
          'GetWorkbook',
          'ReadWorkbookRange',
        ]);
      } finally {
        fixture.dispose();
      }
    },
    {
      modelContext: {},
      hostCapabilities: supported ? draftCapabilities : capabilities,
      respondToTool: workbookSelectionReply,
      messageError: () => rejectAttachment,
    },
  );
});

const prototypeId = 'checkout-prototype';
const prototypeTitle = '结算页原型';
const prototypeRevision = 7n;
const htmlRequest = '把结算按钮改成「确认付款」，保留提示文字。';

function htmlSelectionReply(input: Message) {
  const { getHtmlPage } = HtmlPageService.method;
  if (input.method !== getHtmlPage.name) {
    return undefined;
  }

  const response = create(getHtmlPage.output, {
    page: {
      entry: {
        pageId: prototypeId,
        title: prototypeTitle,
        entryVersion: 1n,
        updatedAtMillis: 27n,
        headRevision: prototypeRevision,
        canManage: true,
      },
      revision: prototypeRevision,
      source: '<main><button data-studio-id="checkout">完成结算</button></main>',
    },
  });

  return callMetadata('request', 200, toBinary(getHtmlPage.output, response));
}

const checkoutTarget = {
  tag: 'button',
  nodeId: 'checkout',
  selector: '[data-studio-id="checkout"]',
  excerpt: '完成结算',
};

function emulatePreviewLocation(scope: HTMLElement) {
  const preview = scope.querySelector<HTMLIFrameElement>(
    'iframe[title="HTML 页面预览"]',
  )?.contentWindow;

  if (!preview) {
    throw new Error('Expected HTML preview window.');
  }

  preview.postMessage = (
    message: Message,
    _origin?: string | WindowPostMessageOptions,
    transfer?: Transferable[],
  ) => {
    if (message.type === 'studio-locate') {
      const reply = transfer?.[0] as MessagePort | undefined;
      reply?.postMessage({
        targets: [{ ...checkoutTarget, rect: { x: 0.1, y: 0.2, width: 0.2, height: 0.1 } }],
        viewportWidth: 960,
        viewportHeight: 600,
        scroll: { x: 0, y: 80 },
      });
    }
  };
}

test('HTML 选区直接附加指定保存版，宿主拒绝后可重试', async () => {
  let rejectAttachment = true;
  await withBridge(
    async (bridge, host) => {
      const fixture = createControlFixture();
      try {
        bridge.navigation.write({ kind: 'html-page', pageId: prototypeId });
        const preferences = bridge.preferences;
        const htmlPages = createHtmlPageService(bridge.postProtobuf);
        await import('../../src/pages/html-page/index.js');
        await act(async () => {
          fixture.render(
            <StudioApp
              catalog={catalog}
              service={service}
              htmlPages={htmlPages}
              navigation={bridge.navigation}
              preferences={{ ...preferences.read(), ...preferences }}
              createCommandId={() => 'html-context'}
              attachHtmlDraft={bridge.attachHtmlDraft}
            />,
          );
        });
        await expect.poll(() => fixture.host.textContent).toContain(prototypeTitle);
        emulatePreviewLocation(fixture.host);
        await clickControl(fixture.host, '选择内容');
        const choose = fixture.host.querySelector(
          '[aria-label="点击或拖动框选内容，按 Enter 选择整个画面"]',
        );
        expect(choose).not.toBeNull();
        await act(async () =>
          choose?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
        );
        await expect.poll(() => findDialog('附加页面内容')).toBeDefined();
        const bubble = dialog('附加页面内容');
        expect(bubble.textContent).toContain(checkoutTarget.excerpt);
        const field = exactTextarea(bubble, '修改要求');
        const submit = '附加到草稿';
        expect(exactButton(bubble, submit).disabled).toBe(true);
        await setFieldValue(field, '   ');
        expect(exactButton(bubble, submit).disabled).toBe(true);
        expect(host.recorder).toHaveLength(0);

        await setFieldValue(field, htmlRequest);
        await clickControl(bubble, submit);
        expect(host.recorder).toHaveLength(1);
        const source = readDraftContext(host.recorder[0]);
        expect(source).toMatchObject({
          pageId: prototypeId,
          title: prototypeTitle,
          revision: String(prototypeRevision),
          text: htmlRequest,
          area: { x: 0, y: 0, width: 1, height: 1 },
          viewport: { width: 960, height: 600 },
          scroll: { x: 0, y: 80 },
          targets: [checkoutTarget],
          read: { action: 'source', pageId: prototypeId, revision: String(prototypeRevision) },
        });
        expect(source).not.toHaveProperty('noteId');
        expect(dialog('附加页面内容')).toBe(bubble);
        expect(field.value).toBe(htmlRequest);
        expect(bubble.textContent).toContain('尚未确认');

        rejectAttachment = false;
        await clickControl(bubble, submit);
        expect(host.recorder).toHaveLength(2);
        expect(readDraftContext(host.recorder[1])).toEqual(source);
        expect(findDialog('附加页面内容')).toBeUndefined();
        expect(host.modelContextUpdates).toHaveLength(0);
        noDocumentWrites(host, 'luming.studio.v1.HtmlPageService', ['GetHtmlPage']);
      } finally {
        fixture.dispose();
      }
    },
    {
      modelContext: {},
      hostCapabilities: draftCapabilities,
      respondToTool: htmlSelectionReply,
      messageError: () => rejectAttachment,
    },
  );
});

test('requires the draft capability and rejects a stale board, aborted action or failed host acknowledgement', async () => {
  await withBridge(async (bridge, host) => {
    expect(bridge.attachReviewSource).toBeUndefined();
    expect(host.recorder).toHaveLength(0);
  });

  await withBridge(
    async (bridge, host) => {
      const attach = bridge.attachReviewSource;
      if (!attach) {
        throw new Error('The Studio panel did not detect the draft capability.');
      }

      await expect(attach({ ...feedbackReference, boardId: 'another-board' })).rejects.toThrow(
        '请从当前白板附加具体备注',
      );
      await expect(
        attach(feedbackReference, AbortSignal.abort(new Error('备注窗口已关闭'))),
      ).rejects.toThrow('备注窗口已关闭');
      expect(host.recorder).toHaveLength(0);
      await expect(attach(feedbackReference)).rejects.toThrow('宿主尚未确认已附加备注');
      expect(host.recorder[0]?.method).toBe('ui/message');
    },
    { hostCapabilities: draftCapabilities, messageError: true },
  );
});

test('hands board bytes to the declared host download capability and reports acceptance', async () => {
  await withBridge(
    async (bridge, host) => {
      const mark = await bridge.downloadFile(downloadFile);

      expect(host.recorder.at(-1)).toMatchObject({
        method: 'ui/download-file',
        params: {
          contents: [
            {
              type: 'resource',
              resource: {
                uri: 'file:///' + encodeURIComponent(downloadFile.filename),
                mimeType: downloadFile.mimeType,
                blob: 'PHN2Zy8+',
              },
            },
          ],
        },
      });
      expect(mark).toEqual({
        kind: 'requested',
        message: '宿主已接受下载「发布白板.svg」。请留意宿主的下载提示。',
      });
    },
    { hostCapabilities: { ...capabilities, downloadFile: {} } },
  );
});

test('reports unavailable host downloads and propagates a cancelled or rejected request', async () => {
  await withBridge(async (bridge, host) => {
    expect(bridge.downloadFile.confirmation).toBeUndefined();
    await expect(bridge.downloadFile(downloadFile)).resolves.toMatchObject({ kind: 'unavailable' });
    expect(host.recorder).toHaveLength(0);
  });

  await withBridge(
    async (bridge) => {
      await expect(bridge.downloadFile(downloadFile)).rejects.toThrow('宿主未完成下载');
    },
    { hostCapabilities: { ...capabilities, downloadFile: {} }, downloadError: true },
  );
});

test('uses only the host confirmation and retries the same prepared bytes after cancellation', async () => {
  let cancelled = true;
  await withBridge(
    async (bridge, host) => {
      expect(bridge.downloadFile.confirmation).toBe('host');
      const fixture = createControlFixture();
      let preparations = 0;
      try {
        fixture.render(
          <WhiteboardExportSurface
            anchor={null}
            inline
            context={{ boardId, title: '发布白板', revision: 0n, selectedIds: [] }}
            exportBoard={async () => {
              preparations += 1;
              return { kind: 'file', file: { ...downloadFile, revision: 0n } };
            }}
            download={bridge.downloadFile}
            onRequestClose={() => undefined}
          />,
        );
        const svg = fixture.host.querySelector<HTMLButtonElement>('button[aria-label="SVG 图片"]');
        if (!svg) {
          throw new Error('Expected the SVG export action.');
        }

        await act(async () => {
          svg.click();
          svg.click();
        });
        expect(fixture.host.querySelector('dialog')).toBeNull();
        expect(preparations).toBe(1);
        expect(host.recorder).toHaveLength(1);
        expect(host.recorder[0]?.method).toBe('ui/download-file');
        expect(fixture.host.textContent).toContain('宿主未完成下载');
        expect(fixture.host.textContent).not.toContain('已发起下载');

        const retry = [...fixture.host.querySelectorAll('button')].find(
          (button) => button.textContent === '重试下载',
        );

        if (!retry) {
          throw new Error('The export did not offer a download retry.');
        }

        cancelled = false;
        await act(async () => {
          retry.click();
          retry.click();
        });
        expect(preparations).toBe(1);
        expect(host.recorder).toHaveLength(2);
        expect(host.recorder[1]?.params).toEqual(host.recorder[0]?.params);
        expect(fixture.host.querySelector('dialog')).toBeNull();
        expect(fixture.host.textContent).not.toContain('宿主未完成下载');
      } finally {
        fixture.dispose();
      }
    },
    { hostCapabilities: { ...capabilities, downloadFile: {} }, downloadError: () => cancelled },
  );
});

test('does not request a host confirmation for an empty download', async () => {
  await withBridge(
    async (bridge, host) => {
      await expect(
        bridge.downloadFile({ ...downloadFile, content: new Uint8Array() }),
      ).rejects.toThrow('导出文件为空');
      expect(host.recorder).toHaveLength(0);
    },
    { hostCapabilities: { ...capabilities, downloadFile: {} } },
  );
});

test('restores a permitted board, current selection, camera and object focus after reattachment', async () => {
  await withBridge(async (bridge, host) => {
    expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId });
    host.notify('ui/notifications/tool-input', { arguments: { boardId: 'originally-opened' } });
    expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId });
    expect(host.recorder).toHaveLength(0);

    const fixture = createControlFixture();
    const views: McpViewContext[] = [];
    const handleViewContext: NonNullable<ComponentProps<typeof StudioApp>['onViewContext']> = (
      view,
    ) => {
      bridge.updateViewContext(view);
      if (view) {
        views.push(view);
      }
    };

    try {
      await act(async () =>
        fixture.render(
          <StudioApp
            catalog={catalog}
            service={service}
            navigation={bridge.navigation}
            preferences={{ ...bridge.preferences.read(), ...bridge.preferences }}
            createCommandId={() => 'command'}
            onViewContext={handleViewContext}
          />,
        ),
      );
      expect(fixture.host.querySelector('[data-canvas-root]')?.getAttribute('aria-label')).toBe(
        '恢复的白板',
      );
      expect(views.at(-1)).toMatchObject({
        boardId,
        selectedIds: [cardId],
        viewport: camera,
        focusedObjectId: cardId,
        returnViewport: returnCamera,
      });
      await expect
        .poll(() => host.tools.find(({ action }) => action === 'view'))
        .toMatchObject({
          viewId: expect.stringMatching(/^[a-f0-9]{32}$/u),
          state: {
            boardId,
            selectedIds: [cardId],
            viewport: camera,
            focusedObjectId: cardId,
            returnViewport: returnCamera,
          },
        });
      expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);

      const exit = fixture.host.querySelector<HTMLButtonElement>('[aria-label="退出全屏观看"]');
      expect(exit).not.toBeNull();
      await act(async () => exit?.click());
      await expect
        .poll(() => views.at(-1))
        .toMatchObject({
          boardId,
          selectedIds: [cardId],
          viewport: returnCamera,
          focusedObjectId: undefined,
        });

      host.notify('ui/notifications/host-context-changed', {
        toolInfo: toolContext('second-call'),
      });
      await act(async () =>
        host.notify('ui/notifications/tool-input', { arguments: { boardId: 'new-board' } }),
      );
      expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId: 'new-board' });
      expect(bridge.navigation.readBoardView()).toBeUndefined();
    } finally {
      fixture.dispose();
    }
  });
});

test('keeps the mounted board and viewport when a returning tab receives an empty opening replay', async () => {
  await withBridge(async (bridge, host) => {
    const fixture = createControlFixture();
    const sceneReads: string[] = [];
    const trackScene: WhiteboardService = {
      ...service,
      getScene(id) {
        sceneReads.push(id);
        return service.getScene(id);
      },
    };
    const views: McpViewContext[] = [];
    try {
      await act(async () =>
        fixture.render(
          <StudioApp
            catalog={catalog}
            service={trackScene}
            navigation={bridge.navigation}
            preferences={{ ...bridge.preferences.read(), ...bridge.preferences }}
            createCommandId={() => 'command'}
            onViewContext={(view) => {
              if (view) {
                views.push(view);
              }
            }}
          />,
        ),
      );
      const canvas = fixture.host.querySelector('[data-canvas-root]');
      const expectSameView = () => {
        expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId });
        expect(fixture.host.querySelector('[data-canvas-root]')).toBe(canvas);
        expect(fixture.host.textContent).not.toContain('正在打开白板');
        expect(sceneReads).toEqual([boardId]);
        expect(views.at(-1)?.viewport).toEqual(camera);
      };
      expect(canvas).not.toBeNull();
      await act(async () => {
        host.notify('ui/notifications/host-context-changed', {
          toolInfo: toolContext('resumed-call'),
        });
        host.notify('ui/notifications/tool-input', { arguments: {} });
      });
      expectSameView();

      await act(async () =>
        host.notify('ui/notifications/tool-result', {
          content: [],
          structuredContent: { ok: true, data: {} },
        }),
      );
      expectSameView();

      await act(async () =>
        host.notify('ui/notifications/tool-input', { arguments: { boardId: 'new-board' } }),
      );
      expect(bridge.navigation.read()).toEqual({ kind: 'whiteboard', boardId: 'new-board' });
      expect(sceneReads).toEqual([boardId, 'new-board']);
    } finally {
      fixture.dispose();
    }
  });
});

test('the workbench follows the explicit opening project without publishing chat context', async () => {
  await withBridge(
    async (bridge, host) => {
      expect(bridge.navigation.readCurrentProjectId()).toBeUndefined();
      for (const projectId of ['merchant', 'operations', undefined]) {
        await act(async () =>
          host.notify('ui/notifications/tool-result', {
            content: [],
            structuredContent: { ok: true, data: { projectId } },
          }),
        );
        expect(bridge.navigation.readCurrentProjectId()).toBe(projectId);
      }
      expect(host.modelContextUpdates).toEqual([]);
    },
    { modelContext: {} },
  );
});

test('opening Studio and switching boards never adds context to a fresh chat draft', async () => {
  await withBridge(
    async (bridge, host) => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 200);
      });
      expect(host.recorder).toEqual([]);
      expect(host.modelContextUpdates).toEqual([]);

      host.notify('ui/notifications/tool-input', { arguments: { boardId } });
      bridge.updateViewContext({ boardId, selectedIds: [cardId], viewport: camera });
      await expect
        .poll(() => host.tools.at(-1))
        .toMatchObject({ action: 'view', state: { boardId } });

      bridge.navigation.write({ kind: 'workbench' });
      bridge.updateViewContext(undefined);
      await expect.poll(() => host.tools.at(-1)).toMatchObject({ action: 'view', sequence: 2 });
      expect(host.tools.at(-1)?.state).toBeUndefined();
      expect(host.recorder).toEqual([]);
      expect(host.modelContextUpdates).toEqual([]);
    },
    { modelContext: {} },
  );
});

test('clears the legacy workbench attachment without adding a replacement', async () => {
  await withBridge(
    async (bridge, host) => {
      expect(bridge.navigation.read()).toEqual({ kind: 'workbench' });
      expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);
      expect(host.recorder).toEqual([]);
    },
    {
      modelContext: { updateId: 'prior-state', structuredContent: { ...savedView, boardId: null } },
    },
  );
});

const extraContext = { type: 'text', text: '额外的用户内容' };

test.each([
  { structuredContent: savedView, content: [extraContext] },
  { content: [{ type: 'text', text: JSON.stringify(savedView) }, extraContext] },
])('preserves additional content accompanying a legacy view', async (modelContext) => {
  await withBridge(
    async (bridge, host) => {
      expect(bridge.navigation.read()).toEqual({ kind: 'workbench' });
      expect(host.modelContextUpdates).toEqual([]);
      expect(host.recorder).toEqual([]);
    },
    { modelContext: { updateId: 'prior-state', ...modelContext } },
  );
});

test('publishes the current canvas through its panel lease and clears it on returning to workbench', async () => {
  await withBridge(async (bridge, host) => {
    const original = { boardId, selectedIds: [cardId], viewport: camera, focusedObjectId: cardId };
    bridge.updateViewContext(original);
    await expect
      .poll(() => host.tools.find(({ action }) => action === 'view'))
      .toMatchObject({
        action: 'view',
        sessionId: 'fixture-session',
        viewId: expect.stringMatching(/^[a-f0-9]{32}$/u),
        sequence: 1,
        state: { ...original, selectedCount: 1 },
      });
    const sent = host.tools.find(({ action }) => action === 'view');
    expect(sent?.viewId).not.toBe(savedView.viewId);

    bridge.navigation.write({ kind: 'workbench' });
    bridge.updateViewContext(undefined);
    await expect
      .poll(() => host.tools.at(-1))
      .toMatchObject({
        action: 'view',
        sessionId: 'fixture-session',
        viewId: sent?.viewId,
        sequence: 2,
      });
    expect(host.tools.at(-1)?.state).toBeUndefined();
    expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);
    await bridge.close();
    expect(host.tools.at(-1)).toMatchObject({ action: 'close', sessionId: 'fixture-session' });
  });
});

test.each([403, 404, 503])(
  'returns to workbench only when the restored board is inaccessible (%i)',
  async (status) => {
    await withBridge(
      async (bridge, host) => {
        const load = async () => {
          try {
            await bridge.postProtobuf(boardScenePath, new Uint8Array());
          } catch (error) {
            bridge.handleBoardLoadFailure(boardId, error);
            throw error;
          }
        };

        await expect(load()).rejects.toThrow('HTTP ' + status);
        const unavailable = status !== 503;
        expect(bridge.navigation.read()).toEqual(
          unavailable ? { kind: 'workbench' } : { kind: 'whiteboard', boardId },
        );

        expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);
      },
      { responseStatus: status },
    );
  },
);

test('migrates a legacy text attachment and bounds the retained view', async () => {
  const stored = {
    ...savedView,
    viewport: { x: 1e12, y: 0, zoom: 1 },
    returnViewport: returnCamera,
    focusedObjectId: 'javascript:invalid',
    selectedIds: Array.from({ length: 45 }, (_, index) => 'id-' + index),
    document: 'Private example body',
  };
  await withBridge(
    async (bridge, host) => {
      expect(bridge.navigation.readBoardView()).toEqual({
        boardId,
        viewId: 'original-view',
        selectedIds: stored.selectedIds.slice(0, 40),
        viewport: undefined,
        focusedObjectId: undefined,
        returnViewport: undefined,
      });
      expect(host.modelContextUpdates.map(({ params }) => params)).toEqual([{ content: [] }]);
    },
    {
      modelContext: {
        updateId: 'prior-state',
        content: [{ type: 'text', text: JSON.stringify(stored) }],
      },
      hostCapabilities: { ...capabilities, updateModelContext: { text: {} } },
    },
  );
});

test('starts at workbench if the host does not advertise model context readback', async () => {
  await withBridge(
    async (bridge) => {
      expect(bridge.navigation.read()).toEqual({ kind: 'workbench' });
      expect(bridge.navigation.readBoardView()).toBeUndefined();
    },
    { hostCapabilities: { updateModelContext: { structuredContent: {} } } },
  );
});
