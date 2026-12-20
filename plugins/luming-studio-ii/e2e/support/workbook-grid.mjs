import assert from "node:assert/strict";

export function pressFormulaOnRefocus(formula, key, modifiers) {
  return formula.evaluate(
    async (field, options) => {
      field.blur();
      field.focus();
      const event = new KeyboardEvent("keydown", { ...options, bubbles: true, cancelable: true });
      field.dispatchEvent(event);
      await new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });

      return event.defaultPrevented;
    },
    { key, code: key, ...modifiers },
  );
}

export async function pasteWorkbookMatrix(page, studio, rows) {
  const { origin, hostname, protocol } = new URL(studio.url);
  assert.equal(hostname, "127.0.0.1");
  assert.equal(protocol, "http:");
  assert.equal(new URL(page.url()).origin, origin);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  const tsv = rows.map((row) => row.join("\t")).join("\n");
  await page.evaluate((text) => navigator.clipboard.writeText(text), tsv);
  await page.keyboard.press("ControlOrMeta+v");
}

async function workbookSelectionPoint(page) {
  const marker = page.locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected");
  await marker.waitFor({ state: "visible", timeout: 5_000 });
  const box = await marker.boundingBox();
  assert.ok(box, "The selected workbook cell must have visible bounds.");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function focusWorkbookSelection(page) {
  const { x, y } = await workbookSelectionPoint(page);
  await page.mouse.click(x, y);
}

export function readWorkbookViewport(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".fortune-sheet-canvas");
    const sheet = canvas?.getBoundingClientRect();
    return {
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      canvasHeight: sheet?.height ?? 0,
      canvasWidth: sheet?.width ?? 0,
    };
  });
}

export function readWorkbookStatisticLayout(page) {
  return page.locator(".luckysheet-sheet-selection-calInfo").evaluate((bar) => {
    const parts = Array.from(bar.children, (item) => {
      const range = document.createRange();
      range.selectNodeContents(item);
      return range.getBoundingClientRect();
    });
    const bounds = bar.getBoundingClientRect();
    return {
      count: parts.length,
      left: parts[0].left,
      right: parts.at(-1).right,
      gap: Math.min(...parts.slice(1).map((rect, index) => rect.left - parts[index].right)),
      x: bounds.left + bounds.width / 2,
      y: bounds.top + bounds.height / 2,
      viewport: window.innerWidth,
    };
  });
}

export async function filterWorkbookColumn(page, column, excluded) {
  const options = page.locator(".luckysheet-filter-options");
  if (!(await options.nth(column).isVisible())) {
    await page
      .getByRole("button", { name: /^排序和筛选/u })
      .first()
      .click();
    await page.getByText("筛选", { exact: true }).click();
  }
  await options.nth(column).click();
  const menu = page.locator(".fortune-filter-menu");
  for (const value of excluded) {
    const item = menu.locator(".select-item").filter({
      has: page.getByText(value, { exact: true }),
    });
    await item.getByRole("checkbox").uncheck();
  }
  await menu.getByText(/确\s*认/u).click();
}

export async function findWorkbookCell(page, text) {
  await focusWorkbookSelection(page);
  await page.keyboard.press("ControlOrMeta+f");
  const dialog = page.locator(".fortune-search-replace");
  await dialog.getByRole("textbox").first().fill(text);
  await dialog.getByText("查找下一个", { exact: true }).click();
  await dialog.locator(".fortune-modal-dialog-icon-close").click();
}

export async function frozenWorkbookRule(page) {
  return page.locator(".fortune-rows-freeze-handle").boundingBox();
}

export async function chooseWorkbookDropdownValue(page, value) {
  const list = await openWorkbookDropdown(page);
  await list.getByText(value, { exact: true }).click();
}

export async function openWorkbookDropdown(page) {
  await focusWorkbookSelection(page);
  await page.locator("#luckysheet-dataVerification-dropdown-btn").click();
  return page.locator("#luckysheet-dataVerification-dropdown-List");
}

export async function openWorkbookDropdownByKey(page) {
  await page.keyboard.press("Alt+ArrowDown");
  return page.locator("#luckysheet-dataVerification-dropdown-List");
}

