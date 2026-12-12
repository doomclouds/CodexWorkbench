import { createElement, Fragment, memo } from 'react';
import type { ReactNode } from 'react';
import type { DocumentBlock, DocumentContent, DocumentObjectProps } from './contracts.js';
import { DocumentImage } from './DocumentImage.js';
import {
  blockText,
  documentAlignment,
  documentCellSpan,
  documentColor,
  documentHeaderRows,
  documentHeadingLevel,
  documentListStart,
  groupDocumentBlocks,
  isRecord,
  safeDocumentLink,
  tableRows,
} from './model.js';

interface DocumentReadViewProps {
  readonly value: DocumentContent;
  readonly resolveImage?: DocumentObjectProps['resolveImage'];
  readonly selectedId?: string;
  readonly matchingIds?: ReadonlySet<string>;
  readonly annotation?: boolean;
}

type ChildViewOptions = Omit<DocumentReadViewProps, 'value'>;

const headingTags = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;
const markTags = [
  ['code', 'code'],
  ['bold', 'strong'],
  ['italic', 'em'],
  ['underline', 'u'],
  ['strike', 's'],
] as const;

function ink(value: unknown, role: 'text' | 'background') {
  if (documentColor(value)) {
    return 'var(--studio-document-' + role + '-' + value + ')';
  }
}

function inlineSegment(item: unknown): ReactNode {
  if (typeof item === 'string') {
    return item;
  }
  if (!isRecord(item)) {
    return null;
  }

  if (item.type === 'link') {
    const url = safeDocumentLink(item.href);
    const children = inline(item.content);

    return url ? (
      <a href={url} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      children
    );
  }

  const text = typeof item.text === 'string' ? item.text : '';
  const styles = isRecord(item.styles) ? item.styles : {};
  const marked = markTags.reduce<ReactNode>(
    (child, [mark, Tag]) => (styles[mark] ? <Tag>{child}</Tag> : child),
    text,
  );
  const color = ink(styles.textColor, 'text');
  const backgroundColor = ink(styles.backgroundColor, 'background');

  return color || backgroundColor ? (
    <span style={{ color, backgroundColor }}>{marked}</span>
  ) : (
    marked
  );
}

function inline(value: unknown): ReactNode {
  if (Array.isArray(value)) {
    return value.map((item, index) => <Fragment key={index}>{inlineSegment(item)}</Fragment>);
  }

  return inlineSegment(value);
}

function tableCell(cell: unknown) {
  return isRecord(cell) && cell.type === 'tableCell' ? cell.content : cell;
}

function ReadTable({ block }: { readonly block: DocumentBlock }) {
  const rows = tableRows(block.content);
  const headerRows = documentHeaderRows(block.content);

  return (
    <table>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell, position) => {
              const Cell = index < headerRows ? 'th' : 'td';

              return (
                <Cell
                  key={position}
                  colSpan={documentCellSpan(cell, 'colspan')}
                  rowSpan={documentCellSpan(cell, 'rowspan')}
                >
                  {inline(tableCell(cell))}
                </Cell>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BlockBody({
  block,
  resolveImage,
}: {
  readonly block: DocumentBlock;
  readonly resolveImage?: DocumentObjectProps['resolveImage'];
}) {
  const body = inline(block.content);
  switch (block.type) {
    case 'heading': {
      const heading = headingTags[documentHeadingLevel(block) - 1] ?? 'h1';

      return createElement(heading, null, body);
    }
    case 'quote':
      return <blockquote>{body}</blockquote>;
    case 'codeBlock':
      return (
        <pre>
          <code>{blockText(block)}</code>
        </pre>
      );
    case 'divider':
      return <hr />;
    case 'image':
      return <DocumentImage block={block} resolveImage={resolveImage} />;
    case 'table':
      return <ReadTable block={block} />;
    case 'checkListItem':
      return (
        <label className="studio-document-checklist">
          <input type="checkbox" checked={block.props.checked === true} disabled />
          <span>{body}</span>
        </label>
      );
    case 'paragraph':
    case 'numberedListItem':
    case 'bulletListItem':
      return <p>{body}</p>;
  }
}

function blockAttributes(
  block: DocumentBlock,
  { selectedId, matchingIds, annotation }: ChildViewOptions,
) {
  const align = documentAlignment(block);

  return {
    'data-document-read-block': block.id,
    'data-canvas-content-unit': block.id,
    'data-document-annotation-target': annotation || undefined,
    'data-document-match': matchingIds?.has(block.id) || undefined,
    'data-document-current': selectedId === block.id || undefined,
    tabIndex: annotation ? 0 : undefined,
    style: { textAlign: align },
  };
}

function renderList(blocks: readonly DocumentBlock[], options: ChildViewOptions) {
  const first = blocks[0];
  const ordered = first?.type === 'numberedListItem';
  const start = ordered && first ? documentListStart(first) : undefined;
  const items = [];
  let nextNumber = start ?? 1;
  for (const [index, block] of blocks.entries()) {
    const restart = ordered && index > 0 ? documentListStart(block) : undefined;
    const number = restart ?? nextNumber;
    nextNumber = number + 1;

    items.push(
      <li key={block.id} value={restart} {...blockAttributes(block, options)}>
        <div className="studio-document-list-line">
          <span className="studio-document-list-marker" aria-hidden="true">
            {ordered ? `${number}.` : '•'}
          </span>
          <div>{inline(block.content)}</div>
        </div>
        {block.children?.length ? (
          <div className="studio-document-list-children">
            {renderBlocks(block.children, options)}
          </div>
        ) : undefined}
      </li>,
    );
  }

  return ordered ? (
    <ol key={first?.id} start={start} role="list">
      {items}
    </ol>
  ) : (
    <ul key={first?.id} role="list">
      {items}
    </ul>
  );
}

function renderBlocks(blocks: readonly DocumentBlock[], options: ChildViewOptions): ReactNode {
  return groupDocumentBlocks(blocks, 'reader').map((block) => {
    if (Array.isArray(block)) {
      return renderList(block, options);
    }

    return (
      <div key={block.id} {...blockAttributes(block, options)}>
        <BlockBody block={block} resolveImage={options.resolveImage} />
        {renderBlocks(block.children ?? [], options)}
      </div>
    );
  });
}

export const DocumentReadView = memo(({ value, ...options }: DocumentReadViewProps) => (
  <article className="studio-document-reading">{renderBlocks(value.blocks, options)}</article>
));
