import { Bold, Check, Clock3, FileText, Italic, Redo2, Share, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type UIEvent } from 'react';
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
  StatePanel,
  WorkExport,
  WorkHeader,
  WorkHeaderNotice,
  WorkHistory,
} from '../../ui/base/index.js';
import { DocumentBlockView } from './DocumentBlocks.js';
import {
  pickDocumentRange,
  useDocumentContext,
  type DocumentContextDraft,
} from './DocumentContext.js';
import { DocumentInsert, type InsertType, type ReadDocumentImage } from './DocumentInsert.js';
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

function DocumentShare({
  saved,
  service,
  dirty,
  download,
  onOpen,
}: {
  readonly saved: DocumentSnapshot;
  readonly service: DocumentService;
  readonly dirty: boolean;
  readonly download: RequestWorkDownload;
  readonly onOpen: () => void;
}) {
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
      icon={<Share size={16} aria-hidden="true" />}
      onOpen={onOpen}
      formats={[
        {
          format: 'Word 文档 (.docx)',
          description: '在 Word 中打开并继续编辑。',
          downloadLabel: '下载 Word',
          onDownload: (signal) => handleDownload('docx', signal),
        },
        {
          format: 'Markdown (.md)',
          description: '用于阅读正文、复制内容和引用。',
          downloadLabel: '下载 Markdown',
          onDownload: (signal) => handleDownload('markdown', signal),
        },
        {
          format: '离线 HTML (.html)',
          description: '在浏览器中离线阅读。',
          downloadLabel: '下载离线 HTML',
          onDownload: (signal) => handleDownload('html', signal),
        },
      ]}
    />
  );
}

function documentBlock(paper: HTMLElement | null, id: string) {
  return Array.from(paper?.querySelectorAll<HTMLElement>('[data-document-block-id]') ?? []).find(
    (node) => node.dataset.documentBlockId === id,
  );
}

function relatedTo(block: DocumentBlock, removed: string): DocumentBlock {
  if (block.kind === 'task' && block.relatedBlockIds?.includes(removed)) {
    return { ...block, relatedBlockIds: block.relatedBlockIds.filter((id) => id !== removed) };
  }

  return block;
}

function newBlockId(kind: InsertType, createId: () => string) {
  const id = createId();

  return kind === 'task' ? 'T-' + id.slice(0, 12) : id;
}

