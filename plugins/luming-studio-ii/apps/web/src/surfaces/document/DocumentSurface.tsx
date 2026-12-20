import { Bold, Check, Clock3, FileText, Italic, Redo2, Share, Undo2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type UIEvent,
} from 'react';
import type {
  DocumentBlock,
  DocumentSelection,
  DocumentService,
  DocumentSnapshot,
  ReadDocumentSource,
} from '../../data/documents/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import {
  Button,
  Dialog,
  WorkExport,
  WorkHeader,
  WorkHeaderNotice,
  WorkHistory,
  WorkNoteHint,
} from '../../ui/base/index.js';
import { DocumentBlockView, DocumentBody } from './DocumentBlocks.js';
import {
  pickDocumentRange,
  useDocumentContext,
  type DocumentContextDraft,
} from './DocumentContext.js';
import { DocumentInsert, restoreDeletedBlock, type ReadDocumentImage } from './DocumentInsert.js';
import {
  captureBlockDeletion,
  deleteDocumentBlock,
  type BlockDeletion,
} from './document-block-deletion.js';
import {
  outlineHeadings,
  type MarkdownHeading,
  type OutlineHeading,
} from './document-outline-headings.js';
import type { DocumentFormatCommands } from './DocumentMarkdownEditor.js';
import { DocumentOutline } from './DocumentOutline.js';
import { useDocumentDraft } from './use-document-draft.js';
import './document.css';

export interface DocumentSurfaceProps {
  readonly documentId: string;
  readonly service: DocumentService;
  readonly onBack: () => void;
  readonly createCommandId: () => string;
  readonly download?: RequestWorkDownload | undefined;
  readonly onAttachContext?: ((draft: DocumentContextDraft) => Promise<void>) | undefined;
  readonly readImage?: ReadDocumentImage | undefined;
  readonly readSource?: ReadDocumentSource | undefined;
  readonly theme?: 'light' | 'dark' | undefined;
}

interface SessionProps extends DocumentSurfaceProps {
  readonly initial: DocumentSnapshot;
  readonly revision: bigint | undefined;
  readonly onSelectRevision: (revision?: bigint) => void;
}

interface HistoryProps {
  readonly saved: DocumentSnapshot;
  readonly service: DocumentService;
  readonly historical: boolean;
  readonly dirty: boolean;
  readonly onSelect: (revision?: bigint) => void;
}

function DocumentHistory({ saved, service, historical, dirty, onSelect }: HistoryProps) {
  const [anchor, setAnchor] = useState<HTMLButtonElement>();
  const { documentId, revision } = saved;
  const list = useCallback(
    (query: { beforeRevision?: bigint; pageSize: number }, signal: AbortSignal) =>
      service.listRevisions({ documentId, ...query }, signal),
    [documentId, service],
  );

  return (
    <>
      <button
        type="button"
        className="work-history-trigger"
        title="版本历史"
        aria-label="版本历史"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => setAnchor(anchor ? undefined : event.currentTarget)}
      >
        <Clock3 aria-hidden="true" />
      </button>
      {anchor && (
        <WorkHistory
          anchor={anchor}
          list={list}
          icon={<FileText size={15} aria-hidden="true" />}
          saveLabel="保存文档"
          revision={revision}
          latest={revision}
          historical={historical}
          previewUnavailable={dirty ? '请等待保存完成后再打开历史版本。' : undefined}
          onClose={() => setAnchor(undefined)}
          onSelect={onSelect}
          onLatest={() => onSelect()}
        />
      )}
    </>
  );
}

function documentBlock(paper: HTMLElement | null, id: string) {
  return Array.from(paper?.querySelectorAll<HTMLElement>('[data-document-block-id]') ?? []).find(
    (node) => node.dataset.documentBlockId === id,
  );
}

function outlineElement(paper: HTMLElement | null, heading: OutlineHeading) {
  const block = documentBlock(paper, heading.blockId);
  return heading.index === undefined
    ? block
    : (block?.querySelectorAll<HTMLElement>('.document-rich-text [data-content-type="heading"]')[
        heading.index
      ] ?? block);
}

