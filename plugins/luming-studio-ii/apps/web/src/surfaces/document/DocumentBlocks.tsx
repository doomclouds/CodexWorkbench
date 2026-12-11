import { Link2, Trash2 } from 'lucide-react';
import { lazy, Suspense, type MouseEvent } from 'react';
import type { DocumentBlock, ReadDocumentSource } from '../../data/documents/index.js';
import type { DocumentFormatCommands } from './DocumentMarkdownEditor.js';
import { DocumentReferencePreview } from './DocumentReferencePreview.js';

const MarkdownEditor = lazy(() => import('./DocumentMarkdownEditor.js'));

type Heading = Extract<DocumentBlock, { readonly kind: 'heading' }>;
type Table = Extract<DocumentBlock, { readonly kind: 'table' }>;
type Figure = Extract<DocumentBlock, { readonly kind: 'figure' | 'image' }>;
type Task = Extract<DocumentBlock, { readonly kind: 'task' }>;
type Reference = Extract<DocumentBlock, { readonly kind: 'reference' }>;

interface BlockProps {
  readonly block: DocumentBlock;
  readonly blocks: readonly DocumentBlock[];
  readonly editable: boolean;
  readonly selecting: boolean;
  readonly picking: boolean;
  readonly chosen: boolean;
  readonly readSource: ReadDocumentSource | undefined;
  readonly onFocus: (id: string) => void;
  readonly onFormatting: (commands: DocumentFormatCommands) => void;
  readonly onChange: (block: DocumentBlock) => void;
  readonly onDelete: (id: string) => void;
  readonly onPick: (block: DocumentBlock, element: HTMLElement) => void;
}

function BlockHeading({
  block,
  editable,
  onChange,
}: {
  readonly block: Heading;
  readonly editable: boolean;
  readonly onChange: BlockProps['onChange'];
}) {
  const Tag = ({ 1: 'h1', 2: 'h2', 3: 'h3' } as const)[block.level];

  return (
    <Tag className="document-block__heading" aria-label={block.text || '未命名标题'}>
      {editable ? (
        <input
          type="text"
          aria-label="标题内容"
          placeholder="输入标题"
          value={block.text}
          onChange={(event) => onChange({ ...block, text: event.currentTarget.value })}
        />
      ) : (
        <span data-document-source="">{block.text}</span>
      )}
    </Tag>
  );
}

function TableBlock({
  block,
  editable,
  onChange,
}: {
  readonly block: Table;
  readonly editable: boolean;
  readonly onChange: BlockProps['onChange'];
}) {
  function editHeader(column: number, value: string) {
    const headers = [...block.headers];
    headers[column] = value;
    onChange({ ...block, headers });
  }

  function editCell(row: number, column: number, value: string) {
    const rows = block.rows.map((cells, index) =>
      index === row ? cells.map((cell, cellIndex) => (cellIndex === column ? value : cell)) : cells,
    );
    onChange({ ...block, rows });
  }

  return (
    <div className="document-block__table">
      <table>
        <thead>
          <tr>
            {block.headers.map((header, index) => (
              <th key={index} scope="col">
                {editable ? (
                  <input
                    type="text"
                    aria-label={'第 ' + (index + 1) + ' 列标题'}
                    value={header}
                    onChange={(event) => editHeader(index, event.currentTarget.value)}
                  />
                ) : (
                  header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, columnIndex) => (
                <td key={columnIndex}>
                  {editable ? (
                    <input
                      type="text"
                      aria-label={'第 ' + (rowIndex + 1) + ' 行第 ' + (columnIndex + 1) + ' 列'}
                      value={cell}
                      onChange={(event) =>
                        editCell(rowIndex, columnIndex, event.currentTarget.value)
                      }
                    />
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="document-block__table-actions">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                rows: [...block.rows, block.headers.map(() => '')],
              })
            }
          >
            添加行
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                headers: [...block.headers, ''],
                rows: block.rows.map((row) => [...row, '']),
              })
            }
          >
            添加列
          </button>
          {block.rows.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({ ...block, rows: block.rows.slice(0, -1) })}
            >
              删除末行
            </button>
          )}
          {block.headers.length > 1 && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...block,
                  headers: block.headers.slice(0, -1),
                  rows: block.rows.map((row) => row.slice(0, -1)),
                })
              }
            >
              删除末列
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function FigureBlock({
  block,
  editable,
  onChange,
}: {
  readonly block: Figure;
  readonly editable: boolean;
  readonly onChange: BlockProps['onChange'];
}) {
  return (
    <figure className="document-block__figure">
      <img
        src={
          block.kind === 'figure'
            ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(block.svg)
            : 'data:' + block.mimeType + ';base64,' + block.base64
        }
        alt={block.caption || '文档插图'}
      />
      <figcaption>
        {editable ? (
          <input
            type="text"
            value={block.caption}
            aria-label="图注"
            placeholder="输入图注"
            onChange={(event) => onChange({ ...block, caption: event.currentTarget.value })}
          />
        ) : (
          block.caption
        )}
      </figcaption>
    </figure>
  );
}