export async function sampleWorkbookDropdownGlyph(page, rowOffset = 0) {
  const marker = page.locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected");
  await marker.waitFor({ state: "visible" });
  const box = await marker.boundingBox();
  assert.ok(box, "The worksheet selection is required to sample its dropdown indicator.");
  const clip = {
    x: Math.floor(box.x + box.width - 18),
    y: Math.floor(box.y + (rowOffset + 0.5) * box.height - 5),
    width: 14,
    height: 10,
  };
  const image = await page.screenshot({ clip, scale: "css", animations: "disabled" });
  return page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = "data:image/png;base64," + data;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0);
    const pixels = context.getImageData(0, 0, picture.width, picture.height).data;
    let darkInk = 0;
    for (let pixel = 0; pixel < pixels.length; pixel += 4) {
      if (Math.max(pixels[pixel], pixels[pixel + 1], pixels[pixel + 2]) < 150) {
        darkInk += 1;
      }
    }
    return { width: picture.width, height: picture.height, darkInk };
  }, image.toString("base64"));
}

export async function sampleWorkbookToolbarGlyph(page, control, { tooltip = false } = {}) {
  const glyph = tooltip ? control : control.locator("svg:has(> use)").first();
  const bounds = await glyph.boundingBox();
  assert.ok(bounds && bounds.width >= 8, "The toolbar glyph must be visible to sample its paint.");
  const insetX = tooltip ? 8 : 1;
  const insetY = tooltip ? 4 : 1;
  const clip = {
    x: Math.ceil(bounds.x + insetX),
    y: Math.ceil(bounds.y + insetY),
    width: Math.floor(bounds.width - 2 * insetX - 1),
    height: Math.floor(bounds.height - 2 * insetY - 1),
  };
  const image = await page.screenshot({ clip, scale: "css", animations: "disabled" });
  const colors = await page.evaluate(async (data) => {
    const picture = new Image();
    picture.src = "data:image/png;base64," + data;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0);
    const pixels = context.getImageData(0, 0, picture.width, picture.height).data;
    const palette = new Map();
    for (let index = 0; index < pixels.length; index += 4) {
      const color = Array.from(pixels.slice(index, index + 3)).join(",");
      palette.set(color, (palette.get(color) ?? 0) + 1);
    }

    function luminance(color) {
      const [red, green, blue] = color.split(",").map((value) => {
        const channel = Number(value) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });

      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    }

    const [background] = [...palette].sort((first, second) => second[1] - first[1])[0];
    const base = luminance(background);
    let contrast = 1;
    let contrastingPixels = 0;
    for (const [color, count] of palette) {
      const ink = luminance(color);
      const ratio = (Math.max(base, ink) + 0.05) / (Math.min(base, ink) + 0.05);
      contrast = Math.max(contrast, ratio);
      if (ratio >= 4.5) {
        contrastingPixels += count;
      }
    }

    const crossingRows = [];
    for (let row = 0; row < picture.height; row += 1) {
      const left = row * picture.width * 4;
      const right = left + (picture.width - 1) * 4;
      const changed = (index) => pixels.slice(index, index + 3).join(",") !== background;
      if (changed(left) && changed(right)) {
        crossingRows.push(row);
      }
    }
    return { background, contrast, contrastingPixels, crossingRows };
  }, image.toString("base64"));

  if (tooltip) {
    return colors;
  }

  const state = await control.evaluate((element) => ({
    hovered: element.matches(":hover"),
    focused: element.matches(":focus-visible"),
    pressed: element.getAttribute("aria-pressed"),
  }));

  return {
    background: colors.background,
    contrast: colors.contrast,
    contrastingPixels: colors.contrastingPixels,
    ...state,
  };
}

async function ledgerPointerPoint(page, row, column) {
  const grid = await page.locator(".fortune-cell-area").boundingBox();
  const rule = await frozenWorkbookRule(page);
  assert.ok(grid && rule, "The initialized grid and frozen first row must be visible.");
  const columns = [0, 235, 360, 520, 680, 840];
  const rowHeight = rule.y - grid.y + rule.height / 2;
  return { x: grid.x + columns[column - 1] + 35, y: grid.y + (row - 0.5) * rowHeight };
}

export async function clickLedgerCell(page, row, column, surface = page) {
  const point = await ledgerPointerPoint(surface, row, column);
  await page.mouse.click(point.x, point.y);
}

export async function hoverLedgerCell(page, row, column, surface = page) {
  const point = await ledgerPointerPoint(surface, row, column);
  await page.mouse.move(point.x, point.y);
  return point;
}

export async function hoverSelectedWorkbookCell(page) {
  const point = await workbookSelectionPoint(page);
  await page.mouse.move(point.x, point.y);
  return point;
}

