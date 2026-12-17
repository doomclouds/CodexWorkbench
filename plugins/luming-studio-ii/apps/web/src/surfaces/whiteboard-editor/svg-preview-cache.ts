import type { SvgPreviewTarget, WhiteboardService } from '../../data/whiteboard/index.js';
import type { WhiteboardEditorFeatures } from './board-features.js';

type Load = NonNullable<WhiteboardService['getSvgPreviews']>;
type Prepare = NonNullable<WhiteboardEditorFeatures['prepareSvgPreview']>;
type Asset = Awaited<ReturnType<Prepare>>;

export interface PreviewEntry {
  readonly target: SvgPreviewTarget;
  readonly asset?: Asset;
  readonly bytes: number;
  readonly pressure?: { readonly bytes: number; readonly pixels: number };
  readonly speculative?: boolean;
}

const maximumBytes = 32 * 1024 * 1024;
const maximumPixels = 16 * 1024 * 1024;
const maximumEntries = 768;
const maximumPageSize = 96;
const decoders = 5;
const previewBatchSize = 32;

export function previewKey({ objectId, payloadVersion, edge }: SvgPreviewTarget) {
  return objectId + '/' + payloadVersion.toString() + '/' + String(edge);
}

export function createSvgPreviewCache(boardId: string, load: Load, prepare: Prepare) {
  const entries = new Map<string, PreviewEntry>();
  const listeners = new Set<() => void>();
  let snapshot: ReadonlyMap<string, PreviewEntry> = new Map();
  let wanted = new Map<string, SvgPreviewTarget>();
  let required = new Set<string>();
  let visibleObjects = new Set<string>();
  let alternatives = new Map<string, string>();
  let lifetime: AbortController | undefined;
  let loading = false;
  let totalBytes = 0;
  let totalPixels = 0;

  function publish() {
    const next = new Map<string, PreviewEntry>();
    for (const key of snapshot.keys()) {
      const entry = entries.get(key);
      if (entry) {
        next.set(key, entry);
      }
    }
    for (const key of required) {
      const entry = entries.get(key);
      if (!entry) {
        continue;
      }

      next.set(key, entry);
      const alternateKey = alternatives.get(entry.target.objectId);
      const alternate = alternateKey && entries.get(alternateKey);
      if (!entry.asset && alternateKey && alternate) {
        next.set(alternateKey, alternate);
      }
    }
    const changed =
      next.size !== snapshot.size || [...next].some(([key, entry]) => snapshot.get(key) !== entry);

    if (!changed) {
      return;
    }

    snapshot = next;
    for (const listener of listeners) {
      listener();
    }
  }

  function remove(key: string) {
    const entry = entries.get(key);
    if (!entry) {
      return;
    }

    entries.delete(key);
    totalBytes -= entry.bytes;
    if (entry.asset) {
      totalPixels -= entry.asset.width * entry.asset.height;
      entry.asset.release();
    }
  }

  function needsRoom(bytes: number, pixels: number) {
    const full = totalBytes + bytes > maximumBytes || totalPixels + pixels > maximumPixels;
    return full || entries.size >= maximumEntries;
  }

  function makeRoom(bytes: number, pixels: number, speculative: boolean) {
    const protectedKeys = speculative ? wanted : required;
    const protectedEntry = (key: string) =>
      protectedKeys.has(key) || (speculative && snapshot.has(key));

    for (const [key, entry] of entries) {
      if (!needsRoom(bytes, pixels)) {
        return;
      }

      if (!protectedEntry(key) && !visibleObjects.has(entry.target.objectId)) {
        remove(key);
      }
    }
    for (const key of entries.keys()) {
      if (!needsRoom(bytes, pixels)) {
        return;
      }

      if (!protectedEntry(key)) {
        remove(key);
      }
    }
  }

  function remember(target: SvgPreviewTarget, asset?: Asset, bytes = 0) {
    const key = previewKey(target);
    const pixels = asset ? asset.width * asset.height : 0;
    const speculative = !required.has(key);
    makeRoom(bytes, pixels, speculative);
    if (asset && needsRoom(bytes, pixels)) {
      asset.release();
      entries.set(key, { target, bytes: 0, pressure: { bytes, pixels }, speculative });
      return;
    }

    totalPixels += pixels;
    totalBytes += bytes;
    entries.set(key, { target, asset, bytes });
  }

  async function decodePng(target: SvgPreviewTarget, png: Uint8Array, signal: AbortSignal) {
    try {
      const asset = await prepare(png, signal);
      const needed = !signal.aborted && wanted.has(previewKey(target));
      const longestEdge = Math.max(asset.width, asset.height);
      const invalid = !Math.min(asset.width, asset.height) || longestEdge > target.edge;
      if (!needed || invalid) {
        asset.release();
        if (needed) {
          remember(target);
        }
        return;
      }

      remember(target, asset, png.byteLength);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }

      if (!signal.aborted && wanted.has(previewKey(target))) {
        remember(target);
      }
    }
  }

  function rejectPage(targets: readonly SvgPreviewTarget[]) {
    for (const target of targets) {
      if (wanted.has(previewKey(target))) {
        remember(target);
      }
    }
    publish();
  }

  async function fetchPage(targets: readonly SvgPreviewTarget[], signal: AbortSignal) {
    let page: Awaited<ReturnType<Load>>;
    try {
      page = await load(boardId, targets, signal);
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }

      if (!signal.aborted) {
        rejectPage(targets);
      }
      return;
    }
    if (signal.aborted) {
      return;
    }

    const responses = new Map(page.previews.map((preview) => [previewKey(preview), preview.png]));
    const prefix = targets.slice(0, page.processedCount);
    async function processTarget(target: SvgPreviewTarget) {
      const key = previewKey(target);
      if (!wanted.has(key)) {
        return;
      }

      const png = responses.get(key);
      if (!png) {
        remember(target);
        return;
      }

      await decodePng(target, png, signal);
    }
    const remaining = prefix.values();
    let resolved = 0;
    async function decodeAvailable() {
      for (const target of remaining) {
        if (signal.aborted) {
          return;
        }

        await processTarget(target);
        const key = previewKey(target);
        if (!signal.aborted && required.has(key) && entries.has(key)) {
          resolved += 1;
          if (resolved === previewBatchSize) {
            resolved = 0;
            publish();
          }
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(decoders, prefix.length) }, decodeAvailable));
    if (!signal.aborted) {
      publish();
    }
  }

  function pending() {
    return [...wanted.values()]
      .filter((target) => !entries.has(previewKey(target)))
      .slice(0, maximumPageSize);
  }

  function retryBudgetMisses() {
    let protectedBytes = 0;
    let protectedPixels = 0;
    for (const key of required) {
      const entry = entries.get(key);
      if (entry?.asset) {
        protectedBytes += entry.bytes;
        protectedPixels += entry.asset.width * entry.asset.height;
      }
    }
    for (const key of required) {
      const entry = entries.get(key);
      const pressure = entry?.pressure;
      if (!entry || !pressure) {
        continue;
      }

      const fits =
        protectedBytes + pressure.bytes <= maximumBytes &&
        protectedPixels + pressure.pixels <= maximumPixels;

      if (fits) {
        entries.delete(key);
      } else if (entry.speculative) {
        entries.set(key, { ...entry, speculative: false });
      }
    }
  }

  async function drain(controller: AbortController) {
    const { signal } = controller;
    while (!signal.aborted) {
      const targets = pending();
      if (!targets.length) {
        return;
      }

      await fetchPage(targets, signal);
    }
  }

  function pump() {
    const owner = lifetime;
    if (!owner || loading || !pending().length) {
      return;
    }

    loading = true;
    function finish() {
      if (owner === lifetime) {
        loading = false;
        pump();
      }
    }

    void drain(owner).then(finish, (error: unknown) => {
      const canceled = error instanceof DOMException && error.name === 'AbortError';
      if (!canceled && !owner.signal.aborted) {
        rejectPage([...wanted.values()].filter((target) => !entries.has(previewKey(target))));
      }
      finish();
    });
  }

  return {
    open() {
      const controller = new AbortController();
      lifetime = controller;
      pump();

      return () => {
        controller.abort();
        if (lifetime === controller) {
          lifetime = undefined;
          loading = false;
          for (const key of entries.keys()) {
            remove(key);
          }
          publish();
        }
      };
    },
    observe(targets: readonly SvgPreviewTarget[], lookahead: readonly SvgPreviewTarget[]) {
      const keys = targets.map(previewKey);
      const sameRequired = keys.length === required.size && keys.every((key) => required.has(key));
      const sameWanted =
        targets.length + lookahead.length === wanted.size &&
        lookahead.every((target) => wanted.has(previewKey(target)));

      if (sameRequired && sameWanted) {
        return;
      }

      required = new Set(keys);
      visibleObjects = new Set(targets.map(({ objectId }) => objectId));
      wanted = new Map([...targets, ...lookahead].map((target) => [previewKey(target), target]));
      alternatives = new Map(lookahead.map((target) => [target.objectId, previewKey(target)]));
      retryBudgetMisses();
      publish();
      pump();
    },
    fail: (objectId: string, url: string) => {
      for (const [key, entry] of entries) {
        if (entry.target.objectId === objectId && entry.asset?.url === url) {
          remove(key);
          remember(entry.target);
          retryBudgetMisses();
          publish();
          pump();
          return;
        }
      }
    },
    snapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
