import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { memo, useCallback, useMemo, useState, type ReactNode } from 'react';
import type { OutlineHeading as Heading } from './document-outline-headings.js';

interface OutlineItem {
  readonly heading: Heading;
  readonly children: OutlineItem[];
}

interface OutlineProps {
  readonly headings: readonly Heading[];
  readonly active: string | undefined;
  readonly selecting: boolean;
  readonly onSelect: (id: string) => void;
}

function createOutline(headings: readonly Heading[]) {
  const roots: OutlineItem[] = [];
  const stack: OutlineItem[] = [];
  const paths = new Map<string, readonly OutlineItem[]>();
  for (const heading of headings) {
    while (stack.at(-1) && (stack.at(-1)?.heading.level ?? 0) >= heading.level) {
      stack.pop();
    }
    const item: OutlineItem = { heading, children: [] };
    (stack.at(-1)?.children ?? roots).push(item);
    stack.push(item);
    paths.set(heading.id, stack.slice());
  }

  return { roots, paths };
}

interface BranchProps {
  readonly activePath: readonly OutlineItem[] | undefined;
  readonly collapsed: ReadonlySet<string>;
  readonly onToggle: (id: string) => void;
  readonly onSelect: OutlineProps['onSelect'];
  readonly selecting: boolean;
}

function renderBranch(items: readonly OutlineItem[], props: BranchProps): ReactNode {
  const { activePath, collapsed, onToggle, onSelect, selecting } = props;
  return (
    <ul className="document-outline__tree">
      {items.map((item) => (
        <OutlineEntry
          key={item.heading.id}
          item={item}
          activePath={activePath?.[0] === item ? activePath : undefined}
          collapsed={collapsed}
          onToggle={onToggle}
          onSelect={onSelect}
          selecting={selecting}
        />
      ))}
    </ul>
  );
}

const OutlineEntry = memo(
  ({
    item,
    activePath,
    collapsed,
    onToggle,
    onSelect,
    selecting,
  }: BranchProps & { readonly item: OutlineItem }) => {
    const { heading, children } = item;
    const expanded = !collapsed.has(heading.id);
    const name = heading.text || '未命名标题';
    const Icon = expanded ? ChevronDown : ChevronRight;
    const unavailable =
      selecting && heading.index !== undefined && heading.sourceOffset === undefined;

    return (
      <li>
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
            title={unavailable ? name + '（当前备注模式暂时无法定位）' : name}
            disabled={unavailable}
            aria-current={activePath?.length === 1 ? 'location' : undefined}
            onClick={() => onSelect(heading.id)}
          >
            {name}
          </button>
        </div>

        {children.length > 0 &&
          expanded &&
          renderBranch(children, {
            activePath: activePath?.slice(1),
            collapsed,
            onToggle,
            onSelect,
            selecting,
          })}
      </li>
    );
  },
);

export const DocumentOutline = memo(({ headings, active, onSelect, selecting }: OutlineProps) => {
  const [open, setOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const Icon = open ? PanelLeftClose : PanelLeftOpen;
  const label = open ? '收起目录' : '展开目录';

  const tree = useMemo(() => createOutline(headings), [headings]);
  const toggle = useCallback((id: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });
  }, []);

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
          renderBranch(tree.roots, {
            activePath: active === undefined ? undefined : tree.paths.get(active),
            collapsed,
            onToggle: toggle,
            onSelect,
            selecting,
          })
        ) : (
          <p className="document-outline__empty">添加标题后，目录会在这里显示。</p>
        ))}
    </nav>
  );
});