export async function readWorkbookContextFeedback(surface, pointer) {
  const grid = surface.locator(".fortune-cell-area");
  const bounds = await grid.boundingBox();
  assert.ok(bounds, "The worksheet grid must be visible.");

  return grid.evaluate(
    (element, offset) => {
      const { left, top } = element.getBoundingClientRect();
      const x = left + offset.x;
      const y = top + offset.y;
      const target = element.ownerDocument.elementFromPoint(x, y);
      const canvas = element.closest(".fortune-sheet-container")?.querySelector("canvas");
      const marker = element.ownerDocument.querySelector(".workbook-context-target");
      const label = marker?.querySelector(".workbook-context-target__label");
      const frame = marker?.getBoundingClientRect();
      const style = marker ? getComputedStyle(marker) : undefined;
      const visible = marker?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

      return {
        cursor: target ? getComputedStyle(target).cursor : "",
        canvasCursor: canvas ? getComputedStyle(canvas).cursor : "",
        hitsCanvas: target instanceof HTMLCanvasElement,
        label: visible ? (label?.textContent ?? "") : "",
        locked: marker?.getAttribute("data-locked") === "true",
        outlined:
          !!visible &&
          (parseFloat(style.outlineWidth) > 0 || parseFloat(style.borderTopWidth) > 0) &&
          frame.width > 0 &&
          frame.height > 0,
        coversPointer:
          !!visible && x >= frame.left && x <= frame.right && y >= frame.top && y <= frame.bottom,
      };
    },
    { x: pointer.x - bounds.x, y: pointer.y - bounds.y },
  );
}

export async function dragLedgerCells(page, from, to, surface = page) {
  const start = await ledgerPointerPoint(surface, from.row, from.column);
  const end = await ledgerPointerPoint(surface, to.row, to.column);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    await page.mouse.move(end.x, end.y, { steps: 12 });
  } finally {
    await page.mouse.up();
  }
}

async function grantWorkbookClipboard(page, studio) {
  const { origin, hostname } = new URL(studio.url);
  assert.equal(hostname, "127.0.0.1");
  assert.equal(new URL(page.url()).origin, origin);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
}

export async function copyWorkbookSelection(page, studio) {
  await grantWorkbookClipboard(page, studio);
  await page.keyboard.press("ControlOrMeta+c");
  return page.evaluate(() => navigator.clipboard.readText());
}

export async function readWorkbookContextPlacement(page, dialog, surface = page) {
  const target = await surface
    .locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected")
    .boundingBox();
  const popover = await dialog.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(target && popover && viewport, "The selected cells and note must be visible.");
  const dx = Math.max(0, target.x - popover.x - popover.width, popover.x - target.x - target.width);
  const dy = Math.max(
    0,
    target.y - popover.y - popover.height,
    popover.y - target.y - target.height,
  );
  const overlaps = dx === 0 && dy === 0;
  const inside =
    popover.x >= 0 &&
    popover.y >= 0 &&
    popover.x + popover.width <= viewport.width + 1 &&
    popover.y + popover.height <= viewport.height + 1;
  const modal = await dialog.evaluate((element) =>
    element.matches("dialog:modal,[aria-modal=true]"),
  );

  return { target, popover, viewport, gap: Math.hypot(dx, dy), overlaps, inside, modal };
}

export async function prepareWorkbookContextClipboard(page, studio) {
  await grantWorkbookClipboard(page, studio);
  await page.evaluate(() =>
    navigator.clipboard.writeText("Studio E2E clipboard before attachment"),
  );

  return () => page.evaluate(() => navigator.clipboard.readText());
}

export function readWorkbookContextFocus(page) {
  return page.evaluate(() => {
    const active = document.activeElement;
    const sheet = document.querySelector(".fortune-sheet-overlay");
    const marker = document.querySelector(
      "#luckysheet-cell-selected-boxs .luckysheet-cell-selected",
    );
    const area = marker?.getBoundingClientRect();
    return {
      active: active?.tagName,
      className: active?.getAttribute("class"),
      label: active?.getAttribute("aria-label"),
      sheet: Boolean(sheet && active && sheet.contains(active)),
      selection: area ? { x: area.x, y: area.y, width: area.width, height: area.height } : null,
    };
  });
}

export async function readSelectedCellWidth(page) {
  const box = await page
    .locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected")
    .boundingBox();
  assert.ok(box, "The selected cell must have a measured width.");
  return box.width;
}

