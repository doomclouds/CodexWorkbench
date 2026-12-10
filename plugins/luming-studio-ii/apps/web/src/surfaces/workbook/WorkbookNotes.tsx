import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, MessageSquare, X } from 'lucide-react';
import type {
  Workbook,
  WorkbookNote,
  WorkbookNoteRange,
  WorkbookNoteService,
  WorkbookNoteTarget,
} from '../../data/workbooks/index.js';
import { Button, Dialog, WorkNoteComposer, WorkNoteTools } from '../../ui/base/index.js';
import type { WorkbookNoteSelection } from './WorkbookEditor.js';
import { chartCellAddress } from './chart-range.js';
import './workbook-notes.css';

export type WorkbookNotesView =
  | { readonly kind: 'compose'; readonly target: WorkbookNoteTarget; readonly revision: bigint }
  | { readonly kind: 'list' }
  | { readonly kind: 'detail'; readonly note: WorkbookNote };

type Labels = Pick<Workbook, 'sheets'>;
export type AttachWorkbookNote = (
  note: WorkbookNote,
  addresses: readonly string[],
) => Promise<void>;
type Saved = (note: WorkbookNote) => void;

function rangeLabel(range: WorkbookNoteRange) {
  const first = chartCellAddress({ row: range.startRow, column: range.startColumn });
  const last = chartCellAddress({ row: range.endRow, column: range.endColumn });
  return first === last ? first : first + ':' + last;
}

function targetLabel(workbook: Labels, target: WorkbookNoteTarget) {
  const name = workbook.sheets.find(({ sheetId }) => target.sheetId === sheetId)?.name ?? '工作表';
  return name + ' · ' + target.ranges.map(rangeLabel).join('、');
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

interface ComposeProps {
  readonly workbookId: string;
  readonly target: WorkbookNoteTarget;
  readonly targetName: string;
  readonly revision: bigint;
  readonly service: WorkbookNoteService;
  readonly createId: () => string;
  readonly onSaved: Saved;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
}

function ComposeNote({
  workbookId,
  target,
  targetName,
  revision,
  service,
  createId,
  onSaved,
  onClose,
  restoreFocus,
}: ComposeProps) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const command = useRef<string | undefined>(undefined);
  const active = useRef<AbortController | undefined>(undefined);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => () => active.current?.abort(), []);

  function handleChange(text: string) {
    command.current = undefined;
    setProblem('');
    setValue(text);
  }

  async function save(signal: AbortSignal) {
    const note = await service.create(
      {
        workbookId,
        ...target,
        revision,
        text: value.trim(),
        commandId: (command.current ??= createId()),
      },
      signal,
    );

    if (!signal.aborted) {
      onSaved(note);
    }
  }

  function handleSubmit() {
    if (active.current) {
      return;
    }

    const controller = new AbortController();
    active.current = controller;
    setSaving(true);
    setProblem('');
    void save(controller.signal)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setProblem(errorMessage(error, '无法保存备注。'));
        }
      })
      .finally(() => {
        active.current = undefined;
        if (!controller.signal.aborted) {
          setSaving(false);
        }
      });
  }

  return (
    <Dialog
      open
      title="添加备注"
      closeLabel="关闭备注编辑器"
      initialFocus={() => container.current?.querySelector('textarea')?.focus()}
      restoreFocus={restoreFocus}
      onRequestClose={() => {
        if (!saving) {
          onClose();
        }
      }}
    >
      <div ref={container} className="workbook-notes">
        <WorkNoteComposer
          formless
          target={{ label: targetName, closeIcon: <X size={14} />, onClose }}
          notice={problem && <p role="alert">{problem}</p>}
          submitIcon={<ArrowUp size={17} />}
          maximumLength={4000}
          label="备注内容"
          submitLabel="保存备注"
          value={value}
          onChange={handleChange}
          onSubmit={handleSubmit}
          onCancel={onClose}
          disabled={saving}
        />
      </div>
    </Dialog>
  );
}

