import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { nextLayerOrder, registerDismissableLayer } from './layer-dismiss.js';
import type { LayerDismissReason } from './layer-dismiss.js';
import { anchorElement, placeLayer } from './layer-position.js';
import type { OverlayAlignment, OverlayAnchor, OverlayPlacement } from './layer-position.js';

export type { OverlayAlignment, OverlayAnchor, OverlayPlacement } from './layer-position.js';

export type OverlayCloseReason = LayerDismissReason | 'anchor-hidden';

interface AnchoredLayerOptions {
  open: boolean;
  anchor: OverlayAnchor | null;
  dismissAnchor?: Element | null | undefined;
  placement?: OverlayPlacement;
  align?: OverlayAlignment;
  persistent?: boolean;
  dismissOnFocusOutside?: boolean;
  onRequestClose: (reason: OverlayCloseReason) => void;
}

function trackAnchor(
  root: HTMLDivElement,
  anchor: OverlayAnchor,
  { placement, align }: { placement: OverlayPlacement; align?: OverlayAlignment },
  view: Window & typeof globalThis,
  onHidden: () => void,
) {
  const element = anchorElement(anchor);
  let intersecting = true;
  let hidden = false;
  let frame: number | undefined;

  function renderPosition() {
    const present = !element || element.isConnected;
    const placed = present && intersecting && placeLayer(root, anchor, placement, view, align);
    root.style.visibility = placed ? 'visible' : 'hidden';
    if (!placed && !hidden) {
      onHidden();
    }
    hidden = !placed;
  }

  function renderFrame() {
    frame = undefined;
    renderPosition();
  }

  function schedule() {
    if (typeof view.requestAnimationFrame !== 'function') {
      renderPosition();
      return;
    }
    frame ??= view.requestAnimationFrame(renderFrame);
  }

  function onScroll({ target }: Event) {
    if (target instanceof view.Element && !target.contains(element)) {
      return;
    }

    schedule();
  }

  const resize =
    typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(schedule) : null;
  const mutations = new view.MutationObserver((records) => {
    if (
      !resize ||
      !element?.isConnected ||
      records.some((record) => !root.contains(record.target))
    ) {
      schedule();
    }
  });
  const intersection =
    typeof view.IntersectionObserver === 'function'
      ? new view.IntersectionObserver((entries) => {
          intersecting = entries[0]?.isIntersecting ?? true;
          schedule();
        })
      : null;

  resize?.observe(root);
  if (element) {
    resize?.observe(element);
    intersection?.observe(element);
    mutations.observe(element.ownerDocument.documentElement, { childList: true, subtree: true });
  }
  view.addEventListener('resize', schedule);
  view.addEventListener('scroll', onScroll, true);
  view.visualViewport?.addEventListener('resize', schedule);
  view.visualViewport?.addEventListener('scroll', schedule);
  renderPosition();

  return () => {
    resize?.disconnect();
    mutations.disconnect();
    intersection?.disconnect();
    view.removeEventListener('resize', schedule);
    view.removeEventListener('scroll', onScroll, true);
    view.visualViewport?.removeEventListener('resize', schedule);
    view.visualViewport?.removeEventListener('scroll', schedule);
    if (frame !== undefined) {
      view.cancelAnimationFrame(frame);
    }
  };
}

export function useAnchoredLayer({
  open,
  anchor,
  dismissAnchor,
  placement = 'bottom',
  align,
  persistent = false,
  dismissOnFocusOutside = false,
  onRequestClose,
}: AnchoredLayerOptions) {
  const root = useRef<HTMLDivElement>(null);
  const currentOpening = useRef<number | undefined>(undefined);
  const requestClose = useEffectEvent(onRequestClose);

  useLayoutEffect(() => {
    const element = root.current;
    if (!open) {
      currentOpening.current = undefined;
      return;
    }

    const openingOrder = (currentOpening.current ??= nextLayerOrder());

    if (!anchor) {
      requestClose('anchor-hidden');
      return;
    }
    if (!element) {
      return;
    }

    const view = element.ownerDocument.defaultView;
    if (!view) {
      element.style.visibility = 'hidden';
      requestClose('anchor-hidden');
      return;
    }

    const disposePosition = trackAnchor(element, anchor, { placement, align }, view, () =>
      requestClose('anchor-hidden'),
    );
    const disposeDismiss = registerDismissableLayer({
      root: element,
      anchor: dismissAnchor ?? anchorElement(anchor),
      openingOrder,
      persistent,
      dismissOnFocusOutside,
      dismiss: (reason) => requestClose(reason),
    });

    return () => {
      disposeDismiss();
      disposePosition();
    };
  }, [open, anchor, dismissAnchor, placement, align, persistent, dismissOnFocusOutside]);

  return root;
}
