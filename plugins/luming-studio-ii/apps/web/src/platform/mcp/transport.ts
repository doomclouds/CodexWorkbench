import {
  panelArchiveImportPath,
  panelChunkBytes,
  panelMaximumBytes,
  panelProtocolVersion,
} from '@codexworkbench/luming-studio-ii-contracts/mcp/panel';
import { reportMcpWarning } from './diagnostics.js';
import type { McpPanelViewState } from './context.js';
import {
  decodeDownloadChunk,
  encodeChunk,
  isIdentifier,
  protobufContentType,
  parseToolResult,
  readResponse,
  readRoute,
  readUploadResult,
  StudioMcpError,
  StudioMcpRequestError,
} from './protocol.js';
import type { AppSession, BinaryResponse, HostExchange } from './protocol.js';

interface McpTransportOptions {
  readonly call: HostExchange;
  readonly session: (signal: AbortSignal) => Promise<AppSession>;
  readonly invalidateSession: (id: string) => void;
  readonly lifetime: AbortSignal;
}

interface SourceBytes {
  readonly size: number;
  readonly slice: (offset: number, end: number) => Promise<Uint8Array>;
}

interface RequestTarget {
  readonly service: string;
  readonly method: string;
  readonly commandId?: string;
}

interface AssetTarget {
  readonly boardId: string;
  readonly assetId: string;
}

interface ViewUpdate {
  readonly viewId: string;
  readonly sequence: number;
  readonly state?: McpPanelViewState;
}

interface BinaryResult {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly mimeType: string;
}

function inMemorySource(bytes: Uint8Array): SourceBytes {
  return { size: bytes.length, slice: async (offset, end) => bytes.subarray(offset, end) };
}

function fileSource(file: File): SourceBytes {
  return {
    size: file.size,
    async slice(offset, end) {
      return new Uint8Array(await file.slice(offset, end).arrayBuffer());
    },
  };
}

function protobuf({ bytes, mimeType }: BinaryResult) {
  if (mimeType !== protobufContentType) {
    throw new Error('白板服务返回了无法读取的响应格式。');
  }

  return bytes;
}