interface ListProps {
  readonly workbook: Workbook;
  readonly service: WorkbookNoteService;
  readonly onView: Saved;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
}

function WorkbookNoteList({ workbook, service, onView, onClose, restoreFocus }: ListProps) {
  const { workbookId } = workbook;
  const [notes, setNotes] = useState<readonly WorkbookNote[]>();
  const [nextOffset, setNextOffset] = useState<number>();
  const [problem, setProblem] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const initial = useRef<AbortController | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    initial.current = controller;
    service.list({ workbookId }, controller.signal).then(
      ({ notes, nextOffset }) => {
        if (!controller.signal.aborted) {
          setNotes(notes);
          setNextOffset(nextOffset);
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setProblem(errorMessage(error, '无法读取备注。'));
        }
      },
    );

    return () => controller.abort();
  }, [workbookId, service]);

  function handleMore() {
    const signal = initial.current?.signal;
    if (loadingMore || nextOffset === undefined || !signal) {
      return;
    }

    setLoadingMore(true);
    setProblem('');
    void service
      .list({ workbookId, offset: nextOffset }, signal)
      .then(({ notes, nextOffset }) => {
        if (!signal.aborted) {
          setNotes((previous) => [...(previous ?? []), ...notes]);
          setNextOffset(nextOffset);
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) {
          setProblem(errorMessage(error, '无法读取更多备注。'));
        }
      })
      .finally(() => {
        if (!signal.aborted) {
          setLoadingMore(false);
        }
      });
  }

  return (
    <Dialog
      open
      title="备注列表"
      closeLabel="关闭备注列表"
      restoreFocus={restoreFocus}
      onRequestClose={onClose}
    >
      <div className="workbook-notes">
        {problem && <p role="alert">{problem}</p>}
        {!notes && !problem && <p role="status">正在读取备注…</p>}
        {notes && !notes.length && <p>还没有备注。选中单元格后可右键添加。</p>}
        <ul className="workbook-note-list">
          {notes?.map((note) => (
            <li key={note.noteId}>
              <button type="button" onClick={() => onView(note)}>
                <strong>{note.text}</strong>
                <span>{targetLabel(workbook, note)}</span>
              </button>
            </li>
          ))}
        </ul>
        {nextOffset !== undefined && (
          <Button label="加载更多" variant="ghost" disabled={loadingMore} onActivate={handleMore} />
        )}
      </div>
    </Dialog>
  );
}

interface DetailProps {
  readonly note: WorkbookNote;
  readonly workbook: Workbook;
  readonly onList: () => void;
  readonly onLocate: (note: WorkbookNote) => boolean;
  readonly onAttach?: AttachWorkbookNote | undefined;
  readonly attachMode?: 'copy' | 'attach' | undefined;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
}

