import assert from "node:assert/strict";

export async function readWorkbookWrapPaint(page) {
  const marker = page.locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected");
  await marker.waitFor({ state: "visible" });
  const box = await marker.boundingBox();
  assert.ok(box, "The selected worksheet cell must be visible.");
  const clip = {
    x: Math.ceil(box.x + 3),
    y: Math.ceil(box.y + 2),
    width: Math.floor(box.width - 7),
    height: Math.floor(box.height - 5),
  };
  const bounds = { width: box.width, height: box.height };
  const image = await page.screenshot({ clip, scale: "css", animations: "disabled" });
  const ink = await page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = "data:image/png;base64," + data;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0);
    const { data: pixels } = context.getImageData(0, 0, picture.width, picture.height);
    const lines = [];
    let last = -3;
    for (let row = 0; row < picture.height; row += 1) {
      let left = picture.width;
      let right = -1;
      for (let column = 0; column < picture.width; column += 1) {
        const pixel = (row * picture.width + column) * 4;
        const [red, green, blue] = pixels.subarray(pixel, pixel + 3);
        if (red > green + 45 && blue > green + 30) {
          left = Math.min(left, column);
          right = column;
        }
      }
      if (right >= 0) {
        if (row - last > 2) {
          lines.push({ first: row, last: row, left, right });
        } else {
          const line = lines.at(-1);
          line.last = row;
          line.left = Math.min(line.left, left);
          line.right = Math.max(line.right, right);
        }
        last = row;
      }
    }
    return lines;
  }, image.toString("base64"));

  return { ...bounds, ink };
}
