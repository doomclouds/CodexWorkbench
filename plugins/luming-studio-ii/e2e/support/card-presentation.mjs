import { readWorkbookControlPaint as readControlPaint } from "./workbook-grid.mjs";

export function readCardCover(boardButton) {
  return boardButton.evaluate((element) => {
    const image = element.querySelector("img");
    const text = element.textContent;
    if (image?.complete && image.naturalWidth > 0) {
      return {
        state: "ready",
        width: image.naturalWidth,
        height: image.naturalHeight,
        padding: getComputedStyle(image).padding,
      };
    }
    if (text.includes("预览暂不可用")) {
      return { state: "failed" };
    }
    if (image || element.querySelector("[data-preview-pending]") || text.includes("正在加载预览")) {
      return { state: "pending" };
    }

    return { state: "empty" };
  });
}

async function observeMenuOpening(locator, openMenu) {
  const capture = await locator.evaluateHandle((trigger) => {
    const openings = [];
    const observer = new MutationObserver(() => {
      if (trigger.getAttribute("aria-expanded") !== "true") {
        return;
      }

      const menu = trigger.ownerDocument.querySelector('[role="menu"]:not([aria-hidden="true"])');
      if (!menu || menu.getAttribute("aria-label") !== trigger.getAttribute("aria-label")) {
        return;
      }

      const style = getComputedStyle(menu);
      const [x, y] = style.transformOrigin.split(" ").map(parseFloat);
      const anchor = trigger.getBoundingClientRect();
      const animation = menu
        .getAnimations()
        .find((item) => item.animationName === style.animationName);
      const frames = animation?.effect.getKeyframes() ?? [];
      openings.push({
        duration: style.animationDuration,
        easing: style.animationTimingFunction,
        origin: { x, y },
        center: anchor.left + anchor.width / 2 - parseFloat(style.left),
        frames: frames.map(({ offset, opacity, scale }) => ({
          offset,
          opacity: opacity ?? style.opacity,
          scale,
        })),
      });
    });
    observer.observe(trigger, { attributeFilter: ["aria-expanded"] });
    return () => {
      observer.disconnect();
      return openings;
    };
  });
  let openings;
  try {
    await openMenu();
  } finally {
    openings = await capture.evaluate((stop) => stop());
    await capture.dispose();
  }

  return openings;
}

export function readControlPresentation(locator, { textContrast = false, openMenu } = {}) {
  if (openMenu) {
    return observeMenuOpening(locator, openMenu);
  }
  if (textContrast) {
    return readControlPaint(locator);
  }

  return locator.evaluate((element) => {
    let shown = true;
    let background = "rgba(0, 0, 0, 0)";
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      const concealed = style.display === "none" || style.visibility !== "visible";
      if (concealed || Number(style.opacity) === 0) {
        shown = false;
      }
      if (background === "rgba(0, 0, 0, 0)") {
        background = style.backgroundColor;
      }
    }

    return {
      shown,
      foreground: getComputedStyle(element).color,
      background,
    };
  });
}
