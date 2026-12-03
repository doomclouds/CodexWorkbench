import assert from "node:assert/strict";
import { inspectImage } from "./board-export-fidelity.mjs";
import { readCanvas } from "./canvas-presentation.mjs";

export async function inspectCanvasObjectPaint(page, studio, id, palette) {
  const { bounds, objects } = await readCanvas(page, studio);
  const box = objects.find((object) => object.id === id)?.box;
  assert.ok(box, "Expected a painted canvas object.");
  const x = Math.max(0, Math.ceil(box.x), Math.ceil(bounds.x));
  const y = Math.max(0, Math.ceil(box.y), Math.ceil(bounds.y));
  const width = Math.floor(Math.min(box.x + box.width, bounds.x + bounds.width)) - x;
  const height = Math.floor(Math.min(box.y + box.height, bounds.y + bounds.height)) - y;
  assert.ok(width > 0 && height > 0, "Expected the object inside the visible canvas.");
  const pixels = await page.screenshot({ clip: { x, y, width, height }, scale: "css" });

  return inspectImage(page, pixels, "image/png", palette);
}