function referenceTarget(source: Reference['source']) {
  switch (source.kind) {
    case 'workbook':
      return source.workbookId + ' / ' + source.sheetId + ' · ' + source.address;
    case 'whiteboard':
      return source.boardId + ' / ' + source.regionId;
    case 'html':
      return source.pageId + ' · ' + source.selector;
  }
}

function ReferenceBlock({
  block,
  readSource,
}: {
  readonly block: Reference;
  readonly readSource: ReadDocumentSource | undefined;
}) {
  const { source } = block;
  const kindLabel = { workbook: '工作簿选区', whiteboard: '白板分区', html: 'HTML 原型' }[
    source.kind
  ];
  const target = referenceTarget(source);

  return (
    <div className="document-block__reference">
      <Link2 size={17} aria-hidden="true" />
      <div>
        <strong>{block.label || kindLabel}</strong>
        <span>
          {kindLabel} · {target} · r{source.revision}
        </span>
        {source.kind === 'html' && source.reproduction && <p>{source.reproduction}</p>}
      </div>
      {readSource && (
        <DocumentReferencePreview
          label={block.label || kindLabel}
          source={source}
          readSource={readSource}
        />
      )}
    </div>
  );
}

function TaskBlock({
  block,
  blocks,
  editable,
  selecting,
  onFormatting,
  onChange,
}: {
  readonly block: Task;
  readonly blocks: readonly DocumentBlock[];
  readonly editable: boolean;
  readonly selecting: boolean;
  readonly onFormatting: BlockProps['onFormatting'];
  readonly onChange: BlockProps['onChange'];
}) {
  function changeRelated(id: string, checked: boolean) {
    const related = block.relatedBlockIds ?? [];
    const relatedBlockIds = checked
      ? [...related, id]
      : related.filter((reference) => reference !== id);
    onChange({ ...block, relatedBlockIds });
  }

  return (
    <section className="document-block__task" aria-label={block.id}>
      <div className="document-block__task-heading">
        <code>{block.id}</code>
        {editable ? (
          <input
            type="text"
            aria-label="任务标题"
            placeholder="输入任务标题"
            value={block.title}
            onChange={(event) => onChange({ ...block, title: event.currentTarget.value })}
          />
        ) : (
          <strong>{block.title}</strong>
        )}
      </div>
      {selecting ? (
        <p>{block.markdown}</p>
      ) : (
        <Suspense fallback={block.markdown}>
          <MarkdownEditor
            markdown={block.markdown}
            editable={editable}
            label="任务说明与验收"
            onChange={(markdown) => onChange({ ...block, markdown })}
            onFormatting={onFormatting}
          />
        </Suspense>
      )}
      {editable && (
        <details>
          <summary>关联设计依据</summary>
          {blocks
            .filter((item) => item.kind !== 'task')
            .map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={block.relatedBlockIds?.includes(item.id) ?? false}
                  onChange={(event) => changeRelated(item.id, event.currentTarget.checked)}
                />
                {blockLabel(item)}
              </label>
            ))}
        </details>
      )}
    </section>
  );
}

