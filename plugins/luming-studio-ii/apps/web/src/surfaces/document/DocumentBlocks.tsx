import { Link2, Trash2 } from 'lucide-react';
import {
  createContext,
  lazy,
  memo,
  Suspense,
  use,
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  documentTaskDependents,
  maxTaskAcceptanceLength,
  type DocumentBlock,
  type ReadDocumentSource,
} from '../../data/documents/index.js';
import type { DocumentFormatCommands } from './DocumentMarkdownEditor.js';
import type { MarkdownHeading } from './document-outline-headings.js';
import { DocumentReferencePreview } from './DocumentReferencePreview.js';

let editorLoaded = false;
const MarkdownEditor = lazy(async () => {
  const editor = await import('./DocumentMarkdownEditor.js');
  editorLoaded = true;
  return editor;
});

const EditorReady = createContext(false);
const TaskChoices = createContext<readonly DocumentBlock[]>([]);

export function DocumentBody({
  blocks,
  children,
}: {
  readonly blocks: readonly DocumentBlock[];
  readonly children: ReactNode;
}) {
  const needsEditor = editorLoaded || blocks.some(({ kind }) => kind === 'text' || kind === 'task');
  const ready = useDeferredValue(needsEditor, editorLoaded);

  return (
    <TaskChoices value={blocks}>
      <EditorReady value={ready}>{children}</EditorReady>
    </TaskChoices>
  );
}

type Heading = Extract<DocumentBlock, { readonly kind: 'heading' }>;
type Table = Extract<DocumentBlock, { readonly kind: 'table' }>;
type Figure = Extract<DocumentBlock, { readonly kind: 'figure' | 'image' }>;
type Task = Extract<DocumentBlock, { readonly kind: 'task' }>;
type Reference = Extract<DocumentBlock, { readonly kind: 'reference' }>;

interface BlockProps {
  readonly contextMarker?: ReactNode;
  readonly block: DocumentBlock;
  readonly editable: boolean;
  readonly selecting: boolean;
  readonly readSource: ReadDocumentSource | undefined;
  readonly onFormatting: (commands: DocumentFormatCommands) => void;
  readonly onHeadings: (id: string, headings: readonly MarkdownHeading[]) => void;
  readonly onChange: (block: DocumentBlock) => void;
  readonly sectionId: string | undefined;
  readonly chosen: boolean;
  readonly onFocus: (
    block: DocumentBlock,
    sectionId: string | undefined,
    richText: boolean,
  ) => void;
  readonly onDelete: (id: string) => void;
  readonly onPick:
    | ((block: DocumentBlock, element: HTMLElement, event: MouseEvent) => void)
    | undefined;
}

type EditableBlock<T extends DocumentBlock> = Pick<BlockProps, 'editable' | 'onChange'> & {
  readonly block: T;
};

function BlockHeading({ block, editable, onChange }: EditableBlock<Heading>) {
  const Tag = ({ 1: 'h1', 2: 'h2', 3: 'h3' } as const)[block.level];

  return (
    <Tag className="document-block__heading" aria-label={block.text || '未命名标题'}>
      {editable ? (
        <textarea
          rows={1}
          aria-label="标题内容"
          placeholder="输入标题"
          value={block.text}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
            }
          }}
          onChange={(event) =>
            onChange({ ...block, text: event.currentTarget.value.replace(/\r?\n/g, ' ') })
          }
        />
      ) : (
        <span data-document-source="">{block.text}</span>
      )}
    </Tag>
  );
}

interface RowProps {
  readonly values: readonly string[];
  readonly row?: number;
  readonly editable: boolean;
  readonly editCell: (row: number | undefined, column: number, value: string) => void;
}

const TableRow = memo(({ values, row, editable, editCell }: RowProps) => {
  const Cell = row === undefined ? 'th' : 'td';
  const prefix = row === undefined ? '第 ' : '第 ' + (row + 1) + ' 行第 ';
  const suffix = row === undefined ? ' 列标题' : ' 列';
  return (
    <tr role="row">
      {values.map((value, column) => (
        <Cell
          key={column}
          role={row === undefined ? 'columnheader' : 'cell'}
          scope={row === undefined ? 'col' : undefined}
        >
          {editable ? (
            <input
              type="text"
              aria-label={prefix + (column + 1) + suffix}
              value={value}
              onChange={(event) => editCell(row, column, event.currentTarget.value)}
            />
          ) : (
            value
          )}
        </Cell>
      ))}
    </tr>
  );
});

