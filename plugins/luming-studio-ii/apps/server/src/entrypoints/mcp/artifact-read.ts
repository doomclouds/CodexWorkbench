import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Buffer } from 'node:buffer';
import { artifactApplySchema, type AgentReceiptLookup } from './artifact-apply.js';
import { readContent, readObjects, readUnits, contentBytes } from './artifact-read-content.js';
import {
  ArtifactReadData,
  frozenContext,
  sourceBoardRevision,
  versionJson,
} from './artifact-read-data.js';
import {
  artifactReadSchema,
  cursorFields,
  parseRevision,
  readArguments,
  readDiscoverySchema,
  readOriginalEdit,
  readPage,
  readPageForScope,
  requireReadBudget,
  resourcePage,
  resourcePageBytes,
  rowPage,
  type ReadArguments,
} from './artifact-read-page.js';
import { readDiscovery } from './artifact-read-search.js';
import { ArtifactReadFailure, BridgeError, invalidArgument, tooLarge } from './errors.js';
import { readActivePanelView } from './panel-view.js';
import {
  type ModelRequest,
  dataTool,
  readModelByteRange,
  withAgentRead,
  type ModelToolOptions,
} from './model-tool.js';
import { toolInput } from './tool-input.js';

const overviewBytes = 16 * 1024;
const maximumAssetBytes = 20 * 1024 * 1024;
const pathBoard = /^[A-Za-z0-9_-]{1,128}$/u;
const historyCursor = /^(0|[1-9]\d{0,19})\.(0|[1-9]\d{0,19})\.([A-Za-z0-9_-]+)\.(\d{1,2})$/u;

async function readAssets(data: ArtifactReadData, args: ReadArguments) {
  const { boardId, cursor, limit } = args;
  const prefix = Buffer.from(boardId, 'utf8').toString('base64url') + '.';
  if (cursor && !cursor.startsWith(prefix)) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '素材游标属于不同的白板。');
  }

  const { assets, nextCursor } = await data.assets(cursor?.slice(prefix.length), limit);

  return requireReadBudget(
    {
      boardId,
      assets,
      nextCursor: nextCursor && prefix + nextCursor,
    },
    overviewBytes,
  );
}

async function readHistory(data: ArtifactReadData, args: ReadArguments) {
  const match = args.cursor && historyCursor.exec(args.cursor);
  const board = Buffer.from(args.boardId, 'utf8').toString('base64url');
  const samePage = match && match[3] === board && Number(match[4]) === args.limit;
  if (args.cursor && !samePage) {
    throw new ArtifactReadFailure('INVALID_CURSOR', '历史游标属于不同的白板或分页范围。');
  }

  const before = match ? parseRevision(match[2]) : undefined;
  const result = await data.versions(before, args.limit);
  const revision = result.currentRevision?.toString();
  if (match && match[1] !== revision) {
    throw new ArtifactReadFailure('CURSOR_STALE', '白板修订已变化，请重新读取历史第一页。');
  }

  const { nextBeforeRevision } = result;
  const nextCursor =
    nextBeforeRevision === undefined
      ? undefined
      : [revision, nextBeforeRevision, board, args.limit].join('.');

  return requireReadBudget(
    {
      boardId: args.boardId,
      revision,
      history: result.versions.map(versionJson),
      nextCursor,
    },
    overviewBytes,
  );
}

async function diffRevisions(data: ArtifactReadData, args: ReadArguments) {
  if (args.adjacent) {
    const revision = parseRevision(args.versionId);
    if (
      revision === undefined ||
      args.fromVersionId !== undefined ||
      args.toVersionId !== undefined
    ) {
      throw invalidArgument('相邻差异需要唯一的 versionId。');
    }

    const previous = await data.versions(revision, 1);

    return { after: revision, before: previous.versions[0]?.revision };
  }
  const before = parseRevision(args.fromVersionId);
  if (before === undefined || args.versionId !== undefined) {
    throw invalidArgument('版本差异需要 fromVersionId，可用 toVersionId 指定终点。');
  }

  return { before, after: parseRevision(args.toVersionId) };
}