export function blockLabel(block: DocumentBlock) {
  switch (block.kind) {
    case 'heading':
      return block.text || '标题';
    case 'text':
      return block.markdown.trim().split('\n', 1)[0]?.slice(0, 120) || '正文';
    case 'table':
      return '表格';
    case 'figure':
    case 'image':
      return block.caption || '插图';
    case 'reference':
      return block.label || '来源引用';
    case 'task':
      return block.id + ' ' + block.title;
  }
}

function blockPickerLabel(block: DocumentBlock) {
  const label = blockLabel(block);
  switch (block.kind) {
    case 'heading':
      return ['一级标题', '二级标题', '三级标题'][block.level - 1] + ' · ' + label;
    case 'task':
      return '任务 · ' + label;
    case 'text':
      return label === '正文' ? label : '正文 · ' + label;
    case 'table':
      return label;
    case 'figure':
    case 'image':
      return label === '插图' ? label : '插图 · ' + label;
    case 'reference':
      return label === '来源引用' ? label : '来源引用 · ' + label;
  }
}

function BlockContent({
  block,
  blocks,
  editable,
  selecting,
  readSource,
  onFormatting,
  onChange,
}: BlockProps) {
  switch (block.kind) {
    case 'heading':
      return <BlockHeading block={block} editable={editable} onChange={onChange} />;
    case 'text':
      return selecting ? (
        <div className="document-block__source" data-document-source="">
          {block.markdown}
        </div>
      ) : (
        <Suspense fallback={block.markdown}>
          <MarkdownEditor
            markdown={block.markdown}
            editable={editable}
            label="正文内容"
            onChange={(markdown) => onChange({ ...block, markdown })}
            onFormatting={onFormatting}
          />
        </Suspense>
      );
    case 'table':
      return <TableBlock block={block} editable={editable} onChange={onChange} />;
    case 'figure':
    case 'image':
      return <FigureBlock block={block} editable={editable} onChange={onChange} />;
    case 'reference':
      return <ReferenceBlock block={block} readSource={selecting ? undefined : readSource} />;
    case 'task':
      return (
        <TaskBlock
          block={block}
          blocks={blocks}
          editable={editable}
          selecting={selecting}
          onFormatting={onFormatting}
          onChange={onChange}
        />
      );
  }
}

export function DocumentBlockView(props: BlockProps) {
  const { block, editable, picking, chosen, onFocus, onDelete, onPick } = props;
  const pickerLabel = picking ? blockPickerLabel(block) : undefined;

  function handlePick(event: MouseEvent<HTMLElement>) {
    const { currentTarget, target, button } = event;
    if (!picking || button !== 0 || !(target instanceof Element)) {
      return;
    }
    if (target.closest('button,input,textarea,select,a,summary')) {
      return;
    }

    const selection = currentTarget.ownerDocument.getSelection();
    if (selection && !selection.isCollapsed) {
      return;
    }

    onPick(block, currentTarget);
  }

  return (
    <section
      className="document-block"
      data-document-block-id={block.id}
      data-chosen={chosen}
      data-picking={picking}
      onFocus={() => onFocus(block.id)}
      onClick={handlePick}
    >
      <BlockContent {...props} />
      {pickerLabel && (
        <>
          <span className="document-block__pick-label" aria-hidden="true">
            {pickerLabel}
          </span>
          <button
            className="document-block__pick"
            type="button"
            aria-label="选取此内容"
            aria-description={pickerLabel}
            onClick={(event) => {
              const anchor = event.currentTarget.closest<HTMLElement>('[data-document-block-id]');
              if (anchor) {
                onPick(block, anchor);
              }
            }}
          >
            选取
          </button>
        </>
      )}
      {editable && (
        <button
          type="button"
          className="document-block__remove"
          aria-label={'删除 ' + blockLabel(block)}
          title="删除此块"
          onClick={() => onDelete(block.id)}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