function outlineHeadingTop(paper: HTMLElement | null, heading: OutlineHeading, selecting: boolean) {
  const block = documentBlock(paper, heading.blockId);
  if (heading.index === undefined) {
    return block?.querySelector('.document-block__heading')?.getBoundingClientRect().top;
  }
  if (!selecting) {
    return outlineElement(paper, heading)?.getBoundingClientRect().top;
  }

  const source = block?.querySelector('.document-block__source');
  const node = source?.firstChild;
  const offset = heading.sourceOffset;
  if (!node || offset === undefined || node.nodeType !== Node.TEXT_NODE) {
    return;
  }

  const length = node.textContent?.length ?? 0;
  if (offset >= length) {
    return;
  }

  const range = node.ownerDocument!.createRange();
  range.setStart(node, offset);
  range.setEnd(node, offset + 1);
  return range.getBoundingClientRect().top;
}

function selectedBlocks(
  selection: DocumentSelection | undefined,
  blocks: readonly DocumentBlock[],
) {
  if (!selection) {
    return [];
  }
  if ('taskId' in selection) {
    return [selection.taskId];
  }
  if ('sectionId' in selection) {
    return [selection.sectionId];
  }
  if ('blockIds' in selection) {
    return selection.blockIds;
  }

  const { startBlockId, endBlockId } = selection.range;
  const from = blocks.findIndex(({ id }) => id === startBlockId);
  const to = blocks.findIndex(({ id }) => id === endBlockId);

  return from !== -1 && to >= from ? blocks.slice(from, to + 1).map(({ id }) => id) : [];
}

const formatCommands = [
  { command: 'undo', label: '撤销正文编辑', Icon: Undo2 },
  { command: 'redo', label: '重做正文编辑', Icon: Redo2 },
  { command: 'bold', label: '粗体', Icon: Bold },
  { command: 'italic', label: '斜体', Icon: Italic },
] as const;

function historyShortcut(event: KeyboardEvent) {
  const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey;
  const key = event.key.toLowerCase();
  if (!shortcut || (key !== 'z' && key !== 'y')) {
    return;
  }

  return key === 'y' || event.shiftKey ? 'redo' : 'undo';
}

const documentIcon = <FileText className="document-work-icon" size={18} aria-hidden="true" />;

function saveIndicator(busy: boolean, dirty: boolean, failed: boolean) {
  const saved = !busy && !dirty && !failed;
  const text = saved ? '已保存' : '有未保存修改';
  return (
    <span
      role="status"
      data-saved={saved}
      aria-busy={busy || undefined}
      data-save-error={failed || undefined}
    >
      {saved && <Check size={15} aria-hidden="true" />}
      {busy ? '保存中…' : text}
    </span>
  );
}