async function readDiff(data: ArtifactReadData, args: ReadArguments) {
  const { before, after } = await diffRevisions(data, args);
  const [left, right] = await Promise.all([
    before === undefined ? undefined : data.scene(before),
    data.scene(after),
  ]);
  const ids = [...new Set(args.ids)];
  const [beforeUnits, afterUnits] = await Promise.all([
    readUnits(data, left, ids),
    readUnits(data, right, ids),
  ]);
  const changes = beforeUnits.flatMap(({ id, after: previous }, index) => {
    const current = afterUnits[index]?.after ?? null;

    return JSON.stringify(previous) === JSON.stringify(current)
      ? []
      : [{ id, before: previous, after: current }];
  });
  const base = {
    boardId: args.boardId,
    fromRevision: left?.revision.toString() ?? null,
    toRevision: right.revision.toString(),
  };
  const key = String(base.fromRevision) + ':' + base.toRevision;

  return rowPage(changes, 'units', base, readPage(args, key, contentBytes));
}

function invalidAssetRange(cause?: unknown) {
  return new BridgeError('UNAVAILABLE', '本机服务返回的素材分段与请求不符。', { cause });
}

function partialAssetSize(headers: Headers, start: number) {
  const range = headers.get('content-range') ?? '';
  const match = /^bytes (0|[1-9]\d*)-(0|[1-9]\d*)\/([1-9]\d*)$/u.exec(range);
  if (!match || Number(match[1]) !== start) {
    throw invalidAssetRange();
  }

  const size = Number(match[3]);
  if (size > maximumAssetBytes) {
    throw tooLarge('作品数据超过单次读取限制，请缩小范围或分页。');
  }

  const length = Math.min(resourcePageBytes, size - start);
  const end = start + length - 1;
  if (length <= 0 || Number(match[2]) !== end || headers.get('content-length') !== String(length)) {
    throw invalidAssetRange();
  }

  const mime = headers.get('content-type')?.toLowerCase() ?? '';
  if (
    !/^(?:image|video|audio)\/[a-z0-9.+-]+$/u.test(mime) ||
    mime === 'image/svg+xml' ||
    headers.has('content-encoding')
  ) {
    throw invalidAssetRange();
  }

  return { size, length };
}

async function readFullAsset(response: Response, start: number) {
  const { headers } = response;
  const notFull = response.status !== 200 || headers.has('content-range');
  if (response.ok && notFull) {
    await response.body?.cancel();
    throw invalidAssetRange();
  }

  const data = await readModelByteRange(
    response,
    maximumAssetBytes,
    start,
    resourcePageBytes,
  ).catch((error: unknown) => {
    if (error instanceof BridgeError) {
      throw error;
    }

    throw invalidAssetRange(error);
  });
  const encoding = headers.get('content-encoding')?.toLowerCase();
  const declared = headers.get('content-length');
  const raw = !encoding || encoding === 'identity';
  const checkLength = raw && declared !== null;
  if (checkLength && (!/^\d+$/u.test(declared) || Number(declared) !== data.size)) {
    throw invalidAssetRange();
  }

  return data;
}

async function readAssetResponse(response: Response, start: number) {
  if (response.status !== 206) {
    return readFullAsset(response, start);
  }

  let range;
  try {
    range = partialAssetSize(response.headers, start);
  } catch (error) {
    await response.body?.cancel();
    throw error;
  }

  const part = await readModelByteRange(response, range.length, 0, range.length).catch(
    (error: unknown) => {
      throw invalidAssetRange(error);
    },
  );

  if (part.size !== range.length) {
    throw invalidAssetRange();
  }

  return { size: range.size, bytes: part.bytes };
}

interface ResourceContinuation {
  readonly cursor: string;
  readonly scope: string;
  readonly revision: string;
}

async function readResource(
  client: ModelRequest,
  data: ArtifactReadData,
  args: ReadArguments,
  previous?: ResourceContinuation,
) {
  const { boardId, assetId } = args;
  if (!assetId || !pathBoard.test(boardId)) {
    throw invalidArgument('资源需要有效的白板 ID 和素材 ID。');
  }

  const scope = cursorFields(args);
  const expectedRevision =
    previous && previous.cursor === args.cursor && previous.scope === scope
      ? previous.revision
      : undefined;
  const revision = expectedRevision ?? (await data.scene(undefined)).revision.toString();
  const page = readPageForScope(scope, revision, contentBytes, args.limit, args.cursor);
  const src = '/studio-archive-assets/' + boardId + '/' + assetId;
  const start = Math.floor(page.position.offset / 4) * 3;
  const response = await client.options.dispatch(
    {
      route: src,
      method: 'GET',
      assetRange: { start, length: resourcePageBytes, expectedRevision },
    },
    client.signal,
  );

  if (expectedRevision !== undefined) {
    if (response.status === 412) {
      await response.body?.cancel();
      throw new ArtifactReadFailure('CURSOR_STALE', '作品修订已变化，请重新读取第一页。');
    }
    if (response.ok && response.headers.get('x-studio-asset-revision') !== expectedRevision) {
      await response.body?.cancel();
      throw invalidAssetRange();
    }
  }

  const { bytes, size } = await readAssetResponse(response, start);
  client.signal.throwIfAborted();
  const base = {
    boardId,
    assetId,
    src,
    revision,
    mediaType: response.headers.get('content-type') ?? 'application/octet-stream',
    byteLength: size,
  };

  const result = resourcePage(bytes, base, page);
  const next =
    client.options.supportsAssetRevision && result.nextCursor
      ? { cursor: result.nextCursor, scope, revision }
      : undefined;

  return { result, next };
}

