import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { memberIcon } from '../../contracts/avatars.ts';

export interface TabsItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
}

interface TabsProps {
  label: string;
  value: string;
  items: readonly TabsItem[];
  onValueChange: (id: string) => void;
  orientation?: 'vertical' | 'horizontal';
  panelId?: string;
}

function navigationTarget(ids: readonly string[], id: string, key: string) {
  const index = ids.indexOf(id);
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return ids[(index - 1 + ids.length) % ids.length];
    case 'ArrowRight':
    case 'ArrowDown':
      return ids[(index + 1) % ids.length];
    case 'Home':
      return ids[0];
    case 'End':
      return ids.at(-1);
    default:
      return undefined;
  }
}

export function Tabs({
  label,
  value,
  items,
  onValueChange,
  orientation = 'horizontal',
  panelId,
}: TabsProps) {
  const tabs = useRef(new Map<string, HTMLButtonElement>());
  const tablist = useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = useState<string>();
  const [layoutOrientation, setLayoutOrientation] = useState(orientation);
  const enabledIds = items.filter((item) => !item.disabled).map((item) => item.id);
  const entry = enabledIds.includes(value) ? value : enabledIds[0];
  const focusId = focusedId ?? entry;
  useLayoutEffect(() => {
    const element = tablist.current;
    if (!element) {
      return;
    }

    const observer = new ResizeObserver(() => {
      const vertical = getComputedStyle(element).flexDirection === 'column';
      setLayoutOrientation(vertical ? 'vertical' : 'horizontal');
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) {
      return;
    }

    const next = navigationTarget(enabledIds, id, event.key);
    if (next !== undefined) {
      event.preventDefault();
      tabs.current.get(next)?.focus();
    }
  }

  return (
    <div
      ref={tablist}
      className="teams-ui-tabs"
      role="tablist"
      aria-label={label}
      aria-orientation={layoutOrientation}
      data-orientation={orientation}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocusedId(undefined);
        }
      }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          ref={(element) => {
            if (element) {
              tabs.current.set(item.id, element);
            } else {
              tabs.current.delete(item.id);
            }
          }}
          type="button"
          role="tab"
          className="teams-ui-tabs__tab"
          aria-selected={item.id === value}
          aria-controls={panelId}
          tabIndex={item.id === focusId ? 0 : -1}
          disabled={item.disabled}
          title={item.label}
          onFocus={() => setFocusedId(item.id)}
          onClick={() => onValueChange(item.id)}
          onKeyDown={(event) => handleKeyDown(event, item.id)}
        >
          {item.icon != null && (
            <span className="teams-ui-icon" aria-hidden="true">
              {item.icon}
            </span>
          )}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

interface AvatarProps {
  avatar?: string;
  label?: string;
  size?: 'normal' | 'profile';
  className?: string;
}

export function Avatar({ avatar, label, size = 'normal', className = '' }: AvatarProps) {
  const src = memberIcon(avatar ?? '')[0]?.src;

  return (
    <span
      className={'teams-ui-avatar ' + className}
      data-size={size}
      title={label}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {src ? (
        <img src={src} alt="" />
      ) : (
        <span aria-hidden="true">{Array.from(label ?? '')[0] ?? '?'}</span>
      )}
    </span>
  );
}

export function ScrollRegion({
  label,
  children,
  className = '',
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={'teams-ui-scroll ' + className} aria-label={label}>
      {children}
    </section>
  );
}
