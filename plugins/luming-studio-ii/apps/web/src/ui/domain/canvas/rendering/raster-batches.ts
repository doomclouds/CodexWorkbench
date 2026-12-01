import type { CanvasObjectRegistry, CanvasProps } from '../contracts.js';
import type { ProjectedCanvasObject } from '../scene/index.js';
import { canRasterizeGeometry } from './raster-geometry.js';

const minimumBatchSize = 64;
const batchInterval = 256;
const maximumBatches = 8;
const maximumZoom = 0.5;

export function canPlanRasterBatches(objectCount: number, zoom: number) {
  return objectCount >= minimumBatchSize && zoom <= maximumZoom;
}

interface RasterBatchOptions {
  readonly enabled: boolean;
  readonly objects: readonly ProjectedCanvasObject[];
  readonly registry: CanvasObjectRegistry;
  readonly zoom: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly activeZoomIds: ReadonlySet<string>;
  readonly projectedMove?: ReadonlyMap<string, ProjectedCanvasObject>;
  readonly contentById?: ReadonlyMap<string, unknown>;
  readonly contentTracking: ReadonlyMap<string, unknown>;
  readonly payloads?: CanvasProps['payloadById'];
  readonly editId?: string;
  readonly nativeSourceId?: string;
}

function needsObjectView(id: string, options: RasterBatchOptions) {
  const inGesture =
    options.selectedIds.has(id) || options.activeZoomIds.has(id) || options.projectedMove?.has(id);
  const hasContent = options.contentById?.has(id) || options.contentTracking.has(id);
  const requested = options.editId === id || options.nativeSourceId === id;

  return inGesture || hasContent || requested;
}

function canBatch(
  entry: ProjectedCanvasObject,
  options: RasterBatchOptions,
  allowConnectors: boolean,
) {
  const { object, geometry } = entry;
  if (needsObjectView(object.id, options) || !canRasterizeGeometry(entry)) {
    return false;
  }

  const extension = options.registry.get(object.kind);
  if (object.kind === 'connector') {
    const hasPassiveView = !extension?.View || extension.capabilities.content === 'passive';

    return allowConnectors && hasPassiveView;
  }

  return (
    extension?.isPassiveContentVisible?.({
      object,
      geometry,
      payload: options.payloads?.get(object.id),
      zoom: options.zoom,
    }) === false
  );
}

export function planRasterBatches(
  options: RasterBatchOptions,
): ReadonlyMap<number, readonly ProjectedCanvasObject[]> {
  const batches = new Map<number, readonly ProjectedCanvasObject[]>();
  const { enabled, objects, zoom } = options;
  if (!enabled || !canPlanRasterBatches(objects.length, zoom)) {
    return batches;
  }

  const allowConnectors = !objects.some(({ object }) => object.kind === 'section');
  let start = 0;
  let entries: ProjectedCanvasObject[] = [];

  function flush() {
    if (entries.length >= minimumBatchSize && batches.size < maximumBatches) {
      batches.set(start, entries);
    }

    entries = [];
  }

  for (const [index, entry] of objects.entries()) {
    const newKind = entries.length > 0 && entry.object.kind !== entries[0]?.object.kind;
    if (index % batchInterval === 0 || newKind) {
      flush();
    }
    if (!canBatch(entry, options, allowConnectors)) {
      flush();
      continue;
    }
    if (entries.length === 0) {
      start = index;
    }

    entries.push(entry);
  }
  flush();

  return batches;
}