export async function widenSelectedCellColumn(page, delta) {
  const columnHeader = await page.locator(".fortune-col-header").boundingBox();
  const cell = await page
    .locator("#luckysheet-cell-selected-boxs .luckysheet-cell-selected")
    .boundingBox();
  assert.ok(columnHeader && cell, "The grid and selected column must both be visible.");
  const y = columnHeader.y + columnHeader.height / 2;
  await page.mouse.move(cell.x + cell.width - 4, y);
  const grip = await page.locator(".fortune-cols-change-size").boundingBox();
  assert.ok(grip, "The actual worksheet column resize grip must be visible.");
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + delta, y, { steps: 10 });
  } finally {
    await page.mouse.up();
  }
}

export async function clickWorkbookOptionTrailingEdge(page, option) {
  const bounds = await option.boundingBox();
  assert.ok(bounds, "The worksheet validation option must be visible.");
  await page.mouse.click(bounds.x + bounds.width - 3, bounds.y + bounds.height / 2);
}

export async function openWorkbookContextMenu(page, target) {
  const point = await workbookSelectionPoint(page);
  if (target === "column") {
    const header = await page.locator(".fortune-col-header").boundingBox();
    assert.ok(header, "The visible column header is required.");
    point.y = header.y + header.height / 2;
  }
  if (target === "row") {
    const header = await page.locator(".fortune-row-header").boundingBox();
    assert.ok(header, "The visible row header is required.");
    point.x = header.x + header.width / 2;
  }
  await page.mouse.click(point.x, point.y, { button: "right" });
  return workbookContextMenu(page);
}

export async function openLedgerContextMenu(page, surface, row, column) {
  const point = await ledgerPointerPoint(surface, row, column);
  await page.mouse.click(point.x, point.y, { button: "right" });
  return workbookContextMenu(surface);
}

function workbookContextMenu(surface) {
  return surface.locator(".fortune-context-menu").filter({
    has: surface.getByText("复制", { exact: true }),
  });
}

export function restWorkbookPointer(page) {
  return page.mouse.move(4, 4);
}

export function readWorkbookChartPaths(page, title) {
  const plot = page.getByRole("img", { name: title + " · 数据图", exact: true });
  return plot
    .locator("svg path")
    .evaluateAll((paths) => paths.map((path) => path.getAttribute("d")));
}

export async function dragWorkbookChart(page, title, delta) {
  const handle = page.getByRole("button", { name: "移动图表 · " + title, exact: true });
  const box = await handle.boundingBox();
  assert.ok(box, "The chart drag handle must have a visible position.");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + delta.x, y + delta.y, { steps: 12 });
  } finally {
    await page.mouse.up();
  }
}

export async function wheelWorkbookGrid(page, delta, steps = 1) {
  const grid = await page.locator(".fortune-cell-area").boundingBox();
  assert.ok(grid, "The workbook grid must be visible.");
  await page.mouse.move(grid.x + 24, grid.y + 120);
  for (let index = 0; index < steps; index += 1) {
    await page.mouse.wheel(delta.x, delta.y);
  }
}

export function readWorkbookChartLayout(page) {
  return page.evaluate(() => {
    const area = document.querySelector(".fortune-cell-area")?.getBoundingClientRect();
    const marker = document.querySelector(
      "#luckysheet-cell-selected-boxs .luckysheet-cell-selected",
    );
    const overlay = document.querySelector(".fortune-sheet-overlay");
    const editor = document.querySelector(".workbook-editor");
    const vertical = editor?.querySelector(".luckysheet-scrollbar-y");
    const horizontal = editor?.querySelector(".luckysheet-scrollbar-x");
    const charts = [...document.querySelectorAll(".workbook-chart")].map((card) => ({
      title: card.getAttribute("aria-label"),
      bounds: card.getBoundingClientRect().toJSON(),
    }));
    const toolbarObstruction = Array.from({ length: 12 }, (_, index) => {
      const x = ((index + 1) * window.innerWidth) / 13;
      const y = (area?.top ?? 12) - 5;
      return Boolean(document.elementFromPoint(x, y)?.closest(".workbook-chart"));
    }).some(Boolean);

    return {
      grid: area?.toJSON(),
      selection: marker?.getBoundingClientRect().toJSON(),
      gridFocused: overlay?.contains(document.activeElement),
      charts,
      toolbarObstruction,
      scrollX: horizontal?.scrollLeft ?? 0,
      scrollY: vertical?.scrollTop ?? 0,
    };
  });
}