export function DocumentSession({
  initial,
  service,
  onBack,
  createCommandId,
  download,
  onAttachContext,
  readImage,
  readSource,
  theme = 'light',
  revision,
  onSelectRevision,
}: SessionProps) {
  const historical = revision !== undefined;
  const draft = useDocumentDraft({
    initial,
    service,
    createId: createCommandId,
    readOnly: historical,
  });
  const { saved, blocks, headings: structural, order, setBlocks, dirty, busy, error } = draft;
  const latestBlocks = useRef(blocks);
  const [markdownHeadings, setMarkdownHeadings] = useState<
    ReadonlyMap<string, readonly MarkdownHeading[]>
  >(() => new Map());
  const headings = useMemo(
    () => outlineHeadings(order, structural, markdownHeadings),
    [order, structural, markdownHeadings],
  );
  const [activeHeading, setActiveHeading] = useState<string>();
  const editingBlock = useRef<string | undefined>(undefined);
  const [pendingBlock, setPendingBlock] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const [formatting, setFormatting] = useState<DocumentFormatCommands>();
  const paper = useRef<HTMLElement>(null);
  const surface = useRef<HTMLElement>(null);
  const [deletions, setDeletions] = useState<readonly BlockDeletion[]>([]);
  const [redone, setRedone] = useState<readonly BlockDeletion[]>([]);
  const [structureTarget, setStructureTarget] = useState(false);
  const [undoProblem, setUndoProblem] = useState('');
  const currentHeading = headings.find(({ id }) => id === activeHeading)?.id ?? headings[0]?.id;
  const selectionAnchor = useRef<{ id: string; top: number } | undefined>(undefined);
  const anchoredScroll = useRef<number | undefined>(undefined);
  function beforeSelectionChange(selecting: boolean) {
    selectionAnchor.current = undefined;
    const heading = headings.find(({ id }) => id === currentHeading);
    if (heading?.index !== undefined) {
      const top = outlineHeadingTop(paper.current, heading, selecting);
      if (top !== undefined) {
        selectionAnchor.current = { id: heading.id, top };
      }
    }
  }
  const context = useDocumentContext(saved, blocks, dirty, onAttachContext, beforeSelectionChange);
  const editable = !historical && !context.selecting;

  useLayoutEffect(() => {
    const anchor = selectionAnchor.current;
    selectionAnchor.current = undefined;
    if (!anchor) {
      return;
    }

    const heading = headings.find(({ id }) => id === anchor.id);
    const sheet = paper.current?.parentElement;
    if (heading && sheet) {
      const top = outlineHeadingTop(paper.current, heading, context.selecting);
      if (top !== undefined) {
        sheet.scrollBy({ top: top - anchor.top });
        anchoredScroll.current = sheet.scrollTop;
      }
    }
  }, [context.selecting, headings]);

  useLayoutEffect(() => {
    latestBlocks.current = blocks;
  }, [blocks]);

  const handleMarkdownHeadings = useCallback((id: string, next: readonly MarkdownHeading[]) => {
    setMarkdownHeadings((previous) => {
      const current = previous.get(id) ?? [];
      if (
        next.length === current.length &&
        next.every(
          (heading, index) =>
            heading.text === current[index]?.text &&
            heading.level === current[index]?.level &&
            heading.sourceOffset === current[index]?.sourceOffset,
        )
      ) {
        return previous;
      }

      return new Map(previous).set(id, next);
    });
  }, []);

  useEffect(() => {
    if (leaving && !dirty) {
      onBack();
    }
  }, [leaving, dirty, onBack]);

  useLayoutEffect(() => {
    const root = paper.current;
    if (!pendingBlock || !root) {
      return;
    }

    const document = root.ownerDocument;
    const observer = new MutationObserver(focusPending);
    function cancel() {
      observer.disconnect();
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', moved);
    }
    function moved(event: FocusEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest('.document-insert') &&
        !documentBlock(root, pendingBlock!)?.contains(event.target)
      ) {
        cancel();
      }
    }
    function focusPending() {
      const element = documentBlock(root, pendingBlock!);
      const input = element?.querySelector<HTMLElement>('input,textarea,[contenteditable="true"]');
      if (input) {
        cancel();
        element?.scrollIntoView({ block: 'nearest' });
        input.focus();
      }
    }
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['contenteditable'],
    });
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', moved);
    focusPending();
    return () => {
      observer.disconnect();
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', moved);
    };
  }, [pendingBlock]);

  const handleBlockFocus = useCallback(
    (block: DocumentBlock, sectionId: string | undefined, richText: boolean) => {
      editingBlock.current = block.id;
      if (!richText) {
        setFormatting(undefined);
      }
      if (sectionId) {
        setActiveHeading(sectionId);
      }
    },
    [],
  );

  const handleBlockChange = useCallback(
    (replacement: DocumentBlock) => {
      setStructureTarget(false);
      setRedone([]);
      setUndoProblem('');
      setBlocks((previous) =>
        previous.map((item) => (item.id === replacement.id ? replacement : item)),
      );
    },
    [setBlocks],
  );

  function handleBlockInsert(block: DocumentBlock) {
    setStructureTarget(false);
    setRedone([]);
    setUndoProblem('');
    const after = editingBlock.current;
    setBlocks((previous) => {
      const insertion = previous.findIndex((item) => item.id === after) + 1;
      const at = insertion || previous.length;

      return [...previous.slice(0, at), block, ...previous.slice(at)];
    });
    editingBlock.current = block.id;
    setFormatting(undefined);
    setPendingBlock(block.id);
    if (block.kind === 'heading') {
      setActiveHeading(block.id);
    }
  }

  const applyBlockDeletion = useCallback(
    (id: string) => {
      const deletion = captureBlockDeletion(latestBlocks.current, id);
      if (!deletion) {
        return false;
      }

      setDeletions((previous) => [...previous, deletion]);
      setStructureTarget(true);
      setUndoProblem('');
      setBlocks((previous) => deleteDocumentBlock(previous, id));

      if (editingBlock.current === id) {
        editingBlock.current = undefined;
      }
      setFormatting(undefined);
      surface.current?.focus({ preventScroll: true });
      setActiveHeading((current) =>
        current === id || current?.startsWith(id + '#heading-') ? undefined : current,
      );

      return true;
    },
    [setBlocks],
  );

  const handleBlockDelete = useCallback(
    (id: string) => {
      if (applyBlockDeletion(id)) {
        setRedone([]);
      }
    },
    [applyBlockDeletion],
  );

  const handleOutlineSelect = useCallback(
    (id: string) => {
      const heading = headings.find((item) => item.id === id);
      if (!heading) {
        return;
      }

      editingBlock.current = heading.blockId;
      setActiveHeading(id);
      setFormatting(undefined);
      const sheet = paper.current?.parentElement;
      if (context.selecting && heading.index !== undefined && sheet) {
        const top = outlineHeadingTop(paper.current, heading, true);
        if (top !== undefined) {
          sheet.scrollBy({ top: top - sheet.getBoundingClientRect().top });
        }
      } else {
        outlineElement(paper.current, heading)?.scrollIntoView({ block: 'start' });
      }
      anchoredScroll.current = sheet?.scrollTop;
    },
    [headings, context.selecting],
  );

  function undoDeletion() {
    const deletion = deletions.at(-1);
    if (!deletion) {
      return;
    }

    let restored: readonly DocumentBlock[] | undefined;
    try {
      restored = restoreDeletedBlock(blocks, deletion);
    } catch (error) {
      setUndoProblem(
        '无法安全撤销此删除。' +
          (error instanceof Error ? error.message : '请在版本历史中查看原内容。'),
      );

      return;
    }
    if (!restored) {
      setUndoProblem('关联任务已修改，无法安全撤销此删除。请在版本历史中查看原内容。');
      return;
    }
    setUndoProblem('');
    setBlocks(() => restored);
    setDeletions((previous) => previous.slice(0, -1));
    setRedone((previous) => [...previous, deletion]);
  }

  function redoDeletion() {
    const deletion = redone.at(-1);
    if (deletion && applyBlockDeletion(deletion.block.id)) {
      setRedone((previous) => previous.slice(0, -1));
    }
  }

  const keys = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) {
      return;
    }

    const element = event.target instanceof Element ? event.target : undefined;
    if (
      event.key === 'Escape' &&
      context.picking &&
      !element?.closest('[role="dialog"], [role="menu"], [role="listbox"]')
    ) {
      event.preventDefault();
      context.finishSelection();
      return;
    }
    const command = historyShortcut(event);
    const input = element?.closest(
      'input, textarea, [role="dialog"], [role="menu"], [role="listbox"]',
    );

    if (!editable || !command || input) {
      return;
    }

    const richText = element?.closest('[contenteditable="true"]');
    if (richText && !structureTarget) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (formatting && !structureTarget) {
      formatting[command]();
    } else if (command === 'redo') {
      redoDeletion();
    } else {
      undoDeletion();
    }
  });

  useEffect(() => {
    const document = surface.current?.ownerDocument;
    const handleKey = (event: KeyboardEvent) => keys(event);
    document?.addEventListener('keydown', handleKey, true);
    return () => document?.removeEventListener('keydown', handleKey, true);
  }, []);

  function handlePaperScroll({ currentTarget }: UIEvent<HTMLDivElement>) {
    if (currentTarget.scrollLeft !== 0) {
      currentTarget.scrollLeft = 0;
    }
    if (anchoredScroll.current === currentTarget.scrollTop) {
      return;
    }

    anchoredScroll.current = undefined;
    const bounds = currentTarget.getBoundingClientRect();
    const remaining =
      currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight;
    const atEnd = currentTarget.clientHeight > 0 && remaining < 1;
    const threshold = atEnd ? bounds.bottom : bounds.top + 48;
    const nodes = context.selecting
      ? headings.filter(
          (heading) => heading.index === undefined || heading.sourceOffset !== undefined,
        )
      : headings;
    let start = 0;
    let end = nodes.length;
    while (start < end) {
      const middle = Math.floor((start + end) / 2);
      if (
        (outlineHeadingTop(paper.current, nodes[middle]!, context.selecting) ?? Infinity) <=
        threshold
      ) {
        start = middle + 1;
      } else {
        end = middle;
      }
    }
    const id = nodes[start - 1]?.id;
    if (id) {
      setActiveHeading(id);
    }
  }

  function handleBack() {
    if (dirty) {
      setLeaving(true);
    } else {
      onBack();
    }
  }

  function handleAttachmentRange() {
    if (context.picking && paper.current) {
      context.select(pickDocumentRange(paper.current, blocks));
    }
  }

  function handleRevisionSelect(next?: bigint) {
    if (!dirty) {
      context.close();
      onSelectRevision(next);
    }
  }

  function renderShare(download: RequestWorkDownload) {
    async function handleDownload(format: 'docx' | 'markdown' | 'html', signal: AbortSignal) {
      if (dirty) {
        throw new Error('请等待保存完成后再导出。');
      }

      const file = await service.export(
        { documentId: saved.documentId, revision: saved.revision, format },
        signal,
      );

      return downloadWork(download, file, signal);
    }

    return (
      <WorkExport
        title={saved.title}
        historical={historical}
        icon={<Share size={16} aria-hidden="true" />}
        onOpen={context.close}
        formats={[
          {
            format: 'Word 文档',
            extension: 'DOCX',
            description: '在 Word 中打开并继续编辑。',
            downloadLabel: '下载 Word',
            onDownload: (signal) => handleDownload('docx', signal),
          },
          {
            format: 'Markdown',
            extension: 'MD',
            description: '用于阅读正文、复制内容和引用。',
            downloadLabel: '下载 Markdown',
            onDownload: (signal) => handleDownload('markdown', signal),
          },
          {
            format: '离线 HTML',
            extension: 'HTML',
            description: '在浏览器中离线阅读。',
            downloadLabel: '下载离线 HTML',
            onDownload: (signal) => handleDownload('html', signal),
          },
        ]}
      />
    );
  }

  const onPick = context.picking ? context.pickBlock : undefined;
  const body = useMemo(() => {
    const chosen = new Set(selectedBlocks(context.target?.selection, blocks));
    const views = [];
    let sectionId: string | undefined;
    for (const block of blocks) {
      if (block.kind === 'heading') {
        sectionId = block.id;
      }
      views.push(
        <DocumentBlockView
          key={block.id}
          block={block}
          sectionId={sectionId}
          editable={editable}
          selecting={context.selecting}
          readSource={readSource}
          chosen={chosen.has(block.id)}
          onFocus={handleBlockFocus}
          onFormatting={setFormatting}
          onHeadings={handleMarkdownHeadings}
          onChange={handleBlockChange}
          onDelete={handleBlockDelete}
          onPick={onPick}
          contextMarker={
            context.target?.anchor.dataset.documentBlockId === block.id
              ? context.contextMarker
              : undefined
          }
        />,
      );
    }
    return <DocumentBody blocks={blocks}>{views}</DocumentBody>;
  }, [
    blocks,
    context.contextMarker,
    context.selecting,
    context.target,
    editable,
    handleBlockChange,
    handleBlockDelete,
    handleBlockFocus,
    handleMarkdownHeadings,
    onPick,
    readSource,
  ]);

  function renderFormatTools() {
    const commands = editable ? formatting : undefined;
    return (
      <div className="document-format-tools">
        {formatCommands.map(({ command, label, Icon }) => {
          const history = command === 'undo' || command === 'redo';
          const useStructure = history && structureTarget;
          const action = useStructure ? undefined : commands?.[command];
          const structure = editable && !action;
          const undoStructure = structure && command === 'undo' && deletions.length > 0;
          const redoStructure = structure && command === 'redo' && redone.length > 0;
          let text: string = label;
          if (undoStructure) {
            text = '撤销删除';
          } else if (redoStructure) {
            text = '重做删除';
          }
          return (
            <button
              key={command}
              type="button"
              title={text}
              aria-label={text}
              disabled={!action && !undoStructure && !redoStructure}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                if (undoStructure) {
                  undoDeletion();
                } else if (redoStructure) {
                  redoDeletion();
                } else {
                  action?.();
                }
              }}
            >
              <Icon size={17} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <main ref={surface} tabIndex={-1} className="document-surface" data-document-theme={theme}>
      <WorkHeader
        leading={documentIcon}
        title={saved.title}
        titleEditor={editable ? draft.titleEditor : undefined}
        titleLabel="文档名称"
        onBack={handleBack}
        toolbar={
          !historical && (
            <div
              className="document-toolbar"
              role="toolbar"
              aria-label="文档编辑"
              inert={context.selecting}
            >
              {renderFormatTools()}
              <span className="document-toolbar__separator" />
              <DocumentInsert
                disabled={!editable}
                createId={createCommandId}
                readImage={readImage}
                onInsert={handleBlockInsert}
              />
            </div>
          )
        }
        status={!historical && saveIndicator(busy, dirty, Boolean(error))}
        actions={
          <>
            <DocumentHistory
              saved={saved}
              service={service}
              historical={historical}
              dirty={dirty}
              onSelect={handleRevisionSelect}
            />
            {context.tools}
            {download && renderShare(download)}
          </>
        }
      />
      {historical && (
        <WorkHeaderNotice>
          历史版 · 只读
          <Button label="返回最新版" onActivate={() => onSelectRevision()} />
        </WorkHeaderNotice>
      )}
      {error && (
        <div className="document-error" role="alert">
          {error}
          <Button label="重试保存" onActivate={() => void draft.retry()} />
        </div>
      )}
      {undoProblem && (
        <div className="document-error" role="alert">
          {undoProblem}
        </div>
      )}
      <div className="document-workspace">
        <DocumentOutline
          headings={headings}
          active={currentHeading}
          selecting={context.selecting}
          onSelect={handleOutlineSelect}
        />
        <div className="document-sheet" onScroll={handlePaperScroll}>
          <article
            ref={paper}
            className="document-paper"
            data-picking={context.picking}
            aria-label="文档正文"
            onMouseUp={handleAttachmentRange}
            onKeyUp={(event) => {
              if (event.key === 'Enter') {
                handleAttachmentRange();
              }
            }}
          >
            <div className="document-paper__header" aria-hidden="true">
              {saved.title}
            </div>
            {blocks.length === 0 && editable && (
              <Button
                label="开始写正文"
                onActivate={() =>
                  handleBlockInsert({ kind: 'text', id: createCommandId(), markdown: '' })
                }
              />
            )}
            {body}
          </article>
        </div>
      </div>
      {context.picking && <WorkNoteHint>点击或拖动选择文档内容，按 Esc 退出。</WorkNoteHint>}
      {context.overlay}
      <Dialog
        title={busy ? '文档正在保存' : '存在未保存的文档修改'}
        open={leaving && dirty}
        closeLabel="继续编辑"
        onRequestClose={() => setLeaving(false)}
      >
        {busy ? (
          <p>保存完成后即可返回工作台。</p>
        ) : (
          <Button label="离开并放弃未保存内容" tone="danger" onActivate={onBack} />
        )}
      </Dialog>
    </main>
  );
}
