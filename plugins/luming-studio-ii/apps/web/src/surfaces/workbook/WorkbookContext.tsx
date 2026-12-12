import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, MessageSquare, X } from 'lucide-react';
import type {
  Workbook,
  WorkbookSelectionTarget,
  WorkbookSheetSnapshot,
} from '../../data/workbooks/index.js';
import {
  AnchoredPopover,
  WorkNoteComposer,
  WorkNoteTools,
  type AnchoredPopoverCloseReason,
} from '../../ui/base/index.js';
import type { WorkbookContextHandle } from './WorkbookEditor.js';
import { selectionAddress } from './chart-range.js';
import { selectWorkbookContext, type WorkbookContextDraft } from './workbook-context.js';
import './workbook-context.css';

type Selected = NonNullable<ReturnType<typeof selectWorkbookContext>>;
type AttachContext = (draft: WorkbookContextDraft) => Promise<void>;
type Draft = Selected & { readonly text: string };

interface ContextPickerOptions {
  readonly workbook: Workbook;
  readonly source: readonly WorkbookSheetSnapshot[];
  readonly dirty: boolean;
  readonly onAttach: AttachContext | undefined;
}

interface ComposerProps {
  readonly draft: Draft;
  readonly anchor: Element;
  readonly toolbar: Element | null;
  readonly nearCell: boolean;
  readonly canAttach: boolean;
  readonly busy: boolean;
  readonly problem: string;
  readonly onChange: (text: string) => void;
  readonly onDismiss: () => void;
  readonly onCancel: () => void;
  readonly onSubmit: () => void;
  readonly restoreFocus: () => void;
}

function ContextComposer({
  draft,
  anchor,
  toolbar,
  nearCell,
  canAttach,
  busy,
  problem,
  onChange,
  onDismiss,
  onCancel,
  onSubmit,
  restoreFocus,
}: ComposerProps) {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const workbook = anchor.closest('.workbook-surface');
    function handleNativeFocus(event: Event) {
      if (event.target instanceof Element && event.target.matches('.luckysheet-cell-input')) {
        panel.current?.querySelector('textarea')?.focus({ preventScroll: true });
      }
    }

    workbook?.addEventListener('focusin', handleNativeFocus);
    return () => workbook?.removeEventListener('focusin', handleNativeFocus);
  }, [anchor]);

  function handleDismiss(reason: AnchoredPopoverCloseReason) {
    if (!busy && reason === 'escape') {
      onDismiss();
    }
  }

  function handleFocusRestore() {
    const document = anchor.ownerDocument;
    queueMicrotask(() => {
      if (document.activeElement === document.body) {
        restoreFocus();
      }
    });
  }

  return (
    <AnchoredPopover
      open
      anchor={anchor}
      dismissAnchor={toolbar}
      label="附加表格上下文"
      placement={nearCell ? 'top' : 'bottom'}
      arrow
      initialFocus={() => {
        const input = panel.current?.querySelector('textarea');
        input?.focus({ preventScroll: true });
        if (input && input.ownerDocument.activeElement !== input) {
          requestAnimationFrame(() => input.focus({ preventScroll: true }));
        }
      }}
      restoreFocus={handleFocusRestore}
      onRequestClose={handleDismiss}
    >
      <div ref={panel} className="workbook-context-popover work-note-composer-popover">
        <WorkNoteComposer
          formless
          target={{
            label: draft.label,
            excerpt: draft.excerpt,
            closeIcon: <X size={15} />,
            closeLabel: '关闭上下文',
            onClose: onDismiss,
          }}
          notice={
            <>
              {!canAttach && <p role="status">请在 Codex 中打开这个工作簿，再附加所选上下文。</p>}
              {problem && <p role="alert">{problem}</p>}
            </>
          }
          submitIcon={<ArrowUp size={20} />}
          maximumLength={4000}
          label="修改指令"
          placeholder="输入修改要求"
          submitLabel="附加到 Codex 对话"
          value={draft.text}
          onChange={onChange}
          onSubmit={onSubmit}
          onCancel={onCancel}
          disabled={busy}
          submitDisabled={!canAttach}
        />
      </div>
    </AnchoredPopover>
  );
}