export async function openWorkbookFirstColumnEditor(page, row) {
  const grid = await page.locator(".fortune-cell-area").boundingBox();
  const rule = await frozenWorkbookRule(page);
  assert.ok(grid && rule, "The worksheet and first-row freeze rule must have visible bounds.");
  const firstRowHeight = rule.y - grid.y + rule.height / 2;
  await page.mouse.dblclick(grid.x + 16, grid.y + (row - 0.5) * firstRowHeight);
  return page.locator("#luckysheet-rich-text-editor");
}

export async function openWorkbookCellEditor(page, point) {
  const grid = page.locator(".fortune-cell-area");
  await grid.waitFor({ state: "visible" });
  const bounds = await grid.boundingBox();
  assert.ok(bounds, "The worksheet must be visible before double-clicking.");
  await page.mouse.dblclick(bounds.x + point.x, bounds.y + point.y);
  return page.locator("#luckysheet-rich-text-editor");
}

export function readWorkbookInlineEditor(editor) {
  return editor.evaluate((input) => {
    const frame = input.parentElement;
    const marker = input
      .closest(".fortune-sheet-overlay")
      ?.querySelector(".luckysheet-cell-selected");

    if (!frame || !marker) {
      throw new Error("The cell editing frame and selection must exist.");
    }

    const bounds = input.getBoundingClientRect();
    const frameBounds = frame.getBoundingClientRect();
    const selected = marker.getBoundingClientRect();
    const textRange = document.createRange();
    textRange.selectNodeContents(input);
    const textBounds = textRange.getBoundingClientRect();
    const fieldPaint = getComputedStyle(input);
    const framePaint = getComputedStyle(frame);
    const selectedPaint = getComputedStyle(marker);
    return {
      fieldHeight: bounds.height,
      frameHeight: frameBounds.height,
      selectedHeight: selected.height,
      frameWidth: frameBounds.width,
      selectedWidth: selected.width,
      centerOffset: Math.abs(
        textBounds.y + textBounds.height / 2 - frameBounds.y - frameBounds.height / 2,
      ),
      fieldOutline: fieldPaint.outlineStyle,
      frameOutline: framePaint.outlineStyle,
      markerVisibility: selectedPaint.visibility,
      alignment: fieldPaint.textAlign,
      font: fieldPaint.fontFamily,
      scrollHeight: input.scrollHeight,
      clientHeight: input.clientHeight,
    };
  });
}

export function readWorkbookControlPaint(control, placeholder = false, leafText, stroke = false) {
  return control.evaluate(
    (element, { placeholderColor, text, paintStroke }) => {
      function textLeaf() {
        if (!text) {
          return element;
        }

        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (node.textContent.trim() === text && parent.getClientRects().length) {
            return parent;
          }
        }
        throw new Error("Visible text leaf not found: " + text);
      }

      const content = paintStroke ? element.querySelector("svg > g > path") : textLeaf();
      if (!content) {
        throw new Error("Visible border sample path not found.");
      }

      const layers = [];
      for (let box = content; box; box = box.parentElement) {
        const styles = getComputedStyle(box);
        layers.push({ background: styles.backgroundColor, opacity: Number(styles.opacity) });
      }

      function makePixel() {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        return { canvas, context };
      }

      function paint(context, color) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }

      const foreground = getComputedStyle(content, placeholderColor ? "::placeholder" : null);
      function composite(drawText) {
        let current = makePixel();
        paint(current.context, layers[0].background);
        if (drawText) {
          if (paintStroke) {
            current.context.globalAlpha = Number(foreground.strokeOpacity);
            paint(current.context, foreground.stroke);
          } else {
            current.context.globalAlpha = placeholderColor ? Number(foreground.opacity) : 1;
            paint(current.context, foreground.color);
          }
        }
        for (const [index, layer] of layers.slice(1).entries()) {
          const underneath = makePixel();
          paint(underneath.context, layer.background);
          underneath.context.globalAlpha = layers[index].opacity;
          underneath.context.drawImage(current.canvas, 0, 0);
          current = underneath;
        }

        const page = makePixel();
        paint(page.context, "white");
        page.context.globalAlpha = layers.at(-1).opacity;
        page.context.drawImage(current.canvas, 0, 0);
        return Array.from(page.context.getImageData(0, 0, 1, 1).data).slice(0, 3);
      }

      const background = composite(false);
      const textColor = composite(true);

      function luminance(color) {
        const channels = color.slice(0, 3).map((channel) => {
          const normalized = channel / 255;
          return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
        });

        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      }

      const luminances = [luminance(textColor), luminance(background)];
      return {
        text,
        textColor,
        background,
        contrast: (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05),
        focused: document.activeElement === element,
        ...(paintStroke && {
          stroke: foreground.stroke,
          strokeWidth: parseFloat(foreground.strokeWidth),
          strokeDasharray: foreground.strokeDasharray.match(/[\d.]+/gu)?.map(Number) ?? [],
          hovered: element.matches(":hover"),
          focusVisible: element.matches(":focus-visible"),
        }),
        disabled: Boolean(
          content.closest(':disabled,[aria-disabled="true"],[data-disabled="true"]'),
        ),
      };
    },
    { placeholderColor: placeholder, text: leafText, paintStroke: stroke },
  );
}

