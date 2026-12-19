import {
  Fragment,
  useId,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { Ellipsis, X } from 'lucide-react';
import { Button } from './controls.tsx';

export interface ActionMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  tone?: 'danger';
  icon?: ReactNode;
  separatorBefore?: boolean;
}

interface ActionMenuProps {
  label: string;
  items: readonly ActionMenuItem[];
  onAction: (id: string) => void;
  disabled?: boolean;
  icon?: ReactNode;
  className?: string;
}

function menuButtons(menu: HTMLDivElement) {
  return Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const buttons = menuButtons(event.currentTarget);
  const current = buttons.findIndex((button) => button === event.target);
  let next;
  switch (event.key) {
    case 'Home':
      next = buttons[0];
      break;
    case 'End':
      next = buttons.at(-1);
      break;
    case 'ArrowDown':
      next = buttons[(current + 1) % buttons.length];
      break;
    case 'ArrowUp':
      next = buttons[(current - 1 + buttons.length) % buttons.length];
      break;
    default:
      return;
  }
  if (next) {
    event.preventDefault();
    next.focus();
  }
}

export function ActionMenu({
  label,
  items,
  onAction,
  disabled,
  icon,
  className = '',
}: ActionMenuProps) {
  const menuId = useId();
  const anchorName = '--teams-menu-' + menuId.replace(/[^a-zA-Z0-9_-]/gu, '');
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  function handleAction(id: string) {
    menu.current?.hidePopover();
    trigger.current?.focus();
    onAction(id);
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      menu.current?.showPopover();
    }
  }

  function handleToggle(event: SyntheticEvent<HTMLDivElement>) {
    const element = event.currentTarget;
    if (element.matches(':popover-open')) {
      (menuButtons(element)[0] ?? element).focus();
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      menu.current?.hidePopover();
      trigger.current?.focus();
      return;
    }
    moveFocus(event);
  }

  return (
    <div className={'teams-ui-menu-trigger ' + className}>
      <button
        ref={trigger}
        type="button"
        className="teams-ui-button"
        data-variant="ghost"
        data-icon-only
        aria-label={label}
        aria-haspopup="menu"
        title={label}
        popoverTarget={menuId}
        style={{ anchorName }}
        disabled={disabled}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="teams-ui-icon" aria-hidden="true">
          {icon ?? <Ellipsis />}
        </span>
      </button>
      <div
        ref={menu}
        role="menu"
        id={menuId}
        aria-label={label}
        className="teams-ui-action-menu"
        popover="auto"
        style={{ positionAnchor: anchorName }}
        tabIndex={-1}
        onToggle={handleToggle}
        onKeyDown={handleMenuKeyDown}
      >
        {items.map((item) => (
          <Fragment key={item.id}>
            {item.separatorBefore && (
              <div className="teams-ui-action-menu__separator" role="separator" />
            )}
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="teams-ui-action-menu__item"
              disabled={item.disabled}
              data-tone={item.tone}
              onClick={() => handleAction(item.id)}
            >
              {item.icon != null && (
                <span className="teams-ui-icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              {item.label}
            </button>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

type DialogCloseReason = 'escape' | 'backdrop' | 'close-button';

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  closeLabel?: string;
  children?: ReactNode;
  footer?: ReactNode;
  initialFocus?: () => void;
  restoreFocus?: () => void;
  dismissPolicy?: { escape?: boolean; backdrop?: boolean };
  onRequestClose: (reason: DialogCloseReason) => void;
}

export function Dialog({
  open,
  title,
  description,
  closeLabel = '关闭',
  children,
  footer,
  initialFocus,
  restoreFocus,
  dismissPolicy,
  onRequestClose,
}: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = titleId + '-description';
  const backdropPressed = useRef(false);
  const focusOnOpen = useEffectEvent(() => initialFocus?.());
  const focusOnClose = useEffectEvent(() => restoreFocus?.());

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) {
      return;
    }

    element.showModal();
    focusOnOpen();

    return () => {
      element.close();
      focusOnClose();
    };
  }, [open]);

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (dismissPolicy?.escape !== false) {
      onRequestClose('escape');
    }
  }

  return (
    <dialog
      ref={dialog}
      className="teams-ui-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onPointerDown={(event) => {
        backdropPressed.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => {
        backdropPressed.current = false;
      }}
      onClick={(event) => {
        const pressed = backdropPressed.current;
        backdropPressed.current = false;
        if (pressed && event.target === event.currentTarget && dismissPolicy?.backdrop) {
          onRequestClose('backdrop');
        }
      }}
    >
      <div className="teams-ui-dialog__body">
        <header className="teams-ui-dialog__header">
          <h2 id={titleId}>{title}</h2>
          <Button
            label={closeLabel}
            icon={<X />}
            iconOnly
            variant="ghost"
            onActivate={() => onRequestClose('close-button')}
          />
        </header>
        {description && (
          <p className="teams-ui-dialog__description" id={descriptionId}>
            {description}
          </p>
        )}
        {children}
        {footer && <footer className="teams-ui-dialog__footer">{footer}</footer>}
      </div>
    </dialog>
  );
}
