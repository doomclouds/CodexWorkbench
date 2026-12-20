import { ArrowUp, MessageSquare, X } from 'lucide-react';
import { useRef, useState, type MouseEvent } from 'react';
import type {
  DocumentBlock,
  DocumentSelection,
  DocumentSnapshot,
} from '../../data/documents/index.js';
import { AnchoredPopover, WorkNoteComposer, WorkNoteTools } from '../../ui/base/index.js';
import { blockLabel } from './DocumentBlocks.js';

export interface DocumentContextDraft {
  readonly documentId: string;
  readonly documentTitle: string;
  readonly revision: bigint;
  readonly selection: DocumentSelection;
  readonly excerpt: string;
  readonly text: string;
}

interface Target {
  readonly selection: DocumentSelection;
  readonly anchor: HTMLElement;
  readonly position?:
    | { readonly x: number; readonly y: number; readonly height: number }
    | undefined;
  readonly backwards?: boolean;
  readonly excerpt: string;
  readonly label: string;
}

type SelectionBoundary = {
  readonly id: string;
  readonly offset: number;
  readonly block: HTMLElement;
};

const blockSelector = '[data-document-block-id]';

function localPosition(block: HTMLElement, x: number, top: number, bottom: number) {
  const rect = block.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return;
  }

  return {
    x: Math.max(0, Math.min(1, (x - rect.left) / rect.width)),
    y: Math.max(0, (top - rect.top) / rect.height),
    height: Math.min(1, (bottom - top) / rect.height),
  };
}

function rangeBoundary(
  root: HTMLElement,
  node: Node,
  offset: number,
): SelectionBoundary | undefined {
  const parent = node instanceof Element ? node : node.parentElement;
  const source = parent?.closest('[data-document-source]');
  const block = source?.closest<HTMLElement>(blockSelector);
  const id = block?.dataset.documentBlockId;
  if (!source || !block || !id) {
    return;
  }
  if (!root.contains(source)) {
    return;
  }

  const before = root.ownerDocument.createRange();
  before.selectNodeContents(source);
  before.setEnd(node, offset);

  return { id, offset: before.toString().length, block };
}

function rangeExcerpt(
  blocks: readonly DocumentBlock[],
  first: SelectionBoundary,
  last: SelectionBoundary,
) {
  const from = blocks.findIndex(({ id }) => id === first.id);
  const to = blocks.findIndex(({ id }) => id === last.id);

  return blocks
    .slice(from, to + 1)
    .map((block) => {
      const start = block.id === first.id ? first.offset : 0;
      const end = block.id === last.id ? last.offset : undefined;
      switch (block.kind) {
        case 'heading':
          return block.text.slice(start, end);
        case 'text':
          return block.markdown.slice(start, end);
        case 'table':
        case 'figure':
        case 'image':
        case 'reference':
        case 'task':
          return blockLabel(block);
      }
    })
    .join('\n\n');
}

export function pickDocumentRange(
  root: HTMLElement,
  blocks: readonly DocumentBlock[],
): Target | undefined {
  const selected = root.ownerDocument.getSelection();
  if (!selected || selected.isCollapsed || selected.rangeCount !== 1) {
    return;
  }

  const range = selected.getRangeAt(0);
  const first = rangeBoundary(root, range.startContainer, range.startOffset);
  const last = rangeBoundary(root, range.endContainer, range.endOffset);
  if (!first || !last) {
    return;
  }

  const excerpt = rangeExcerpt(blocks, first, last);
  if (!excerpt.trim()) {
    return;
  }

  const backwards =
    selected.focusNode === range.startContainer && selected.focusOffset === range.startOffset;
  const anchor = backwards ? first.block : last.block;
  const lines = range.getClientRects?.();
  const line = lines?.[backwards ? 0 : lines.length - 1];
  return {
    selection: {
      range: {
        startBlockId: first.id,
        endBlockId: last.id,
        startOffset: first.offset,
        endOffset: last.offset,
      },
    },
    anchor,
    backwards,
    position:
      line && localPosition(anchor, backwards ? line.left : line.right, line.top, line.bottom),
    excerpt,
    label: first.id === last.id ? '选中文字' : '跨段落选区',
  };
}