function matchesTarget(draft: Draft, target: WorkbookSelectionTarget) {
  const addresses = target.ranges.map(selectionAddress).toSorted();
  return (
    draft.selection.sheetId === target.sheetId &&
    draft.selection.addresses.toSorted().join(',') === addresses.join(',')
  );
}

export function useWorkbookContext({ workbook, source, dirty, onAttach }: ContextPickerOptions) {
  const [selecting, setSelecting] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [cellAnchor, setCellAnchor] = useState<HTMLSpanElement | null>(null);
  const [toolbar, setToolbar] = useState<HTMLButtonElement | null>(null);
  const editor = useRef<WorkbookContextHandle>(null);
  const attaching = useRef<Selected['selection'] | undefined>(undefined);

  function handleCancel() {
    setSelecting(false);
    setDraft(undefined);
    setProblem('');
  }

  function handleDismiss() {
    if (busy) {
      return;
    }

    setSelecting(false);
    setProblem('');
    if (!draft?.text.trim()) {
      setDraft(undefined);
    }
  }

  function handleToggle() {
    if (selecting) {
      handleDismiss();
    } else {
      setSelecting(true);
      editor.current?.focus();
    }
  }

  function handleSelect(target: WorkbookSelectionTarget) {
    if (busy || dirty) {
      return;
    }

    setSelecting(true);
    if (draft?.text.trim()) {
      setProblem(matchesTarget(draft, target) ? '' : '请先附加或取消原选区的指令，再选择新范围。');
      return;
    }

    const selected = selectWorkbookContext(workbook, source, target);
    if (selected) {
      setProblem('');
      setDraft({ ...selected, text: '' });
    }
  }

  function handleChange(text: string) {
    if (draft) {
      setProblem('');
      setDraft({ ...draft, text });
    }
  }

  async function attach(request: WorkbookContextDraft, deliver: AttachContext) {
    await deliver(request);
    handleCancel();
  }

  function handleSubmit() {
    const text = draft?.text.trim();
    if (!draft || !text || attaching.current === draft.selection) {
      return;
    }
    if (!onAttach) {
      return;
    }

    attaching.current = draft.selection;
    setBusy(true);
    setProblem('');
    void attach({ ...draft.selection, text }, onAttach)
      .catch((error: unknown) => {
        attaching.current = undefined;
        setProblem(error instanceof Error ? error.message : '无法附加所选上下文，请重试。');
      })
      .finally(() => setBusy(false));
  }

  const tools = (
    <WorkNoteTools
      annotationIcon={<MessageSquare fill={selecting ? 'currentColor' : 'none'} />}
      annotationRef={setToolbar}
      annotationLabel="选取上下文"
      annotationHint={draft?.text.trim() ? '恢复修改指令草稿' : '选取表格上下文并附加到 Codex'}
      listIcon={null}
      active={selecting}
      open={false}
      hideList
      unavailable="保存当前修改后即可选取上下文"
      onAnnotate={dirty || busy ? undefined : handleToggle}
    />
  );
  const anchor = cellAnchor ?? toolbar;
  const overlay =
    selecting &&
    (draft && anchor ? (
      <ContextComposer
        draft={draft}
        anchor={anchor}
        toolbar={toolbar}
        nearCell={Boolean(cellAnchor)}
        canAttach={Boolean(onAttach)}
        problem={problem}
        busy={busy}
        onChange={handleChange}
        onDismiss={handleDismiss}
        onCancel={handleCancel}
        onSubmit={handleSubmit}
        restoreFocus={() => editor.current?.focus()}
      />
    ) : (
      <p className="workbook-context-hint" role="status">
        点击或拖动选择单元格，可用 Ctrl 或 ⌘ 追加选区。
      </p>
    ));

  return {
    tools,
    overlay,
    editor,
    selecting,
    target: selecting ? draft?.selection : undefined,
    setCellAnchor,
    select: dirty ? undefined : handleSelect,
    dismiss: handleDismiss,
  };
}
