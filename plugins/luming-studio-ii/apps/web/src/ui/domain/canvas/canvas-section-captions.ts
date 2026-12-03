import { sectionOverview, usesSectionOverview } from './adapters/caption-metrics.js';
import type { CanvasGeometry, CanvasObject, CanvasRect } from './contracts.js';
import type { ProjectedCanvasObject, SceneIndex } from './scene/index.js';
import { rectContainsRect } from './viewport/index.js';

interface CaptionLayout {
  readonly sectionWidths: ReadonlyMap<string, number>;
}

function above(geometry: CanvasGeometry, height: number, gap: number): CanvasRect {
  const { x, y, width } = geometry;

  return { x, y: y - gap - height, width, height };
}

function intersects(a: CanvasRect, b: CanvasRect) {
  const x = a.x < b.x + b.width && b.x < a.x + a.width;
  const y = a.y < b.y + b.height && b.y < a.y + a.height;

  return x && y;
}

function sectionBand({ geometry }: ProjectedCanvasObject, zoom: number) {
  return usesSectionOverview(zoom)
    ? above(geometry, sectionOverview.height / zoom, sectionOverview.gap / zoom)
    : above(geometry, 25, 10);
}

function eligibleSection({ object, geometry }: ProjectedCanvasObject, zoom: number) {
  const fits =
    geometry.width * zoom >= sectionOverview.minimumWidth && geometry.height * zoom >= 12;

  return object.kind === 'section' && Boolean(object.label.trim()) && fits;
}

function bodyBlocks(
  object: CanvasObject,
  bounds: CanvasRect,
  target: CanvasGeometry,
  band: CanvasRect,
) {
  if (object.kind === 'connector' || object.kind === 'ink' || !intersects(bounds, band)) {
    return false;
  }

  const enclosing =
    object.kind === 'section' && rectContainsRect(bounds, target) && rectContainsRect(bounds, band);

  return !enclosing;
}

function sectionWidth(index: SceneIndex, section: ProjectedCanvasObject, zoom: number) {
  const { geometry, object } = section;
  const rank = index.getEntry(object.id)?.layer ?? Infinity;
  const caption = sectionBand(section, zoom);
  const lift = (sectionOverview.height + sectionOverview.gap) / zoom;
  const candidate = { ...caption };

  for (const entry of index.queryEntries({ ...caption, height: caption.height + lift })) {
    const neighbor = entry.projected;
    if (neighbor.object.id === object.id) {
      continue;
    }

    const target = neighbor.object;
    const titleBlocks =
      entry.layer < rank &&
      eligibleSection(neighbor, zoom) &&
      intersects(sectionBand(neighbor, zoom), candidate);
    const blocks = bodyBlocks(target, entry.bounds, geometry, candidate);
    if (titleBlocks || blocks) {
      candidate.width = Math.max(0, entry.bounds.x - caption.x - sectionOverview.gap / zoom);
    }
    if (candidate.width * zoom < sectionOverview.minimumWidth) {
      return 0;
    }
  }

  return candidate.width;
}

function sectionCaptionWidths(
  index: SceneIndex,
  objects: readonly ProjectedCanvasObject[],
  zoom: number,
): CaptionLayout['sectionWidths'] {
  const widths = new Map<string, number>();
  if (!usesSectionOverview(zoom)) {
    return widths;
  }

  for (const section of objects) {
    if (!eligibleSection(section, zoom)) {
      continue;
    }

    const width = sectionWidth(index, section, zoom);
    if (width < section.geometry.width) {
      widths.set(section.object.id, width);
    }
  }

  return widths;
}

export function canvasCaptionLayout(
  index: SceneIndex,
  objects: readonly ProjectedCanvasObject[],
  zoom: number,
): CaptionLayout {
  const sectionWidths = sectionCaptionWidths(index, objects, zoom);
  return { sectionWidths };
}
