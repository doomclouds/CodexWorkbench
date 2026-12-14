const assetPath = /^\/studio-archive-assets\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})$/u;
const maximumConcurrentAssets = 4;

interface AssetResult {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly mimeType: string;
}

type FetchAsset = (
  ids: { readonly boardId: string; readonly assetId: string },
  signal?: AbortSignal,
) => Promise<AssetResult>;

function requireAssetMimeType(mimeType: string) {
  if (!mimeType.startsWith('image/') && !mimeType.startsWith('video/')) {
    throw new Error('白板包含无法在面板中读取的素材类型。');
  }
}

export function createMcpAssets(getAsset: FetchAsset, lifetime: AbortSignal) {
  const fetched = new Map<string, Promise<string>>();
  const original = new Map<string, string>();
  const queue: { start(): void; reject(reason: unknown): void }[] = [];
  let board = new AbortController();
  const active = new Set<AbortController>();

  function runNext() {
    if (active.size < maximumConcurrentAssets) {
      queue.shift()?.start();
    }
  }

  function load(source: string, ids: { boardId: string; assetId: string }) {
    return new Promise<string>((resolve, reject) => {
      function start() {
        const request = new AbortController();
        active.add(request);
        read(ids, source, request.signal)
          .then(resolve, reject)
          .finally(() => {
            active.delete(request);
            runNext();
          })
          .catch(reject);
      }

      queue.push({ start, reject });
      runNext();
    });
  }

  async function read(
    ids: { boardId: string; assetId: string },
    source: string,
    signal: AbortSignal,
  ) {
    lifetime.throwIfAborted();
    const { bytes, mimeType } = await getAsset(ids, signal);
    lifetime.throwIfAborted();
    signal.throwIfAborted();
    requireAssetMimeType(mimeType);
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    original.set(url, source);
    return url;
  }

  async function resolve(source: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const [, boardId, assetId] = assetPath.exec(source) ?? [];
    if (!boardId || !assetId) {
      return source;
    }

    const owner = board.signal;
    const current = fetched.get(source);
    const pending = current ?? load(source, { boardId, assetId });
    if (!current) {
      fetched.set(source, pending);
    }

    const result = await pending.catch((error: unknown) => {
      if (fetched.get(source) === pending) {
        fetched.delete(source);
      }
      throw error;
    });
    owner.throwIfAborted();
    signal?.throwIfAborted();
    return result;
  }

  function restore(source: string) {
    return original.get(source) ?? source;
  }

  async function readBoardAsset(expectedBoardId: string, source: string, signal?: AbortSignal) {
    const [, boardId, assetId] = assetPath.exec(restore(source)) ?? [];
    if (boardId !== expectedBoardId || !assetId) {
      return undefined;
    }

    lifetime.throwIfAborted();
    const { mimeType, bytes } = await getAsset({ boardId, assetId }, signal ?? lifetime);
    lifetime.throwIfAborted();

    return { mimeType, content: bytes };
  }

  async function readImage(expectedBoardId: string, source: string, signal?: AbortSignal) {
    const asset = await readBoardAsset(expectedBoardId, source, signal);
    if (asset?.mimeType.startsWith('image/')) {
      return asset;
    }
  }

  function release() {
    board.abort(lifetime.reason);
    for (const request of active) {
      request.abort(board.signal.reason);
    }
    for (const request of queue) {
      request.reject(board.signal.reason);
    }
    queue.length = 0;
    board = new AbortController();
    for (const url of original.keys()) {
      URL.revokeObjectURL(url);
    }

    original.clear();
    fetched.clear();
  }

  return { resolve, restore, readImage, readBoardAsset, release, close: release };
}
