import {
  create,
  fromBinary,
  toBinary,
  type DescMessage,
  type DescMethodUnary,
  type MessageInitShape,
  type MessageShape,
} from '@bufbuild/protobuf';
import { Buffer } from 'node:buffer';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ZodType } from 'zod';
import { ArtifactReadFailure, BridgeError, invalidArgument, tooLarge } from './errors.js';
import type { DispatchLocalRequest } from './local-request.js';
import { protobufMediaType } from './media-types.js';

export interface ModelToolOptions {
  readonly dispatch: DispatchLocalRequest;
  readonly supportsAssetRevision?: boolean;
  readonly dispatchCreateBoard?: DispatchLocalRequest;
  readonly allocateId: () => string;
  readonly onError: (error: unknown) => void;
  readonly observeRead?: (boardId: string) => (() => void) | undefined;
  readonly readArchiveFile?: (path: string, signal: AbortSignal) => Promise<Uint8Array>;
  readonly readAssetFile?: (path: string, signal: AbortSignal) => Promise<Uint8Array>;
  readonly writeExportFile?: (
    name: string,
    bytes: Uint8Array,
    signal: AbortSignal,
  ) => Promise<string>;
}

const modelResponseBytes = 4 * 1024 * 1024;

export async function withAgentRead<T>(
  { options, signal }: ModelRequest,
  boardId: string | undefined,
  operation: () => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  const finish = boardId ? options.observeRead?.(boardId) : undefined;
  try {
    return await operation();
  } finally {
    finish?.();
  }
}

function responseError(status: number): BridgeError {
  switch (status) {
    case 400:
    case 415:
    case 422:
      return new BridgeError('INVALID_ARGUMENT', 'Studio II 服务无法处理这组参数。');
    case 403:
      return new BridgeError('FORBIDDEN', '当前身份无权访问该作品或执行此操作。');
    case 404:
      return new BridgeError('NOT_FOUND', '未找到指定的作品、对象或资源。');
    case 409:
      return new BridgeError('CONFLICT', '作品状态已变化，请读取当前版本并核对请求。');
    case 413:
      return tooLarge('发送给 Studio II 服务的请求超过限制。');
    default:
      return new BridgeError('UNAVAILABLE', '当前无法从本机 Studio II 服务取得结果。');
  }
}

async function consumeModelResponse(
  response: Response,
  maxBytes: number,
  accept: (bytes: Uint8Array, offset: number) => void,
): Promise<number> {
  if (!response.ok) {
    await response.body?.cancel();
    throw responseError(response.status);
  }
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw tooLarge('作品数据超过单次读取限制，请缩小范围或分页。');
  }
  if (!response.body) {
    return 0;
  }

  const reader = response.body.getReader();
  let size = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const end = size + part.value.byteLength;
      if (end > maxBytes) {
        await reader.cancel();
        throw tooLarge('作品数据超过单次读取限制，请缩小范围或分页。');
      }

      accept(part.value, size);
      size = end;
    }
  } finally {
    reader.releaseLock();
  }

  return size;
}

export async function readModelBytes(
  response: Response,
  maxBytes = modelResponseBytes,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  const size = await consumeModelResponse(response, maxBytes, (bytes) => chunks.push(bytes));

  return Buffer.concat(chunks, size);
}

export async function readModelByteRange(
  response: Response,
  maxBytes: number,
  start: number,
  length: number,
) {
  const target = Buffer.alloc(length);
  const size = await consumeModelResponse(response, maxBytes, (bytes, offset) => {
    const from = Math.max(start, offset);
    const to = Math.min(start + length, offset + bytes.length);
    if (from < to) {
      target.set(bytes.subarray(from - offset, to - offset), from - start);
    }
  });

  return { size, bytes: target.subarray(0, Math.max(0, size - start)) };
}

export class ModelRequest<Options extends Pick<ModelToolOptions, 'dispatch'> = ModelToolOptions> {
  constructor(
    readonly options: Options,
    readonly signal: AbortSignal,
  ) {}

  withDispatch(dispatch: DispatchLocalRequest) {
    return new ModelRequest({ dispatch }, this.signal);
  }

  async rpc<Input extends DescMessage, Output extends DescMessage>(
    method: DescMethodUnary & { readonly input: Input; readonly output: Output },
    input: MessageInitShape<Input>,
    maxBytes?: number,
  ): Promise<MessageShape<Output>> {
    const { options, signal } = this;
    signal.throwIfAborted();
    const response = await options.dispatch(
      {
        route: '/' + method.parent.typeName + '/' + method.name,
        method: 'POST',
        mediaType: protobufMediaType,
        body: toBinary(method.input, create(method.input, input)),
      },
      signal,
    );
    const bytes = await readModelBytes(response, maxBytes);
    signal.throwIfAborted();

    return fromBinary<Output>(method.output, bytes, { readUnknownFields: false });
  }
}

export function failure(code: string, message: string, data?: object) {
  return {
    content: [],
    isError: true,
    structuredContent: { ok: false, error: { code, message, ...data } },
  };
}

export function reportedFailure(
  error: unknown,
  report: ModelToolOptions['onError'],
  fallback: string,
) {
  if (error instanceof BridgeError) {
    return failure(error.code, error.message);
  }

  report(error);
  return failure('UNAVAILABLE', fallback);
}

export function modelToolFailure(error: unknown, report: ModelToolOptions['onError']) {
  const known = error instanceof BridgeError || error instanceof ArtifactReadFailure;
  if (!known) {
    report(error);
  }
  const { code, message } = known
    ? error
    : { code: 'UNAVAILABLE', message: '本机 Studio II 服务暂时不可用，请重新连接。' };

  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
    structuredContent: { ok: false, error: { code, message } },
  };
}

export function success<Data>(data: Data) {
  return { content: [], structuredContent: { ok: true, data } };
}

export function modelTool<Input, Options extends ModelToolOptions = ModelToolOptions>(
  options: Options,
  run: (input: Input, client: ModelRequest<Options>) => Promise<CallToolResult>,
  failure: (
    error: unknown,
    report: ModelToolOptions['onError'],
  ) => CallToolResult = modelToolFailure,
) {
  return async (input: Input, { signal }: { signal: AbortSignal }) => {
    try {
      return await run(input, new ModelRequest(options, signal));
    } catch (error) {
      return failure(error, options.onError);
    }
  };
}

export function dataTool<Input, Data>(
  options: ModelToolOptions,
  run: (input: Input, client: ModelRequest) => Promise<Data>,
) {
  return modelTool<Input>(options, async (input, client) => success(await run(input, client)));
}

export function parseOperation<T>(schema: ZodType<T>, input: unknown, message: string) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw invalidArgument(message);
  }

  return result.data;
}

export function operationTool<Input, Data>(
  options: ModelToolOptions,
  operations: ZodType<Input>,
  message: string,
  run: (input: Input, client: ModelRequest) => Promise<Data>,
) {
  return dataTool(options, (input, client) =>
    run(parseOperation(operations, input, message), client),
  );
}
