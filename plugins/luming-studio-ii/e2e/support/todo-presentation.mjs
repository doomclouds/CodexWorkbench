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

    return {
      zoom,
      title: measure(selectors.title),
      count: measure(selectors.count),
      task: measure(selectors.task),
      row: measure(selectors.row),
      checkbox: measure(selectors.checkbox),
      checkboxHit: measure(selectors.checkboxHit),
      add: measure(selectors.add),
    };
  });
}
