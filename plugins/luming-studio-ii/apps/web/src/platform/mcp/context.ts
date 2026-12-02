import type { OpenAIModelContextHostState } from '@openai/mcp-extensions/app';
import { reportMcpWarning } from './diagnostics.js';
import { isIdentifier, record } from './protocol.js';

interface McpViewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface McpViewContext {
  readonly boardId: string;
  readonly selectedIds: readonly string[];
  readonly viewport: McpViewport;
  readonly focusedObjectId?: string;
  readonly returnViewport?: McpViewport;
}

export interface McpRestoredView extends Omit<McpViewContext, 'viewport'> {
  readonly viewId: string;
  readonly viewport?: McpViewport;
}

export interface McpPanelViewState extends McpViewContext {
  readonly selectedCount: number;
}

const appId = 'luming-studio-ii';
const maximumSelectedIds = 40;
const maximumTextLength = 6 * 1024;
const maximumCoordinate = 1_000_000_000;
const contextInterval = 150;
const refreshInterval = 20_000;

function contextValue(host: OpenAIModelContextHostState | undefined) {
  const content = host?.content ?? [];
  if (host?.structuredContent) {
    return content.length === 0 ? host.structuredContent : undefined;
  }

  const [block] = content;
  if (content.length !== 1 || block?.type !== 'text' || block.text.length > maximumTextLength) {
    return;
  }

  try {
    return record(JSON.parse(block.text));
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }

    reportMcpWarning('宿主上次保存的白板视图无法读取。', error);
  }
}

export function readLegacyMcpBoardView(
  host: OpenAIModelContextHostState | undefined,
): McpRestoredView | null | undefined {
  const context = contextValue(host);
  if (context?.appId !== appId || context.panelOpen !== true) {
    return;
  }

  const { boardId, viewId, focusedObjectId, selectedIds } = context;
  if (!isIdentifier(viewId)) {
    return;
  }
  if (boardId === null) {
    return null;
  }
  if (!isIdentifier(boardId)) {
    return;
  }

  const selected = Array.isArray(selectedIds)
    ? [...new Set(selectedIds.slice(0, maximumSelectedIds).filter(isIdentifier))]
    : [];
  const focus = isIdentifier(focusedObjectId) ? focusedObjectId : undefined;

  return {
    boardId,
    viewId,
    selectedIds: selected,
    viewport: readViewport(context.viewport),
    focusedObjectId: focus,
    returnViewport: focus ? readViewport(context.returnViewport) : undefined,
  };
}

export function createViewPublisher(send: (state: McpPanelViewState | null) => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setTimeout> | undefined;
  let sending = false;
  let stopped = false;
  let latestKey: string | undefined;
  let pending: McpPanelViewState | null | undefined;

  function close() {
    stopped = true;
    pending = undefined;
    clearTimeout(timer);
    clearTimeout(heartbeat);
    timer = undefined;
    heartbeat = undefined;
  }

  function keepAlive(current: McpPanelViewState | null) {
    if (stopped || pending !== undefined || current === null) {
      return;
    }

    heartbeat = setTimeout(() => {
      heartbeat = undefined;
      pending = current;
      schedule();
    }, refreshInterval);
  }

  function schedule() {
    const waiting = sending || timer !== undefined;
    if (stopped || waiting || pending === undefined) {
      return;
    }

    timer = setTimeout(() => {
      timer = undefined;
      flush().catch((error: unknown) => {
        reportMcpWarning('无法同步 Studio 白板视图。', error);
      });
    }, contextInterval);
  }

  async function flush() {
    if (stopped || pending === undefined) {
      return;
    }

    const current = pending;
    pending = undefined;
    sending = true;
    try {
      await send(current);
    } catch (error) {
      if (pending === undefined) {
        latestKey = undefined;
      }
      throw error;
    } finally {
      sending = false;
      keepAlive(current);
      schedule();
    }
  }

  function update(context: McpViewContext | null) {
    if (stopped) {
      return;
    }

    const viewport =
      context && isIdentifier(context.boardId) ? readViewport(context.viewport) : undefined;
    let next: McpPanelViewState | null = null;
    if (context && viewport) {
      const ids = [...new Set(context.selectedIds.filter(isIdentifier))];
      const focus = isIdentifier(context.focusedObjectId) ? context.focusedObjectId : undefined;
      next = {
        boardId: context.boardId,
        selectedIds: ids.slice(0, maximumSelectedIds),
        selectedCount: ids.length,
        viewport,
        focusedObjectId: focus,
        returnViewport: focus ? readViewport(context.returnViewport) : undefined,
      };
    }
    const key = JSON.stringify(next);
    if (key !== latestKey) {
      clearTimeout(heartbeat);
      heartbeat = undefined;
      latestKey = key;
      pending = next;
      schedule();
    }
  }

  return { update, close };
}

function isCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Math.abs(value) <= maximumCoordinate;
}

function readViewport(value: unknown): McpViewport | undefined {
  const candidate = record(value);
  if (!candidate) {
    return;
  }

  const { x, y, zoom } = candidate;
  const validZoom = typeof zoom === 'number' && zoom >= 0.05 && zoom <= 8;
  if (isCoordinate(x) && isCoordinate(y) && validZoom) {
    return { x, y, zoom };
  }
}
