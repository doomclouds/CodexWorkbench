import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import type { DocumentBlock } from '../../data/documents/index.js';

type Heading = Extract<DocumentBlock, { readonly kind: 'heading' }>;

interface OutlineItem {
  readonly heading: Heading;
  readonly children: OutlineItem[];
}

interface OutlineProps {
  readonly headings: readonly Heading[];
  readonly active: string | undefined;
  readonly onSelect: (id: string) => void;
}

interface OutlineBranchProps {
  readonly items: readonly OutlineItem[];
  readonly active: string | undefined;
  readonly collapsed: ReadonlySet<string>;
  readonly onSelect: (id: string) => void;
  readonly onToggle: (id: string) => void;
}

function createOutline(headings: readonly Heading[]) {
  const roots: OutlineItem[] = [];
  const stack: OutlineItem[] = [];
  for (const heading of headings) {
    while (stack.at(-1) && (stack.at(-1)?.heading.level ?? 0) >= heading.level) {
      stack.pop();
    }
    const item: OutlineItem = { heading, children: [] };
    (stack.at(-1)?.children ?? roots).push(item);
    stack.push(item);
  }

  return roots;
}

function OutlineBranch({ items, active, collapsed, onSelect, onToggle }: OutlineBranchProps) {
  return (
    <ul className="document-outline__tree">
      {items.map(({ heading, children }) => {
        const expanded = !collapsed.has(heading.id);
        const name = heading.text || '未命名标题';
        const Icon = expanded ? ChevronDown : ChevronRight;
        return (
          <li key={heading.id}>
            <div className="document-outline__row">
              {children.length ? (
                <button
                  className="document-outline__node"
                  type="button"
                  aria-label={(expanded ? '收起 ' : '展开 ') + name}
                  aria-expanded={expanded}
                  onClick={() => onToggle(heading.id)}
                >
                  <Icon size={15} aria-hidden="true" />
                </button>
              ) : (
                <span className="document-outline__node" />
              )}
              <button
                className="document-outline__title"
                type="button"
                title={name}
                aria-current={active === heading.id ? 'location' : undefined}
                onClick={() => onSelect(heading.id)}
              >
                {name}
              </button>
            </div>
            {children.length > 0 && expanded && (
              <OutlineBranch
                items={children}
                active={active}
                collapsed={collapsed}
                onSelect={onSelect}
                onToggle={onToggle}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function DocumentOutline({ headings, active, onSelect }: OutlineProps) {
  const [open, setOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const Icon = open ? PanelLeftClose : PanelLeftOpen;
  const label = open ? '收起目录' : '展开目录';

  function toggle(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });
  }

  return (
    <nav className="document-outline" aria-label="文档目录" data-collapsed={!open}>
      <div className="document-outline__heading">
        {open && <h2>目录</h2>}
        <button
          className="document-outline__toggle"
          type="button"
          aria-label={label}
          aria-expanded={open}
          title={label}
          onClick={() => setOpen(!open)}
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      </div>
      {open &&
        (headings.length ? (
          <OutlineBranch
            items={createOutline(headings)}
            active={active}
            collapsed={collapsed}
            onSelect={onSelect}
            onToggle={toggle}
          />
        ) : (
          <p className="document-outline__empty">添加标题后，目录会在这里显示。</p>
        ))}
    </nav>
  );
}