function savedStatus(busy: boolean, dirty: boolean) {
  if (busy) {
    return '保存中…';
  }

  return dirty ? '有未保存修改' : '已保存';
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

function DocumentFormatTools({
  commands,
}: {
  readonly commands: DocumentFormatCommands | undefined;
}) {
  return (
    <div className="document-format-tools">
      {formatCommands.map(({ command, label, Icon }) => (
        <button
          key={command}
          type="button"
          title={label}
          aria-label={label}
          disabled={!commands}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => commands?.[command]()}
        >
          <Icon size={17} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function DocumentSession({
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
  const { saved, blocks, setBlocks, dirty, busy, error } = draft;
  const context = useDocumentContext(saved, dirty, onAttachContext);
  const chosen = selectedBlocks(context.target?.selection, blocks);
  const [activeHeading, setActiveHeading] = useState<string>();
  const [editingBlock, setEditingBlock] = useState<string>();
  const [pendingBlock, setPendingBlock] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const [formatting, setFormatting] = useState<DocumentFormatCommands>();
  const paper = useRef<HTMLElement>(null);
  const headings = blocks.filter((block) => block.kind === 'heading');
  const currentHeading = activeHeading ?? headings[0]?.id;
  const editable = !historical && !context.selecting;
  const status = savedStatus(busy, dirty);

  useEffect(() => {
    if (leaving && !dirty) {
      onBack();
    }
  }, [leaving, dirty, onBack]);

  useLayoutEffect(() => {
    if (pendingBlock) {
      const element = documentBlock(paper.current, pendingBlock);
      element?.scrollIntoView({ block: 'nearest' });
      element?.querySelector<HTMLElement>('input,textarea,[contenteditable="true"]')?.focus();
    }
  }, [pendingBlock]);

  function handleBlockFocus(id: string) {
    setEditingBlock(id);
    const end = blocks.findIndex((block) => block.id === id);
    const kind = blocks[end]?.kind;
    if (kind !== 'text' && kind !== 'task') {
      setFormatting(undefined);
    }
    const preceding = blocks.slice(0, end + 1).findLast((block) => block.kind === 'heading');
    if (preceding) {
      setActiveHeading(preceding.id);
    }
  }

  function handleBlockInsert(block: DocumentBlock) {
    setBlocks((previous) => {
      const insertion = previous.findIndex((item) => item.id === editingBlock) + 1;
      const at = insertion || previous.length;

      return [...previous.slice(0, at), block, ...previous.slice(at)];
    });
    setEditingBlock(block.id);
    setFormatting(undefined);
    setPendingBlock(block.id);
    if (block.kind === 'heading') {
      setActiveHeading(block.id);
    }
  }

  function handleBlockDelete(id: string) {
    setBlocks((previous) =>
      previous.filter((item) => item.id !== id).map((item) => relatedTo(item, id)),
    );

    if (editingBlock === id) {
      setEditingBlock(undefined);
      setFormatting(undefined);
    }
    if (activeHeading === id) {
      setActiveHeading(undefined);
    }
  }

  function handleOutlineSelect(id: string) {
    setActiveHeading(id);
    setFormatting(undefined);
    documentBlock(paper.current, id)?.scrollIntoView({ block: 'start' });
  }

  function handlePaperScroll({ currentTarget }: UIEvent<HTMLDivElement>) {
    const threshold = currentTarget.getBoundingClientRect().top + 48;
    const visible = Array.from(
      currentTarget.querySelectorAll<HTMLElement>('.document-block__heading'),
    ).findLast((heading) => heading.getBoundingClientRect().top <= threshold);
    const id = visible?.closest<HTMLElement>('[data-document-block-id]')?.dataset.documentBlockId;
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

  return (
    <main
      className="document-surface"
      data-document-theme={theme}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && context.picking) {
          event.preventDefault();
          context.finishSelection();
        }
      }}
    >
      <WorkHeader
        title={saved.title}
        titleEditor={editable ? draft.titleEditor : undefined}
        titleLabel="文档名称"
        revision={revision}
        onBack={handleBack}
        status={
          <span className="document-status" role="status">
            {status === '已保存' && <Check size={15} />}
            {status}
          </span>
        }
        actions={
          <>
            <DocumentHistory
              saved={saved}
              service={service}
              historical={historical}
              dirty={dirty}
              onSelect={handleRevisionSelect}
            />
            {download && (
              <DocumentShare
                saved={saved}
                service={service}
                dirty={dirty}
                download={download}
                onOpen={context.close}
              />
            )}
            {context.tools}
          </>
        }
      />
      {historical ? (
        <WorkHeaderNotice>
          历史版 · 只读
          <Button label="返回最新版" onActivate={() => onSelectRevision()} />
        </WorkHeaderNotice>
      ) : (
        <div className="document-toolbar" role="toolbar" aria-label="文档编辑">
          <DocumentFormatTools commands={editable ? formatting : undefined} />
          <span className="document-toolbar__separator" />
          <DocumentInsert
            disabled={!editable}
            createId={(kind) => newBlockId(kind, createCommandId)}
            readImage={readImage}
            onInsert={handleBlockInsert}
          />
          {context.selecting && <span role="status">拖选文字或选取一个内容块</span>}
        </div>
      )}
      {error && (
        <div className="document-error" role="alert">
          {error}
          <Button label="重试保存" onActivate={() => void draft.retry()} />
        </div>
      )}
      <div className="document-workspace">
        <DocumentOutline
          headings={headings}
          active={currentHeading}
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
              if (event.key === 'Enter' && context.picking) {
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
            {blocks.map((block) => (
              <DocumentBlockView
                key={block.id}
                block={block}
                blocks={blocks}
                editable={editable}
                selecting={context.selecting}
                picking={context.picking}
                readSource={readSource}
                chosen={chosen.includes(block.id)}
                onFocus={handleBlockFocus}
                onFormatting={setFormatting}
                onChange={(replacement) =>
                  setBlocks((previous) =>
                    previous.map((item) => (item.id === replacement.id ? replacement : item)),
                  )
                }
                onDelete={handleBlockDelete}
                onPick={context.pickBlock}
              />
            ))}
          </article>
        </div>
      </div>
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

function LoadDocument(props: DocumentSurfaceProps) {
  const { documentId, onBack, service } = props;
  const [snapshot, setSnapshot] = useState<DocumentSnapshot>();
  const [problem, setProblem] = useState('');
  const [revision, setRevision] = useState<bigint>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    service
      .get({ documentId, ...(revision === undefined ? {} : { revision }) }, controller.signal)
      .then((loaded) => {
        if (revision !== undefined && loaded.revision !== revision) {
          throw new Error('服务返回的文档版本与请求不一致。');
        }

        if (!controller.signal.aborted) {
          setSnapshot(loaded);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setProblem(error instanceof Error ? error.message : '无法打开文档。');
        }
      });

    return () => controller.abort();
  }, [attempt, documentId, revision, service]);

  function handleSelectRevision(next?: bigint) {
    setSnapshot(undefined);
    setProblem('');
    setRevision(next);
    setAttempt((current) => current + 1);
  }

  if (snapshot) {
    return (
      <DocumentSession
        {...props}
        initial={snapshot}
        revision={revision}
        onSelectRevision={handleSelectRevision}
      />
    );
  }

  return (
    <main className="document-surface">
      <WorkHeader title="文档" onBack={onBack} />
      {problem ? (
        <StatePanel
          kind="error"
          title="无法打开文档"
          detail={problem}
          action={<Button label="重试" onActivate={() => handleSelectRevision(revision)} />}
        />
      ) : (
        <StatePanel kind="initial-loading" title="正在读取文档…" />
      )}
    </main>
  );
}

export function DocumentSurface(props: DocumentSurfaceProps) {
  return <LoadDocument key={props.documentId} {...props} />;
}
