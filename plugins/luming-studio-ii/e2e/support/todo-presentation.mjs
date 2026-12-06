export function readTodoPresentation(card) {
  return card.evaluate((region) => {
    const world = region.closest(".studio-canvas__world");
    const zoom = world ? new DOMMatrixReadOnly(getComputedStyle(world).transform).a : 1;
    const selectors = {
      title: ".studio-object-todo__title > *",
      count: ".studio-object-todo__count",
      task: ".studio-object-todo__task > *",
      row: ".studio-object-todo__row",
      checkbox: ".studio-object-todo__checked > input",
      checkboxHit: "label.studio-object-todo__checked",
      add: ".studio-object-todo__add :is(button,input)",
    };

    function measure(selector) {
      const node = region.querySelector(selector);
      if (!node) {
        return null;
      }

      const { x, y, width, height } = node.getBoundingClientRect();
      const style = getComputedStyle(node);

      return { x, y, width, height, screenFont: Number.parseFloat(style.fontSize) * zoom };
    }

    const scroll = region.querySelector(".studio-object-todo__body > .studio-ui-scroll-region");
    const list = scroll && {
      viewport: measure(".studio-object-todo__body > .studio-ui-scroll-region"),
      offset: scroll.scrollTop,
      rows: [...scroll.querySelectorAll(".studio-object-todo__row")].map((row) => {
        const { x, y, width, height } = row.getBoundingClientRect();
        return { x, y, width, height };
      }),
    };

    return {
      zoom,
      title: measure(selectors.title),
      count: measure(selectors.count),
      task: measure(selectors.task),
      row: measure(selectors.row),
      checkbox: measure(selectors.checkbox),
      checkboxHit: measure(selectors.checkboxHit),
      add: measure(selectors.add),
      list,
    };
  });
}

export function readTodoSavePaint(card, screenshot) {
  return card.evaluate(async (region, png) => {
    const image = new Image();
    image.src = "data:image/png;base64," + png;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);

    const selectors = {
      title: ".studio-object-todo__title > *",
      untouchedTask: '[data-todo-item-id="scope"] .studio-object-todo__task > *',
      untouchedChecked: '[data-todo-item-id="scope"] input[type="checkbox"]',
      untouchedUnchecked: '[data-todo-item-id="notes"] input[type="checkbox"]',
      addTask: ".studio-object-todo__add button",
    };

    async function paint([part, selector]) {
      const element = region.querySelector(selector);
      if (!element) {
        return [part, null];
      }

      const { left, top, right, bottom } = element.getBoundingClientRect();
      const x = Math.ceil(left);
      const y = Math.ceil(top);
      const width = Math.floor(right) - x;
      const height = Math.floor(bottom) - y;
      const pixels = context.getImageData(x, y, width, height).data;
      const digest = await crypto.subtle.digest("SHA-256", pixels);
      return [part, { width, height, pixelHash: new Uint8Array(digest).toHex() }];
    }

    return Object.fromEntries(await Promise.all(Object.entries(selectors).map(paint)));
  }, screenshot.toString("base64"));
}
