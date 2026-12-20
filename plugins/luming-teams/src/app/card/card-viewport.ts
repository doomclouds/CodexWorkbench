const hostResizeGraceMs = 500;

export function observeCardViewport(container: HTMLElement) {
  const viewport = container.ownerDocument.documentElement;
  const view = container.ownerDocument.defaultView;
  if (!view) {
    return;
  }

  let timeout: number | undefined;

  viewport.dataset.cardAutoSizing = '';

  const update = () => {
    const scrollbarEnabled = viewport.dataset.cardAutoSizing === undefined;
    if (scrollbarEnabled) {
      viewport.dataset.cardAutoSizing = '';
    }

    const fullWidthHeight = Math.ceil(container.getBoundingClientRect().height);
    if (fullWidthHeight <= view.innerHeight) {
      view.clearTimeout(timeout);
      timeout = undefined;
    } else if (scrollbarEnabled) {
      delete viewport.dataset.cardAutoSizing;
    } else {
      timeout ??= view.setTimeout(() => {
        delete viewport.dataset.cardAutoSizing;
      }, hostResizeGraceMs);
    }
  };

  new ResizeObserver(update).observe(container);
  view.addEventListener('resize', update);
}