export function createMcpTransport({
  call,
  session,
  invalidateSession,
  lifetime,
}: McpTransportOptions) {
  let viewSessionId: string | undefined;
  async function exchange(
    id: string,
    input: Readonly<Record<string, unknown>>,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    try {
      const result = await call({ version: panelProtocolVersion, sessionId: id, ...input }, signal);
      signal.throwIfAborted();
      return parseToolResult(result);
    } catch (error) {
      if (error instanceof StudioMcpError && error.code === 'SESSION_EXPIRED') {
        invalidateSession(id);
      }

      throw error;
    }
  }

  async function release(id: string, transferId: string) {
    try {
      await exchange(id, { action: 'release', transferId }, lifetime);
      return true;
    } catch (error) {
      if (!lifetime.aborted) {
        reportMcpWarning('白板传输片段会在会话到期后回收。', error);
      }

      return false;
    }
  }

  async function upload(id: string, source: SourceBytes, signal: AbortSignal): Promise<string> {
    let transferId: string | undefined;
    try {
      for (let offset = 0; offset < source.size; offset += panelChunkBytes) {
        signal.throwIfAborted();
        const nextOffset = Math.min(offset + panelChunkBytes, source.size);
        const bytes = await source.slice(offset, nextOffset);
        if (bytes.length !== nextOffset - offset) {
          throw new Error('无法读取完整的白板文件片段。');
        }

        const frame = {
          action: 'upload',
          transferId,
          offset,
          size: source.size,
          data: encodeChunk(bytes),
        };
        transferId = readUploadResult(await exchange(id, frame, signal), transferId, nextOffset);
      }
    } catch (error) {
      if (transferId) {
        await release(id, transferId);
      }

      throw error;
    }

    if (!transferId) {
      throw new Error('宿主未返回白板上传身份。');
    }

    return transferId;
  }

  async function download(id: string, response: BinaryResponse, signal: AbortSignal) {
    const { body, size } = response;
    if (body.kind === 'inline') {
      signal.throwIfAborted();
      return body.data;
    }

    const transferId = body.id;
    try {
      signal.throwIfAborted();
      const bytes = new Uint8Array(size);
      for (let offset = 0; offset < size; offset += panelChunkBytes) {
        const length = Math.min(panelChunkBytes, size - offset);
        const result = await exchange(id, { action: 'download', transferId, offset }, signal);
        decodeDownloadChunk(result, offset, length, bytes);
      }

      return bytes;
    } finally {
      await release(id, transferId);
    }
  }

  async function withBinaryResponse(
    id: string,
    input: Readonly<Record<string, unknown>>,
    signal: AbortSignal,
  ): Promise<BinaryResult> {
    signal.throwIfAborted();
    const initialSignal = input.action === 'asset' ? AbortSignal.any([lifetime]) : signal;
    const response = readResponse(await exchange(id, input, initialSignal));

    return { mimeType: response.mimeType, bytes: await download(id, response, signal) };
  }

  function requestSignal(signal: AbortSignal | undefined) {
    return signal ? AbortSignal.any([lifetime, signal]) : lifetime;
  }

  async function request(
    target: RequestTarget,
    source: SourceBytes,
    requestedSignal?: AbortSignal,
  ) {
    if (source.size > panelMaximumBytes) {
      throw new StudioMcpError('TOO_LARGE', '白板文件超过允许的大小。');
    }

    const signal = requestSignal(requestedSignal);
    signal.throwIfAborted();
    const { id } = await session(signal);
    const inline = source.size <= panelChunkBytes;
    const uploadId = inline ? undefined : await upload(id, source, signal);
    try {
      const body = inline ? encodeChunk(await source.slice(0, source.size)) : undefined;
      return await withBinaryResponse(id, { action: 'request', ...target, body, uploadId }, signal);
    } finally {
      if (uploadId) {
        await release(id, uploadId);
      }
    }
  }

  async function postProtobuf(path: string, bytes: Uint8Array, signal?: AbortSignal) {
    return protobuf(await request(readRoute(path, 'protobuf'), inMemorySource(bytes), signal));
  }

  async function postArchive(path: string, file: File, commandId: string, signal?: AbortSignal) {
    if (path !== panelArchiveImportPath || !isIdentifier(commandId)) {
      throw new Error('作品备份导入请求无效。');
    }

    const target = { ...readRoute(path, 'archive'), commandId };
    try {
      return protobuf(await request(target, fileSource(file), signal));
    } catch (error) {
      const tooLarge = error instanceof StudioMcpError && error.code === 'TOO_LARGE';
      const rejected = error instanceof StudioMcpRequestError && error.status === 413;
      if (tooLarge || rejected) {
        return 'tooLarge' as const;
      }

      throw error;
    }
  }

  async function getAsset({ boardId, assetId }: AssetTarget, requestedSignal?: AbortSignal) {
    if (!isIdentifier(boardId) || !isIdentifier(assetId)) {
      throw new Error('白板素材引用无效。');
    }

    const signal = requestSignal(requestedSignal);
    signal.throwIfAborted();
    const { id } = await session(signal);

    return withBinaryResponse(id, { action: 'asset', boardId, assetId }, signal);
  }

  async function syncView(update: ViewUpdate) {
    if (update.state) {
      const lease = await session(lifetime);
      if (lease.boardId && lease.boardId !== update.state.boardId) {
        return;
      }

      viewSessionId = lease.id;
    }
    if (viewSessionId) {
      await exchange(viewSessionId, { action: 'view', ...update }, lifetime);
      if (!update.state) {
        viewSessionId = undefined;
      }
    }
  }

  return { postProtobuf, postArchive, getAsset, syncView };
}
