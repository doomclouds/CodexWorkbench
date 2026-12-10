export type LayerDismissReason = 'escape' | 'outside-press' | 'outside-focus';

export interface DismissableLayer {
  root: HTMLDivElement;
  anchor: Element | null;
  priority: number;
  openingOrder: number;
  persistent: boolean;
  dismissOnFocusOutside: boolean;
  escapeWithinLayer: boolean;
  dismiss: (reason: LayerDismissReason) => void;
}

interface DismissScope {
  layers: Set<DismissableLayer>;
  dispose(): void;
}

const scopes = new WeakMap<Document, DismissScope>();
let openingOrder = 0;

export function nextLayerOrder() {
  openingOrder += 1;
  return openingOrder;
}

function eventElement(document: Document, target: EventTarget | null): Element | null {
  const ElementType = document.defaultView?.Element;
  if (ElementType && target instanceof ElementType) {
    return target;
  }

  return document.activeElement;
}

function modalOf(target: Element | null) {
  return target?.closest('dialog[open]') ?? null;
}

function available(root: HTMLElement) {
  return (
    root.isConnected &&
    root.style.visibility !== 'hidden' &&
    !root.closest('[hidden], [inert], dialog:not([open])')
  );
}

function takesPriority(layer: DismissableLayer, previous: DismissableLayer | undefined) {
  if (!previous) {
    return true;
  }
  if (layer.priority !== previous.priority) {
    return layer.priority > previous.priority;
  }

  return layer.openingOrder > previous.openingOrder;
}

function topLayer(
  layers: Set<DismissableLayer>,
  target: Element | null,
  reason: LayerDismissReason,
) {
  const modal = modalOf(target);
  let top: DismissableLayer | undefined;
  for (const layer of layers) {
    const sameScope = modalOf(layer.root) === modal;
    const higher = takesPriority(layer, top);
    const acceptsTarget =
      reason !== 'escape' || !layer.escapeWithinLayer || layer.root.contains(target);
    const eligible = sameScope && acceptsTarget;

    if (eligible && higher && available(layer.root)) {
      top = layer;
    }
  }

  return top;
}

function createScope(document: Document): DismissScope {
  const layers = new Set<DismissableLayer>();
  const view = document.defaultView;
  let focusCheck: number | undefined;

  function handleEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) {
      return;
    }

    const layer = topLayer(layers, eventElement(document, event.target), 'escape');
    if (!layer) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      layer.dismiss('escape');
    }
  }

  function dismissOutside(target: Element | null, reason: 'outside-press' | 'outside-focus') {
    const layer = topLayer(layers, target, reason);
    if (!layer || layer.persistent) {
      return;
    }
    if (reason === 'outside-focus' && !layer.dismissOnFocusOutside) {
      return;
    }

    if (!layer.root.contains(target) && !layer.anchor?.contains(target)) {
      layer.dismiss(reason);
    }
  }

  function handlePointerDown(event: PointerEvent) {
    if (!event.defaultPrevented) {
      dismissOutside(eventElement(document, event.target), 'outside-press');
    }
  }

  function handleFocus(event: FocusEvent) {
    dismissOutside(eventElement(document, event.target), 'outside-focus');
  }

  function handleWindowBlur() {
    view?.clearTimeout(focusCheck);
    focusCheck = view?.setTimeout(() => {
      const active = document.activeElement;
      if (active?.localName === 'iframe') {
        dismissOutside(active, 'outside-focus');
      }
    }, 0);
  }

  function dispose() {
    document.removeEventListener('keydown', handleEscape, true);
    document.removeEventListener('pointerdown', handlePointerDown, true);
    document.removeEventListener('focusin', handleFocus, true);
    view?.removeEventListener('blur', handleWindowBlur);
    view?.clearTimeout(focusCheck);
  }

  document.addEventListener('keydown', handleEscape, true);
  document.addEventListener('pointerdown', handlePointerDown, true);
  document.addEventListener('focusin', handleFocus, true);
  view?.addEventListener('blur', handleWindowBlur);

  return { layers, dispose };
}

export function registerDismissableLayer(layer: DismissableLayer) {
  const document = layer.root.ownerDocument;
  const scope = scopes.get(document) ?? createScope(document);
  scopes.set(document, scope);
  scope.layers.add(layer);

  return () => {
    scope.layers.delete(layer);
    if (scope.layers.size === 0) {
      scope.dispose();
      scopes.delete(document);
    }
  };
}
