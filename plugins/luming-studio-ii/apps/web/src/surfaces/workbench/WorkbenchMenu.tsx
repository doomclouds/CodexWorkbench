import {
  useState,
  useId,
  type MouseEvent,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import { createPortal } from 'react-dom';

interface WorkbenchMenuProps {
  readonly id?: string;
  readonly anchor: HTMLButtonElement;
  readonly label: string;
  readonly initialFocus?: 'first' | 'last' | 'selected' | 'trigger';
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly toolbar?: boolean;
  readonly align?: 'start' | 'end';
}

type ActionAnchor = { readonly button: HTMLButtonElement; readonly focus: 'first' | 'last' };

const unsupported = '当前阶段暂不支持';

export function useActionMenu(
  blocked = false,
  {
    editorOpen = false,
    actionsEnabled = true,
  }: {
    readonly editorOpen?: boolean;
    readonly actionsEnabled?: boolean;
  } = {},
) {
  const id = useId();
  const [anchor, setAnchor] = useState<ActionAnchor>();

  function close() {
    setAnchor(undefined);
  }

  function activate(action?: (button: HTMLButtonElement) => void) {
    if (anchor && !blocked && action) {
      close();
      anchor.button.focus();
      action(anchor.button);
    }
  }

  function item(
    text: string,
    Icon: LucideIcon | undefined,
    action?: (button: HTMLButtonElement) => void,
    danger = false,
  ) {
    const supported = actionsEnabled ? action : undefined;

    return (
      <button
        type="button"
        role="menuitem"
        key={text}
        data-tone={danger ? 'danger' : undefined}
        title={supported ? undefined : unsupported}
        disabled={!supported || blocked}
        onClick={() => activate(supported)}
      >
        {Icon && <Icon size={16} />}
        {text}
      </button>
    );
  }

  function onClick(event: MouseEvent<HTMLButtonElement>) {
    if (!editorOpen) {
      const button = event.currentTarget;
      setAnchor((current) => (current ? undefined : { button, focus: 'first' }));
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (!editorOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      setAnchor({ button: event.currentTarget, focus: event.key === 'ArrowUp' ? 'last' : 'first' });
    }
  }

  return {
    trigger: {
      'aria-haspopup': 'menu' as const,
      'aria-expanded': anchor !== undefined || editorOpen,
      'aria-controls': anchor ? id : undefined,
      disabled: blocked,
      onClick,
      onKeyDown,
    },
    menu: anchor && { id, anchor: anchor.button, initialFocus: anchor.focus, onClose: close },
    activate,
    item,
  };
}

const menuInset = 8;
const menuGap = 6;
const menuKeys = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);

function menuButtons(menu: HTMLDivElement) {
  return [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
}

function focusMenu(menu: HTMLDivElement, policy: WorkbenchMenuProps['initialFocus']) {
  const buttons = menuButtons(menu);
  const selected = menu.querySelector<HTMLButtonElement>(
    'button[aria-checked="true"]:not(:disabled)',
  );
  const target = policy === 'last' ? buttons.at(-1) : buttons[0];

  ((policy === 'selected' ? selected : undefined) ?? target ?? menu).focus();
}

function positionMenu(
  menu: HTMLDivElement,
  anchor: DOMRect,
  host: HTMLElement,
  view: Window,
  align: WorkbenchMenuProps['align'],
) {
  const bounds = host.getBoundingClientRect();
  const left = Math.max(0, bounds.width ? bounds.left : 0);
  const right = Math.min(view.innerWidth, bounds.width ? bounds.right : view.innerWidth);
  const top = Math.max(0, bounds.height ? bounds.top : 0);
  const bottom = Math.min(view.innerHeight, bounds.height ? bounds.bottom : view.innerHeight);
  const maxWidth = Math.max(0, right - left - 2 * menuInset);

  menu.style.maxWidth = maxWidth + 'px';
  menu.style.maxHeight = '';
  const width = Math.min(menu.offsetWidth, maxWidth);
  const height = menu.scrollHeight || menu.offsetHeight;
  const below = Math.max(0, bottom - menuInset - anchor.bottom - menuGap);
  const above = Math.max(0, anchor.top - menuGap - top - menuInset);
  const fitsBelow = height <= below || below >= above;
  const placement = fitsBelow
    ? anchor.bottom + menuGap
    : anchor.top - menuGap - Math.min(height, above);

  const start = align === 'start' ? anchor.left : anchor.right - width;
  const menuLeft = Math.max(left + menuInset, Math.min(start, right - menuInset - width));
  const pivot = Math.max(0, Math.min(width, anchor.left + anchor.width / 2 - menuLeft));
  menu.style.transformOrigin = pivot + 'px ' + (fitsBelow ? 'top' : 'bottom');
  menu.style.left = menuLeft + 'px';
  menu.style.top = placement + 'px';
  menu.style.maxHeight = (fitsBelow ? below : above) + 'px';
  menu.style.visibility = 'visible';
}

function isOutsideList(anchor: HTMLButtonElement, rect: DOMRect) {
  const list =
    anchor.closest('.studio-workbench-scroll-viewport') ?? anchor.closest('.studio-workbench-main');
  const bounds = list?.getBoundingClientRect();
  if (!bounds || bounds.height <= 0) {
    return false;
  }

  const outsideVertical = rect.bottom <= bounds.top || rect.top >= bounds.bottom;
  const outsideHorizontal = rect.right <= bounds.left || rect.left >= bounds.right;

  return outsideVertical || outsideHorizontal;
}

function nextMenuItem(key: string, index: number, count: number) {
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return count - 1;
  }

  return (index + (key === 'ArrowDown' ? 1 : -1) + count) % count;
}

export function WorkbenchMenu({
  id,
  anchor,
  label,
  initialFocus = 'selected',
  onClose,
  children,
  toolbar = false,
  align = 'end',
}: WorkbenchMenuProps) {
  const host = anchor.closest<HTMLElement>('.studio-workbench') ?? anchor.ownerDocument.body;
  const portalRoot = anchor.closest('dialog[open]') ?? host;
  const menuRef = useRef<HTMLDivElement>(null);
  const requestClose = useEffectEvent(onClose);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const doc = anchor.ownerDocument;
    const view = doc.defaultView;
    if (!menu || !view) {
      return;
    }

    const reposition = (event: Event) => {
      if (event.target instanceof Node && menu.contains(event.target)) {
        return;
      }

      const rect = anchor.getBoundingClientRect();
      if (isOutsideList(anchor, rect)) {
        requestClose();
        return;
      }

      positionMenu(menu, rect, host, view, align);
    };

    const dismissOutside = (event: Event) => {
      if (!(event.target instanceof Node)) {
        return;
      }

      if (!menu.contains(event.target) && !anchor.contains(event.target)) {
        requestClose();
      }
    };

    const handleTriggerKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        requestClose();
        return;
      }

      const forwardTab = event.key === 'Tab' && !event.shiftKey;
      if (forwardTab) {
        event.preventDefault();
        focusMenu(menu, 'first');
      }
    };

    positionMenu(menu, anchor.getBoundingClientRect(), host, view, align);
    if (initialFocus === 'trigger') {
      anchor.addEventListener('keydown', handleTriggerKeys);
    } else {
      focusMenu(menu, initialFocus);
    }
    doc.addEventListener('pointerdown', dismissOutside, true);
    doc.addEventListener('focusin', dismissOutside, true);
    doc.addEventListener('scroll', reposition, true);
    view.addEventListener('resize', reposition);

    return () => {
      anchor.removeEventListener('keydown', handleTriggerKeys);
      doc.removeEventListener('pointerdown', dismissOutside, true);
      doc.removeEventListener('focusin', dismissOutside, true);
      doc.removeEventListener('scroll', reposition, true);
      view.removeEventListener('resize', reposition);
    };
  }, [align, anchor, host, initialFocus]);

  function handleKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      anchor.focus();
      return;
    }
    if (event.key === 'Tab') {
      if (initialFocus === 'trigger') {
        anchor.focus();
      }
      onClose();
      return;
    }
    if (!menuKeys.has(event.key)) {
      return;
    }

    const items = menuButtons(event.currentTarget);
    if (items.length === 0) {
      return;
    }

    const active = items.findIndex((item) => item === anchor.ownerDocument.activeElement);
    event.preventDefault();
    items[nextMenuItem(event.key, active, items.length)]?.focus();
  }

  return createPortal(
    <div
      id={id}
      ref={menuRef}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className={
        toolbar ? 'studio-workbench-menu studio-workbench-toolbar-menu' : 'studio-workbench-menu'
      }
      onKeyDown={handleKeys}
    >
      {children}
    </div>,
    portalRoot,
  );
}
