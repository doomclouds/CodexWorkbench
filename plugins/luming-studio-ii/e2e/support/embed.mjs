import assert from "node:assert/strict";
import { inspectImage } from "./board-export-fidelity.mjs";
import { readCanvas } from "./canvas-presentation.mjs";

export function countCanvasEmbeds(page) {
  return page.locator("[data-canvas-object] iframe").count();
}

export async function inspectEmbedPaint(page, studio, id, palette) {
  const { bounds, objects } = await readCanvas(page, studio);
  const box = objects.find((object) => object.id === id)?.box;
  assert.ok(box, "Expected a painted HTML object.");
  const x = Math.max(0, Math.ceil(box.x), Math.ceil(bounds.x));
  const y = Math.max(0, Math.ceil(box.y), Math.ceil(bounds.y));
  const width = Math.floor(Math.min(box.x + box.width, bounds.x + bounds.width)) - x;
  const height = Math.floor(Math.min(box.y + box.height, bounds.y + bounds.height)) - y;
  assert.ok(width > 0 && height > 0, "Expected HTML inside the visible canvas.");
  const pixels = await page.screenshot({ clip: { x, y, width, height }, scale: "css" });

  return inspectImage(page, pixels, "image/png", palette);
}