function TableBlock({ block, editable, onChange }: EditableBlock<Table>) {
  const { headers, rows } = block;
  const latestTable = useRef(block);
  useLayoutEffect(() => {
    latestTable.current = block;
  }, [block]);

  const editCell = useCallback<RowProps['editCell']>(
    (row, column, value) => {
      const table = latestTable.current;
      const replace = (cells: readonly string[]) =>
        cells.map((cell, index) => (index === column ? value : cell));

      if (row === undefined) {
        onChange({ ...table, headers: replace(table.headers) });
      } else {
        const updated = table.rows.map((cells, index) => (index === row ? replace(cells) : cells));
        onChange({ ...table, rows: updated });
      }
    },
    [onChange],
  );

  function changeColumns(change: (cells: readonly string[]) => readonly string[]) {
    onChange({ ...block, headers: change(headers), rows: rows.map(change) });
  }

  return (
    <div className="document-block__table">
      <table role="table" data-editable={editable}>
        <thead role="rowgroup">
          <TableRow values={headers} editable={editable} editCell={editCell} />
        </thead>
        <tbody role="rowgroup">
          {rows.map((values, row) => (
            <TableRow key={row} row={row} values={values} editable={editable} editCell={editCell} />
          ))}
        </tbody>
      </table>
      {editable && (
        <div className="document-block__table-actions">
          <button
            type="button"
            onClick={() => onChange({ ...block, rows: [...rows, headers.map(() => '')] })}
          >
            添加行
          </button>
          <button type="button" onClick={() => changeColumns((cells) => [...cells, ''])}>
            添加列
          </button>
          {rows.length > 0 && (
            <button type="button" onClick={() => onChange({ ...block, rows: rows.slice(0, -1) })}>
              删除末行
            </button>
          )}
          {headers.length > 1 && (
            <button type="button" onClick={() => changeColumns((cells) => cells.slice(0, -1))}>
              删除末列
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function FigureBlock({ block, editable, onChange }: EditableBlock<Figure>) {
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
      return {
        kindLabel: '工作簿选区',
        location: source.address,
        target: source.workbookId + ' / ' + source.sheetId + ' · ' + source.address,
      };
    case 'whiteboard':
      return {
        kindLabel: '白板分区',
        location: source.regionId,
        target: source.boardId + ' / ' + source.regionId,
      };
    case 'html':
      return {
        kindLabel: 'HTML 原型',
        location: source.selector,
        target: source.pageId + ' · ' + source.selector,
      };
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
  const { kindLabel, location, target } = referenceTarget(source);
  const label = block.label || kindLabel;

  return (
    <div className="document-block__reference">
      <Link2 size={17} aria-hidden="true" />
      <div>
        <strong>{label}</strong>
        <span>
          {kindLabel} · {target} · r{source.revision}
        </span>
        {source.kind === 'html' && source.reproduction && <p>{source.reproduction}</p>}
      </div>
      {readSource && (
        <DocumentReferencePreview
          label={label}
          location={location}
          source={source}
          readSource={readSource}
        />
      )}
    </div>
  );
}

type TaskOptions = Pick<EditableBlock<Task>, 'block' | 'onChange'>;

function TaskPrerequisites({ block, onChange }: TaskOptions) {
  const [expanded, setExpanded] = useState(false);
  const blocks = expanded ? use(TaskChoices) : [];
  const dependents = expanded ? documentTaskDependents(blocks, block.id) : undefined;
  const { dependsOn, ...withoutPrerequisites } = block;
  const selected = dependsOn ?? [];

  function changePrerequisite(id: string, checked: boolean) {
    const next = checked ? [...selected, id] : selected.filter((item) => item !== id);
    onChange({ ...block, dependsOn: next });
  }

  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary onClick={() => setExpanded(true)}>
        前置任务 · {dependsOn ? dependsOn.join('、') || '无' : '未指定'}
      </summary>
      {expanded && (
        <div className="document-block__prerequisites">
          <label>
            <input
              type="checkbox"
              checked={dependsOn?.length === 0}
              disabled={selected.length > 0}
              onChange={(event) =>
                onChange(
                  event.currentTarget.checked ? { ...block, dependsOn: [] } : withoutPrerequisites,
                )
              }
            />
            无前置任务
          </label>
          {blocks.map((item) => {
            if (item.kind !== 'task' || item.id === block.id) {
              return null;
            }

            const disabled = dependents?.has(item.id);
            return (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(item.id)}
                  disabled={disabled}
                  onChange={(event) => changePrerequisite(item.id, event.currentTarget.checked)}
                />
                {blockLabel(item)}
                {disabled && '（已依赖本任务）'}
              </label>
            );
          })}
        </div>
      )}
    </details>
  );
}

function TaskReferences({ block, onChange }: TaskOptions) {
  const [expanded, setExpanded] = useState(false);
  const selected = expanded ? new Set(block.relatedBlockIds) : undefined;

  function changeRelated(id: string, checked: boolean) {
    const related = block.relatedBlockIds ?? [];
    const relatedBlockIds = checked
      ? [...related, id]
      : related.filter((reference) => reference !== id);
    onChange({ ...block, relatedBlockIds });
  }

  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary onClick={() => setExpanded(true)}>关联设计依据</summary>
      {selected &&
        use(TaskChoices).map((item) =>
          item.kind === 'task' ? null : (
            <label key={item.id}>
              <input
                type="checkbox"
                checked={selected.has(item.id)}
                onChange={(event) => changeRelated(item.id, event.currentTarget.checked)}
              />
              {blockLabel(item)}
            </label>
          ),
        )}
    </details>
  );
}

function TaskBlock({
  block,
  editable,
  onChange,
  children,
}: EditableBlock<Task> & { readonly children: ReactNode }) {
  const { acceptanceSummary, ...withoutAcceptance } = block;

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
      {children}
      {editable ? (
        <>
          <TaskPrerequisites block={block} onChange={onChange} />
          <label className="document-block__acceptance">
            验收摘要
            <textarea
              aria-label="验收摘要"
              rows={1}
              placeholder={`可选，最多 ${maxTaskAcceptanceLength} 字`}
              value={acceptanceSummary ?? ''}
              maxLength={maxTaskAcceptanceLength}
              onChange={(event) => {
                const value = event.currentTarget.value;
                onChange(value.trim() ? { ...block, acceptanceSummary: value } : withoutAcceptance);
              }}
            />
          </label>
        </>
      ) : (
        <>
          {block.dependsOn && <p>前置任务 · {block.dependsOn.join('、') || '无'}</p>}
          {acceptanceSummary && <p>验收摘要 · {acceptanceSummary}</p>}
        </>
      )}
      {editable && <TaskReferences block={block} onChange={onChange} />}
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
  editable,
  selecting,
  readSource,
  onFormatting,
  onHeadings,
  onChange,
}: BlockProps) {
  const publishHeadings = useCallback(
    (headings: readonly MarkdownHeading[]) => onHeadings(block.id, headings),
    [block.id, onHeadings],
  );

  switch (block.kind) {
    case 'heading':
      return <BlockHeading block={block} editable={editable} onChange={onChange} />;
    case 'table':
      return <TableBlock block={block} editable={editable} onChange={onChange} />;
    case 'figure':
    case 'image':
      return <FigureBlock block={block} editable={editable} onChange={onChange} />;
    case 'reference':
      return <ReferenceBlock block={block} readSource={selecting ? undefined : readSource} />;
    case 'text':
    case 'task': {
      const ready = use(EditorReady);
      const loading = <span className="document-block__loading" aria-busy="true" />;
      const preview = block.kind === 'task' ? <p>{block.title}</p> : block.markdown;
      const fallback = editable ? loading : preview;
      const editor = (
        <MarkdownEditor
          markdown={block.markdown}
          editable={editable}
          selecting={selecting}
          label={block.kind === 'text' ? '正文内容' : '任务说明与验收'}
          onChange={(markdown) => onChange({ ...block, markdown })}
          onFormatting={onFormatting}
          onHeadings={publishHeadings}
        />
      );

      const source = (
        <>
          {editor}
          {selecting && (
            <div
              className="document-block__source"
              data-document-source={block.kind === 'text' ? '' : undefined}
            >
              {block.markdown}
            </div>
          )}
        </>
      );
      const content =
        block.kind === 'task' ? (
          <TaskBlock block={block} editable={editable} onChange={onChange}>
            {source}
          </TaskBlock>
        ) : (
          source
        );

      return <Suspense fallback={fallback}>{ready || selecting ? content : fallback}</Suspense>;
    }
  }
}

function BlockView(props: BlockProps) {
  const { block, editable, sectionId, chosen, onFocus, onDelete, onPick } = props;
  const picking = Boolean(onPick);
  const pickerLabel = picking ? blockPickerLabel(block) : undefined;

  function handlePick(event: MouseEvent<HTMLElement>) {
    const { currentTarget, target, button } = event;
    if (!onPick || button !== 0 || !(target instanceof Element)) {
      return;
    }
    if (target.closest('button,input,textarea,select,a,summary')) {
      return;
    }

    const selection = currentTarget.ownerDocument.getSelection();
    if (selection && !selection.isCollapsed) {
      return;
    }

    onPick(block, currentTarget, event);
  }

  return (
    <section
      className="document-block"
      data-document-block-id={block.id}
      data-chosen={chosen}
      data-picking={picking}
      onFocus={(event) =>
        onFocus(block, sectionId, Boolean(event.target.closest('.document-rich-text')))
      }
      onClick={handlePick}
    >
      <BlockContent {...props} />
      {props.contextMarker}
      {onPick && pickerLabel && (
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
                onPick(block, anchor, event);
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

export const DocumentBlockView = memo(BlockView);
