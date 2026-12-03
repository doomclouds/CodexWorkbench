import {
  sectionOverview,
  usesSectionOverview,
  type SectionCaptionLayout,
} from './adapters/caption-metrics.js';
import type { CanvasGeometry, CanvasObject, CanvasRect } from './contracts.js';
import type { ProjectedCanvasObject, SceneIndex } from './scene/index.js';
import { rectContainsRect } from './viewport/index.js';

interface CaptionLayout {
  readonly sections: ReadonlyMap<string, SectionCaptionLayout>;
}

function intersects(a: CanvasRect, b: CanvasRect) {
  const x = a.x < b.x + b.width && b.x < a.x + a.width;
  const y = a.y < b.y + b.height && b.y < a.y + a.height;

  return x && y;
}

function sectionBand({ geometry }: ProjectedCanvasObject, zoom: number, lift: number) {
  const { x, y, width } = geometry;

  return { x, y: y - lift / zoom, width, height: sectionOverview.height / zoom };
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

function sectionWidth(
  index: SceneIndex,
  section: ProjectedCanvasObject,
  zoom: number,
  lift: number,
) {
  const { geometry, object } = section;
  const rank = index.getEntry(object.id)?.layer ?? Infinity;
  const caption = sectionBand(section, zoom, lift);
  const neighboringLift = sectionOverview.edgeLift / zoom;
  const candidate = { ...caption };

  for (const entry of index.queryEntries({
    ...caption,
    height: caption.height + neighboringLift,
  })) {
    const neighbor = entry.projected;
    if (neighbor.object.id === object.id) {
      continue;
    }

    const target = neighbor.object;
    const titleBlocks =
      entry.layer < rank &&
      eligibleSection(neighbor, zoom) &&
      intersects(sectionBand(neighbor, zoom, lift), candidate);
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

function sectionCaptionLayout(
  index: SceneIndex,
  objects: readonly ProjectedCanvasObject[],
  zoom: number,
): CaptionLayout['sections'] {
  const positions = new Map<string, SectionCaptionLayout>();
  if (!usesSectionOverview(zoom)) {
    return positions;
  }

  for (const section of objects) {
    if (!eligibleSection(section, zoom)) {
      continue;
    }

    const across = sectionWidth(index, section, zoom, sectionOverview.lift);
    if (across * zoom < sectionOverview.minimumWidth) {
      const width = sectionWidth(index, section, zoom, sectionOverview.edgeLift);
      positions.set(section.object.id, { width, lift: sectionOverview.edgeLift });
    } else if (across < section.geometry.width) {
      positions.set(section.object.id, { width: across, lift: sectionOverview.lift });
    }
  }

  return positions;
}

export function canvasCaptionLayout(
  index: SceneIndex,
  objects: readonly ProjectedCanvasObject[],
  zoom: number,
): CaptionLayout {
  return { sections: sectionCaptionLayout(index, objects, zoom) };
}