function WorkbookNoteDetail({
  note,
  workbook,
  onList,
  onLocate,
  onAttach,
  attachMode,
  onClose,
  restoreFocus,
}: DetailProps) {
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [problem, setProblem] = useState('');
  const attaches = attachMode === 'attach';

  function handleAttach() {
    if (!onAttach || posting) {
      return;
    }

    setPosting(true);
    setFeedback('');
    setProblem('');
    void onAttach(note, note.ranges.map(rangeLabel))
      .then(() => setFeedback(attaches ? '已附加到 Codex 对话' : '已复制给 Agent'))
      .catch((error: unknown) => setProblem(errorMessage(error, '无法附加备注。')))
      .finally(() => setPosting(false));
  }

  return (
    <Dialog
      open
      title="查看备注"
      closeLabel="关闭备注"
      restoreFocus={restoreFocus}
      onRequestClose={onClose}
    >
      <div className="workbook-notes">
        <p className="workbook-note-meta">
          {targetLabel(workbook, note)} · 版本 {String(note.revision)}
        </p>
        <p className="workbook-note-text">{note.text}</p>
        {problem && <p role="alert">{problem}</p>}
        {feedback && <p role="status">{feedback}</p>}
        <div className="workbook-note-actions">
          <Button label="返回备注列表" variant="ghost" onActivate={onList} />
          <Button
            label="定位到选区"
            onActivate={() => {
              if (!onLocate(note)) {
                setProblem('无法定位备注选区，请检查当前工作表或完成单元格编辑。');
              }
            }}
          />
          {onAttach && (
            <Button
              label={attaches ? '附加到 Codex 对话' : '复制给 Agent'}
              variant="primary"
              disabled={posting}
              onActivate={handleAttach}
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}

type NotesProps = Omit<ListProps, 'onView'> &
  Pick<DetailProps, 'onLocate' | 'onAttach' | 'attachMode'> & {
    readonly view: WorkbookNotesView;
    readonly createId: () => string;
    readonly onChange: (view: WorkbookNotesView) => void;
  };

export function WorkbookNotes({ view, workbook, createId, onChange, ...props }: NotesProps) {
  if (view.kind === 'compose') {
    return (
      <ComposeNote
        {...props}
        workbookId={workbook.workbookId}
        target={view.target}
        targetName={targetLabel(workbook, view.target)}
        revision={view.revision}
        createId={createId}
        onSaved={(note) => onChange({ kind: 'detail', note })}
      />
    );
  }
  if (view.kind === 'detail') {
    return (
      <WorkbookNoteDetail
        {...props}
        workbook={workbook}
        note={view.note}
        onList={() => onChange({ kind: 'list' })}
      />
    );
  }

  return (
    <WorkbookNoteList
      {...props}
      workbook={workbook}
      onView={(note) => onChange({ kind: 'detail', note })}
    />
  );
}

interface UseNotesProps {
  readonly workbook: Workbook;
  readonly service: WorkbookNoteService | undefined;
  readonly createId: () => string;
  readonly historical: boolean;
  readonly dirty: boolean;
  readonly onAttach: AttachWorkbookNote | undefined;
  readonly attachMode: 'copy' | 'attach' | undefined;
  readonly onHistory: Saved;
}

export function useWorkbookNotes({
  workbook,
  service,
  createId,
  historical,
  dirty,
  onAttach,
  attachMode,
  onHistory,
}: UseNotesProps) {
  const [view, setView] = useState<WorkbookNotesView>();
  const selection = useRef<WorkbookNoteSelection>(null);
  const canAnnotate = service && !historical && !dirty;

  function startNote(target: WorkbookNoteTarget) {
    if (canAnnotate) {
      setView({ kind: 'compose', target, revision: workbook.revision });
    }
  }

  function annotateSelection() {
    const target = selection.current?.read();
    if (target) {
      startNote(target);
    }
  }

  function handleLocateNote(note: WorkbookNote) {
    if (dirty) {
      return false;
    }

    if (note.revision !== workbook.revision) {
      onHistory(note);
      return true;
    }

    if (selection.current?.show(note)) {
      setView(undefined);
      return true;
    }
    return false;
  }

  const tools = service && (
    <WorkNoteTools
      annotationIcon={<MessageSquare />}
      listIcon={<ChevronDown />}
      active={view?.kind === 'compose'}
      open={view?.kind === 'list' || view?.kind === 'detail'}
      hideAnnotation={historical}
      unavailable="保存当前修改后即可添加备注"
      onAnnotate={canAnnotate ? annotateSelection : undefined}
      onList={() => setView({ kind: 'list' })}
    />
  );
  const overlay = view && service && (
    <WorkbookNotes
      view={view}
      workbook={workbook}
      service={service}
      createId={createId}
      onChange={setView}
      onClose={() => setView(undefined)}
      onLocate={handleLocateNote}
      onAttach={onAttach}
      attachMode={attachMode}
      restoreFocus={() => selection.current?.focus()}
    />
  );

  return { tools, overlay, selection, startNote: canAnnotate ? startNote : undefined };
}
