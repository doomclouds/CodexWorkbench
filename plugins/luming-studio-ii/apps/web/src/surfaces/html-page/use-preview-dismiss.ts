import { useEffect, useEffectEvent } from 'react';

export function usePreviewDismiss(
  anchor: Element | null | undefined,
  onDismiss: (reason: 'outside-press') => void,
  enabled = true,
) {
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const frame = anchor?.closest('.studio-html-page')?.querySelector('iframe');
    const view = frame?.ownerDocument.defaultView;
    if (!frame || !view) {
      return;
    }

    let timer: number | undefined;
    function checkFocus() {
      view?.clearTimeout(timer);
      timer = view?.setTimeout(() => {
        if (frame?.isConnected && frame.ownerDocument.activeElement === frame) {
          dismiss('outside-press');
        }
      }, 0);
    }

    view.addEventListener('blur', checkFocus);
    return () => {
      view.removeEventListener('blur', checkFocus);
      view.clearTimeout(timer);
    };
  }, [anchor, enabled]);
}
