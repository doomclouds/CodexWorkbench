function luminance([red, green, blue]) {
  function linear(channel) {
    const component = channel / 255;

    return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  }

  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

export async function readWorkKindPalette(scope, surface) {
  const selector = {
    create: ".studio-workbench-create-art",
    library: ".studio-workbench-card-icon",
    recycle: ".studio-recycle-card-icon",
    menu: ".studio-work-type-icon",
  }[surface];
  const samples = await scope.locator(selector).evaluateAll((swatches) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d");
    function sample(layerColors) {
      context.clearRect(0, 0, 1, 1);
      for (const color of layerColors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }

      return [...context.getImageData(0, 0, 1, 1).data];
    }

    const samples = [];
    for (const swatch of swatches) {
      const color = getComputedStyle(swatch).backgroundColor;
      const icon = swatch.matches("svg") ? swatch : swatch.querySelector("svg");
      const kind = swatch.closest("[data-work-kind]")?.getAttribute("data-work-kind");
      if (!context || !icon || !kind) {
        continue;
      }

      const style = getComputedStyle(icon);
      const ink = style.stroke === "none" ? style.color : style.stroke;
      const layers = [];
      for (let element = swatch; element; element = element.parentElement) {
        layers.unshift(getComputedStyle(element).backgroundColor);
      }
      const bg = sample(layers);
      const fg = sample([...layers, ink]);
      samples.push({ kind, color, ink, bg, fg });
    }

    return samples;
  });

  return Object.fromEntries(
    samples.map(({ kind, color, ink, bg, fg }) => {
      const foreground = luminance(fg);
      const background = luminance(bg);
      const contrast =
        (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);

      return [kind, { color, ink, contrast: Math.round(contrast * 100) / 100, alpha: bg[3] }];
    }),
  );
}

export function readCreateWorkState(button) {
  return button.evaluate((element) => {
    const tile = element.querySelector(".studio-workbench-create-art");
    const buttonStyle = getComputedStyle(element);
    const artStyle = getComputedStyle(tile);
    return {
      focused: element.matches(":focus-visible"),
      focusRing: buttonStyle.outlineStyle !== "none" && parseFloat(buttonStyle.outlineWidth) > 0,
      art: {
        background: artStyle.backgroundColor,
        border: artStyle.borderTopColor,
        filter: artStyle.filter,
        shadow: artStyle.boxShadow,
        transform: artStyle.transform,
      },
    };
  });
}

export async function readPressedWorkKind(page, control) {
  const box = await control.boundingBox();
  if (!box) {
    throw new Error("No visible create control to press.");
  }

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  try {
    const state = await readCreateWorkState(control);
    const palette = await readWorkKindPalette(page, "create");

    return { state, palette };
  } finally {
    await page.mouse.move(1, 1);
    await page.mouse.up();
  }
}