export function useDocumentContext(
  snapshot: DocumentSnapshot,
  blocks: readonly DocumentBlock[],
  dirty: boolean,
  onAttach: ((draft: DocumentContextDraft) => Promise<void>) | undefined,
  beforeSelectionChange: (selecting: boolean) => void,
) {
  const [toolbar, setToolbar] = useState<HTMLButtonElement>();
  const [draft, setDraft] = useState<
    Target & { readonly revision: bigint; readonly blocks: readonly DocumentBlock[] }
  >();
  const [marker, setMarker] = useState<HTMLSpanElement | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const composer = useRef<HTMLDivElement>(null);
  const selecting = Boolean(toolbar);
  const target = selecting ? draft : undefined;
  const resumable = draft?.revision === snapshot.revision && draft.blocks === blocks;
  const picking = selecting && !target;

  function clearDraft() {
    setDraft(undefined);
    setText('');
  }

  function handleClose(discard = false) {
    if (selecting) {
      beforeSelectionChange(true);
    }
    const selection = target?.anchor.ownerDocument.getSelection();
    const paper = target?.anchor.closest('.document-paper');
    if (selection?.anchorNode && paper?.contains(selection.anchorNode)) {
      selection.removeAllRanges();
    }

    setToolbar(undefined);
    if (discard || !text) {
      clearDraft();
    }
    setProblem('');
  }

  function finishSelection(discard = false) {
    handleClose(discard);
    toolbar?.focus({ preventScroll: true });
  }

  function select(value: Target | undefined) {
    if (picking && value) {
      setDraft({ ...value, revision: snapshot.revision, blocks });
      setProblem('');
    }
  }

  function pickBlock(block: DocumentBlock, anchor: HTMLElement, event: MouseEvent) {
    const label = blockLabel(block);
    const selection = semanticSelection(block);
    const bounds = anchor.getBoundingClientRect();
    const position = event.detail
      ? localPosition(
          anchor,
          event.clientX,
          Math.max(bounds.top, event.clientY - 48),
          Math.min(bounds.bottom, event.clientY + 48),
        )
      : undefined;
    select({ selection, anchor, position, label, excerpt: label });
  }

  function handleCancel() {
    if (!busy) {
      finishSelection(true);
    }
  }

  async function handleAttach() {
    const instruction = text.trim();
    if (!onAttach || !target || !instruction) {
      return;
    }
    if (dirty || busy) {
      return;
    }

    setBusy(true);
    setProblem('');
    try {
      await onAttach({
        documentId: snapshot.documentId,
        documentTitle: snapshot.title,
        revision: snapshot.revision,
        selection: target.selection,
        excerpt: target.excerpt,
        text: instruction,
      });
      finishSelection(true);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : '附加失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  function handleAnnotate(anchor: HTMLButtonElement) {
    if (busy) {
      return;
    }

    if (selecting) {
      finishSelection();
    } else {
      if (resumable && draft.anchor.isConnected) {
        draft.anchor.scrollIntoView({ block: 'nearest' });
      } else {
        beforeSelectionChange(false);
        clearDraft();
      }
      setToolbar(anchor);
      anchor.focus({ preventScroll: true });
    }
  }

  function handlePopoverClose(reason: string) {
    if (reason === 'escape' && !busy) {
      finishSelection();
    }
  }

  const tools = (
    <WorkNoteTools
      annotationIcon={
        <MessageSquare size={18} aria-hidden="true" fill={selecting ? 'currentColor' : 'none'} />
      }
      listIcon={null}
      active={selecting}
      open={Boolean(target)}
      hideList
      annotationHint={resumable ? '继续填写备注' : undefined}
      onAnnotate={handleAnnotate}
    />
  );

  const contextMarker = target?.position && (
    <span
      aria-hidden="true"
      className="document-context-anchor"
      ref={setMarker}
      style={{
        left: target.position.x * 100 + '%',
        top: target.position.y * 100 + '%',
        height: target.position.height * 100 + '%',
      }}
    />
  );
  const overlay = target && (
    <AnchoredPopover
      open={!target.position || Boolean(marker)}
      anchor={target.position ? marker : target.anchor}
      dismissAnchor={toolbar}
      placement={target.backwards ? 'top' : 'bottom'}
      label="附加文档上下文"
      onRequestClose={handlePopoverClose}
      initialFocus={() => {
        requestAnimationFrame(() =>
          composer.current?.querySelector('textarea')?.focus({ preventScroll: true }),
        );
      }}
    >
      <div ref={composer} className="document-context-popover work-note-composer-popover">
        <WorkNoteComposer
          formless
          target={{
            label: target.label,
            excerpt: target.excerpt.slice(0, 240),
            closeIcon: <X size={15} aria-hidden="true" />,
            closeLabel: '关闭上下文',
            onClose: () => finishSelection(),
          }}
          notice={
            <>
              {!onAttach && <p role="status">请在 Codex 中打开文档再附加。</p>}
              {dirty && <p role="status">请等待保存完成后再附加。</p>}
              {problem && <p role="alert">{problem}</p>}
            </>
          }
          submitIcon={<ArrowUp size={20} aria-hidden="true" />}
          maximumLength={4000}
          label="修改指令"
          placeholder="输入修改要求…"
          submitLabel="附加到草稿"
          value={text}
          onChange={setText}
          onSubmit={() => void handleAttach()}
          onCancel={handleCancel}
          disabled={busy}
          submitDisabled={!onAttach || dirty}
        />
      </div>
    </AnchoredPopover>
  );

  return {
    selecting,
    picking,
    target,
    contextMarker,
    close: handleClose,
    finishSelection,
    select,
    pickBlock,
    tools,
    overlay,
  };
}

function semanticSelection(block: DocumentBlock): DocumentSelection {
  switch (block.kind) {
    case 'task':
      return { taskId: block.id };
    case 'heading':
      return { sectionId: block.id };
    case 'text':
    case 'table':
    case 'figure':
    case 'image':
    case 'reference':
      return { blockIds: [block.id] };
  }
}