async function readArtifact(
  client: ModelRequest,
  args: ReadArguments,
  resource: { next?: ResourceContinuation },
  lookupReceipt?: AgentReceiptLookup,
) {
  const previous = resource.next;
  resource.next = undefined;
  if (args.mode === 'operation-receipt') {
    if (!lookupReceipt) {
      throw new ArtifactReadFailure('COMMIT_RESULT_UNKNOWN', '当前连接无法查询此写入回执。');
    }

    return lookupReceipt(readOriginalEdit(args), client.signal);
  }

  const data = new ArtifactReadData(client, args.boardId);
  if (args.mode === 'history') {
    return readHistory(data, args);
  }
  if (args.mode === 'diff') {
    return readDiff(data, args);
  }
  if (args.mode === 'assets') {
    return readAssets(data, args);
  }

  if (args.mode === 'resource') {
    const { result, next } = await readResource(client, data, args, previous);
    resource.next = next;
    return result;
  }

  const frozen = args.feedbackId ? await data.frozen(args.feedbackId) : undefined;
  const revision = sourceBoardRevision(args, frozen);
  if (args.mode === 'context') {
    if (frozen) {
      return requireReadBudget({ boardId: args.boardId, ...frozenContext(frozen) }, overviewBytes);
    }

    const live =
      args.viewId && revision === undefined
        ? await readActivePanelView(client, args.boardId, args.viewId)
        : undefined;

    if (!live) {
      throw new ArtifactReadFailure(
        'LIVE_CONTEXT_REQUIRED',
        '该白板视图已关闭、过期或尚未同步，请使用当前 Codex 面板显示的 viewId。',
      );
    }

    return live;
  }

  const snapshot = await data.scene(revision);
  switch (args.mode) {
    case 'objects':
    case 'units':
      return readObjects(data, snapshot, args);
    case 'blocks':
    case 'tasks':
    case 'source':
      return readContent(data, snapshot, args, frozen);
    case 'summary':
    case 'search':
    case 'region':
      return readDiscovery(data, snapshot, args);
  }
}

export function registerArtifactRead(
  server: McpServer,
  options: ModelToolOptions,
  lookupReceipt?: AgentReceiptLookup,
) {
  const resource: { next?: ResourceContinuation } = {};
  server.registerTool(
    'artifact_read',
    {
      title: '按精确范围读取白板',
      description:
        '白板默认 summary 定位。objects 加 ids 读原始对象和版本，source 传 elementId 或 regionId 读源码。续读保留原参数，把 nextCursor 传为 cursor。',
      inputSchema: toolInput(
        artifactReadSchema,
        readDiscoverySchema.meta({
          allOf: [
            {
              if: { properties: { mode: { const: 'source' } }, required: ['mode'] },
              then: { anyOf: [{ required: ['elementId'] }, { required: ['regionId'] }] },
            },
            {
              if: { properties: { mode: { const: 'objects' } }, required: ['mode'] },
              then: { required: ['ids'] },
            },
          ],
        }),
      ),
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ['model'] } },
    },
    dataTool(options, (input, client) => {
      const args = readArguments(input);
      return withAgentRead(client, args.boardId, () =>
        readArtifact(client, args, resource, lookupReceipt),
      );
    }),
  );

  if (lookupReceipt) {
    server.registerTool(
      'artifact_receipt',
      {
        title: '核对白板写入回执',
        description: '提交结果不明时，原样传入 artifact_apply 的全部参数。只查已提交回执。',
        inputSchema: toolInput(artifactApplySchema),
        annotations: { readOnlyHint: true, openWorldHint: false },
        _meta: { ui: { visibility: ['model'] } },
      },
      dataTool(options, (input, client) =>
        withAgentRead(client, input.boardId, () => lookupReceipt(input, client.signal)),
      ),
    );
  }
}