export function workbookBorderControls(page) {
  const popup = page.locator(".fortune-toolbar-combo-popup");
  const variant = (label) =>
    popup.locator(".fortune-border-select-option").filter({ hasText: label });
  const style = variant("边框样式");
  const color = variant("边框颜色");
  const lines = style.locator(".fortune-border-style-picker-menu");
  return {
    style,
    color,
    sample: (dasharray) =>
      lines.filter({ has: page.locator('path[stroke-dasharray="' + dasharray + '"]') }),
    preview: style.locator(".fortune-border-style-preview"),
    swatch: color.locator(".fortune-border-color-preview"),
    colorChoice: color.locator('.fortune-toolbar-color-picker-item[style*="rgb(180, 95, 6)"]'),
    stroke: (sample) => readWorkbookControlPaint(sample, false, undefined, true),
  };
}

export function workbookValidationDialog(page) {
  return page.locator("#fortune-data-verification");
}

export async function captureChartPickerInterior(page) {
  const picker = page.locator(".workbook-chart-picker");
  const box = await picker.boundingBox();
  assert.ok(box, "The chart chooser must be visible to compare its contents.");
  return page.screenshot({
    clip: { x: box.x + 5, y: box.y + 5, width: box.width - 10, height: box.height - 10 },
    animations: "disabled",
    caret: "hide",
    scale: "css",
  });
}

export function readChartPickerOverlap(page) {
  return page.evaluate(() => {
    const marker = document.querySelector(
      "#luckysheet-cell-selected-boxs .luckysheet-cell-selected",
    );
    const selection = marker?.getBoundingClientRect();
    if (!selection) {
      return [];
    }

    return [...document.querySelectorAll(".workbook-chart-picker__options button")].map((tile) => {
      const box = tile.getBoundingClientRect();
      const sample = [selection.top, selection.bottom].find((y) => y > box.top && y < box.bottom);
      const left = Math.max(selection.left, box.left);
      const right = Math.min(selection.right, box.right);
      const crossed = sample !== undefined && right > left;
      const hit = crossed ? document.elementFromPoint((left + right) / 2, sample) : null;
      return { title: tile.textContent.trim(), crossed, covered: crossed && tile.contains(hit) };
    });
  });
}

export function workbookFindControls(page) {
  const panel = page.locator("#fortune-search-replace");
  return { panel, results: panel.locator("#searchAllbox .boxItem") };
}

export function workbookColorFilterControls(page, column) {
  const filter = page.locator(".luckysheet-filter-options").nth(column);
  const menu = page.locator(".fortune-filter-menu");
  const submenu = page.locator(".luckysheet-filter-bycolor-submenu");
  return {
    filter,
    menu,
    submenu,
    async openColorMenu() {
      await menu.locator(".filter-bycolor-container").hover();
    },
    colorGroup(index) {
      const group = submenu.locator(".color-list").nth(index);
      return {
        checkbox: group.getByRole("checkbox").nth(1),
        swatch: group.locator(".color-label").nth(1),
      };
    },
    valueItem(value) {
      return menu.locator(".select-item").filter({
        has: page.getByText(value, { exact: true }),
      });
    },
    clear: menu.locator(".button-danger"),
  };
}

export async function openWorkbookSizeMenu(page, name) {
  const isRow = name === "height";
  const locator = page.locator(isRow ? ".fortune-row-header" : ".fortune-col-header");
  const position = isRow ? { x: 20, y: 40 } : { x: 590, y: 12 };
  await locator.click({ button: "right", position });
}

export function workbookCustomFormatControls(page) {
  const entry = page.locator(".fortune-toolbar-select-option").filter({
    has: page.getByText("自定义格式", { exact: true }),
  });

  return {
    entry,
    arrow: entry.locator("svg"),
    submenu: entry.locator(".more-format"),
    dialog: page.locator("#luckysheet-search-format"),
  };
}
