import { usePreviewDismiss } from '../use-preview-dismiss.js';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type {
  HtmlPageNote,
  HtmlNotePagePosition,
  HtmlPageService,
} from '../../../data/html-pages/index.js';
import { ArrowUp, Check, Ellipsis, MessageSquare, X } from 'lucide-react';
import {
  type AnchoredPopoverCloseReason,
  ActionMenu,
  AnchoredPopover,
  AvatarGlyph,
  Button,
  NoteList,
  NoteMessageHeader,
  NotePanelHeading,
} from '../../../ui/base/index.js';
import { WorkNoteComposer } from '../../../ui/base/index.js';
import { NoteContext, NoteSelection, type Selection, type LocateTargets } from './NoteSelection.js';
import { HtmlNotePins, type ResolveTargets } from './HtmlNotePins.js';
import './html-page-notes.css';

export interface HtmlPageNotesProps {
  mode: 'select' | 'list' | null;
  canDelete: boolean;
  anchor?: HTMLElement | null;
  pageId: string;
  revision: bigint;
  onOpenOriginal: (note: HtmlPageNote) => void;
  openingOriginal: boolean;
  originalNote?: HtmlPageNote | undefined;
  onOriginalLocated: (note: HtmlPageNote) => void;
  service: HtmlPageService;
  onClose: () => void;
  onMissingNote: () => void;
  onAttach?: ((note: HtmlPageNote) => Promise<void>) | undefined;
  draftMode?: 'copy' | 'attach' | undefined;
  locateTargets: LocateTargets;
  resolveTargets: ResolveTargets;
  watchLayout: (listener: () => void) => (() => void) | undefined;
  onUnresolvedChange?: ((value: boolean) => void) | undefined;
  createCommandId?: (() => string) | undefined;
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : '操作失败，请重试。';
}

interface SessionProps extends HtmlPageNotesProps {
  visible: boolean;
  pin?: HtmlPageNote;
  onLocate: (note: HtmlPageNote, signal: AbortSignal) => Promise<string>;
  onChanged: () => void;
}

function firstScreen(mode: HtmlPageNotesProps['mode'], pin?: HtmlPageNote) {
  if (pin) {
    return 'detail';
  }

  return mode === 'list' ? 'list' : 'edit';
}

function useSessionSignal(visible: boolean) {
  const session = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!visible) {
      return;
    }

    const controller = new AbortController();
    session.current = controller;
    return () => controller.abort();
  }, [visible]);

  return useCallback(() => session.current?.signal, []);
}

function NotesSession({
  visible,
  pin,
  onLocate,
  onChanged,
  mode,
  anchor,
  pageId,
  revision,
  onOpenOriginal,
  openingOriginal,
  originalNote,
  onOriginalLocated,
  service,
  onClose,
  onAttach,
  onMissingNote,
  draftMode,
  locateTargets,
  createCommandId,
  canDelete,
}: SessionProps) {
  const [screen, setScreen] = useState<'edit' | 'list' | 'detail'>(firstScreen(mode, pin));
  const [draftHidden, setDraftHidden] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pointAnchor, setPointAnchor] = useState<HTMLElement | null>(null);
  const [attachOnSave, setAttachOnSave] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLButtonElement | null>(null);
  const attachLabel = draftMode === 'copy' ? '复制修改指令' : '附加到 Codex 对话';
  const [text, setText] = useState('');
  const [steps, setSteps] = useState('');
  const [notes, setNotes] = useState<readonly HtmlPageNote[]>();
  const [next, setNext] = useState<HtmlNotePagePosition>();
  const [detail, setDetail] = useState<HtmlPageNote | undefined>(pin);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<string>();
  const deleteId = useRef<string | undefined>(undefined);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (deleteTarget) {
      cancelDelete.current?.focus();
    }
  }, [deleteTarget]);

  const readSessionSignal = useSessionSignal(visible);
  const panel = useRef<HTMLElement>(null);
  const saveId = useRef<string | undefined>(undefined);
  const resolveCommands = useRef(new Map<string, string>());

  useEffect(() => {
    if (screen !== 'list') {
      return;
    }

    const abort = new AbortController();
    if (!service.listNotes) {
      return;
    }

    void service
      .listNotes({ pageId }, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) {
          return;
        }

        setNotes(result.notes);
        setNext(result.next);
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          setError(reason(e));
        }
      });

    return () => abort.abort();
  }, [screen, pageId, service]);

  function run(action: (signal: AbortSignal) => Promise<void>) {
    const signal = readSessionSignal();
    if (!signal || signal.aborted) {
      return;
    }

    setError('');
    setNotice('');
    setBusy(true);
    void action(signal)
      .catch((e) => {
        if (!signal.aborted) {
          setError(reason(e));
        }
      })
      .finally(() => setBusy(false));
  }

  async function readCurrentNote(noteId: string, signal: AbortSignal) {
    if (!service.getNote) {
      throw new Error('当前服务无法读取备注。');
    }

    try {
      const current = await service.getNote({ pageId, noteId }, signal);
      return signal.aborted ? undefined : current;
    } catch (cause) {
      if (signal.aborted) {
        return;
      }
      if (!(cause instanceof Error && 'status' in cause && cause.status === 404)) {
        throw cause;
      }

      onClose();
      onChanged();
      onMissingNote();
      return undefined;
    }
  }

  async function attachNote(noteId: string, signal: AbortSignal) {
    if (onAttach && !signal.aborted) {
      const current = await readCurrentNote(noteId, signal);
      if (current && !signal.aborted) {
        await onAttach(current);
        if (!signal.aborted) {
          setNotice(draftMode === 'copy' ? '已复制修改指令' : '已附加到对话草稿');
        }
      }
    }
  }

  function showDetail(value: HtmlPageNote) {
    setDetail(value);
    setScreen('detail');
  }

  const locateInPreview = useEffectEvent(onLocate);
  const openLocatedDetail = useEffectEvent((note: HtmlPageNote) => {
    showDetail(note);
    onOriginalLocated(note);
  });
  useEffect(() => {
    if (mode === 'list' && originalNote) {
      const abort = new AbortController();
      void locateInPreview(originalNote, abort.signal)
        .then((message) => {
          if (!abort.signal.aborted) {
            setNotice(message);
            openLocatedDetail(originalNote);
          }
        })
        .catch((error: unknown) => {
          if (!abort.signal.aborted) {
            setError(reason(error));
            openLocatedDetail(originalNote);
          }
        });

      return () => abort.abort();
    }
  }, [mode, originalNote]);

  function clearDraft() {
    saveId.current = undefined;
    setSelection(null);
    setDraftHidden(false);
    setText('');
    setSteps('');
    setAttachOnSave(false);
    setError('');
    setNotice('');
  }

  function handleDismissDraft() {
    if (busy) {
      return;
    }

    if (text.trim() || steps.trim()) {
      setDraftHidden(true);
    } else {
      clearDraft();
    }
  }

  function handleCancelDraft() {
    if (busy) {
      return;
    }

    clearDraft();
  }

  function renderEdit() {
    const selectionLayer = pointAnchor?.parentElement;
    function save() {
      run(async (signal) => {
        if (!selection || !createCommandId || !service.createNote) {
          return;
        }

        const note = await service.createNote({
          commandId: (saveId.current ??= createCommandId()),
          pageId,
          revision,
          viewportWidth: selection.viewportWidth,
          viewportHeight: selection.viewportHeight,
          ...(!selection.targets.length && { scroll: selection.scroll }),
          text: text.trim(),
          steps: steps.trim(),
          ...selection.area,
          targets: selection.targets.map(({ tag, selector, nodeId, excerpt }) => ({
            tag,
            selector,
            nodeId,
            excerpt,
          })),
        });
        saveId.current = undefined;
        setText('');
        setSteps('');
        setAttachOnSave(false);
        onChanged();
        if (signal.aborted) {
          setSelection(null);
          return;
        }
        showDetail(note);
        setNotice('备注已保存');
        if (attachOnSave) {
          await attachNote(note.noteId, signal);
        }
      });
    }
    return (
      <>
        <NoteSelection
          selection={draftHidden ? null : selection}
          locate={locateTargets}
          onClose={onClose}
          onSelect={(value) => {
            setDraftHidden(false);
            if (selection && (text.trim() || steps.trim())) {
              const same =
                selection.targets.length &&
                selection.targets.length === value.targets.length &&
                selection.targets.every(
                  (target, i) => target.selector === value.targets[i]?.selector,
                );
              setError(same ? '' : '已有未发送的备注草稿，请先完成或清空当前备注，再选择新目标。');
              return;
            }
            setError('');
            setSelection(value);
            saveId.current = undefined;
          }}
        />
        {!draftHidden && selection && pointAnchor && (
          <AnchoredPopover
            open
            label="原型备注"
            anchor={pointAnchor}
            portalRoot={pointAnchor.closest<HTMLElement>('.studio-html-page')}
            placement={selection.side}
            restoreFocus={() =>
              selectionLayer
                ?.querySelector<HTMLElement>('.html-note-overlay')
                ?.focus({ preventScroll: true })
            }
            onRequestClose={(reason) => {
              if (reason === 'outside-press' && (text.trim() || steps.trim())) {
                return;
              }

              handleDismissDraft();
            }}
          >
            <div
              className="html-note-panel html-note-editor"
              data-side={selection.side}
              data-vertical={selection.vertical}
            >
              <WorkNoteComposer
                label="备注内容"
                submitLabel="保存备注"
                maximumLength={4000}
                value={text}
                submitIcon={<ArrowUp size={20} />}
                target={{
                  label:
                    selection.targets
                      .map((t) => t.tag + (t.nodeId ? ' · ' + t.nodeId : ''))
                      .join('、') || '画面选区',
                  excerpt: selection.targets
                    .map((t) => t.excerpt)
                    .filter(Boolean)
                    .join(' · '),
                  closeIcon: <X size={15} />,
                  onClose: handleDismissDraft,
                }}
                disabled={busy}
                submitDisabled={!createCommandId || !service.createNote}
                onChange={(v) => {
                  saveId.current = undefined;
                  setText(v);
                }}
                onCancel={handleCancelDraft}
                onSubmit={save}
                focusOnMount
                attachment={
                  onAttach
                    ? {
                        label: attachLabel,
                        checked: attachOnSave,
                        disabled: busy,
                        onChange: setAttachOnSave,
                      }
                    : undefined
                }
                extra={
                  <details className="html-note-steps">
                    <summary>复现步骤（可选）</summary>
                    <textarea
                      aria-label="复现步骤（可选）"
                      disabled={busy}
                      maxLength={4000}
                      value={steps}
                      onChange={(e) => {
                        saveId.current = undefined;
                        setSteps(e.target.value);
                      }}
                    />
                  </details>
                }
              />
              {error && <p role="alert">{error}</p>}
            </div>
          </AnchoredPopover>
        )}
      </>
    );
  }
  function renderList() {
    if (!service.listNotes) {
      return <span role="alert">当前服务无法读取备注。</span>;
    }

    const visibleNotes =
      notes?.filter((note) => showResolved || !note.resolved || detail?.noteId === note.noteId) ??
      [];

    return (
      <NoteList
        showResolved={showResolved}
        onShowResolved={setShowResolved}
        above={!notes && !error && <span role="status">正在读取备注…</span>}
        empty={
          notes &&
          !detail &&
          !visibleNotes.length && (
            <>
              <MessageSquare size={24} />
              <p>{notes.length ? '没有符合筛选的备注' : '还没有备注'}</p>
              {!notes.length && <small>点击顶部备注图标，再选择要讨论的目标。</small>}
            </>
          )
        }
        entries={visibleNotes.map((note) => ({
          id: note.noteId,
          avatar: <AvatarGlyph size={24} fallback="我" />,
          author: '我',
          timestamp: Number(note.createdAtMillis),
          resolved: note.resolved,
          text: note.text,
          actions: renderSource(note),
          disabled: busy || openingOriginal,
          onOpen: () =>
            run(async (signal) => {
              const value = await readCurrentNote(note.noteId, signal);
              if (!value || signal.aborted) {
                return;
              }

              deleteId.current = undefined;
              setDeleteTarget(undefined);
              setDetail(value);
              setNotice(await onLocate(value, signal));
            }),
        }))}
        expandedId={detail?.noteId}
        details={renderDetail()}
        pager={
          (next !== undefined || (!notes && error)) && (
            <Button
              label={notes ? '加载更多' : '重试'}
              busy={busy}
              onActivate={() =>
                run(async () => {
                  if (!service.listNotes) {
                    return;
                  }

                  const result = await service.listNotes({ pageId, position: next });
                  const merged = new Map((notes ?? []).map((note) => [note.noteId, note]));
                  result.notes.forEach((note) => merged.set(note.noteId, note));
                  setNotes([...merged.values()]);
                  setNext(result.next);
                })
              }
            />
          )
        }
      />
    );
  }
  function handleDelete() {
    run(async () => {
      if (!service.deleteNote || !createCommandId || !detail) {
        return;
      }

      await service.deleteNote({
        pageId,
        noteId: detail.noteId,
        commandId: (deleteId.current ??= createCommandId()),
      });
      deleteId.current = undefined;
      setDeleteTarget(undefined);
      setDetail(undefined);
      setNotes((previous) => previous?.filter((row) => row.noteId !== detail.noteId));
      setNext((position) =>
        position && 'offset' in position ? { offset: Math.max(0, position.offset - 1) } : position,
      );
      onChanged();
      if (screen === 'list') {
        setNotice('备注已删除');
        panel.current?.focus({ preventScroll: true });
      } else {
        clearDraft();
        setScreen('edit');
        onClose();
      }
    });
  }

  function handleDismissDelete() {
    setDeleteTarget(undefined);
    setError('');
    menuTrigger.current?.focus();
  }

  function handleViewOriginal(note: HtmlPageNote) {
    run(async (signal) => {
      const original = await readCurrentNote(note.noteId, signal);
      if (original) {
        onOpenOriginal(original);
      }
    });
  }

  function renderSource(note: HtmlPageNote) {
    const current = note.revision === revision;
    return (
      <div className="html-note-source">
        <span>
          {current ? '当前预览 · r' : '来自 r'}
          {String(note.revision)}
        </span>
        {!current && (
          <Button
            label="查看原版"
            variant="ghost"
            disabled={busy || openingOriginal}
            onActivate={() => handleViewOriginal(note)}
          />
        )}
      </div>
    );
  }

  function renderDetail() {
    return (
      detail && (
        <>
          <strong className="html-note-detail-target">
            {detail.targets.map((t) => t.nodeId || t.tag).join('、') || '画面选区'}
          </strong>
          {detail.targets.some((t) => t.excerpt) && (
            <blockquote className="html-note-detail-excerpt">
              {detail.targets
                .map((t) => t.excerpt)
                .filter(Boolean)
                .join(' · ')}
            </blockquote>
          )}
          <NoteMessageHeader
            avatar={<AvatarGlyph size={28} fallback="我" />}
            author="我"
            timestamp={Number(detail.createdAtMillis)}
          >
            <div className="html-note-tools">
              {!detail.resolved && service.resolveNote && createCommandId && (
                <button
                  aria-label="解决"
                  title="解决"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (!service.resolveNote) {
                        return;
                      }

                      const noteId = detail.noteId;
                      const commandId = resolveCommands.current.get(noteId) ?? createCommandId();
                      resolveCommands.current.set(noteId, commandId);
                      const note = await service.resolveNote({
                        pageId,
                        noteId,
                        commandId,
                      });
                      resolveCommands.current.delete(noteId);
                      setDetail(note);
                      onChanged();
                      setNotes((previous) =>
                        previous?.map((row) => (row.noteId === note.noteId ? note : row)),
                      );
                    })
                  }
                >
                  <Check size={16} />
                </button>
              )}
              <button
                ref={menuTrigger}
                disabled={busy}
                aria-label="备注操作"
                title="备注操作"
                aria-haspopup="menu"
                aria-expanded={Boolean(menuAnchor)}
                type="button"
                onClick={(e) => setMenuAnchor(e.currentTarget)}
              >
                <Ellipsis size={16} />
              </button>
              <button
                disabled={busy}
                aria-label={screen === 'list' ? '收起备注' : '关闭备注'}
                title="关闭备注"
                type="button"
                onClick={() => {
                  if (screen !== 'list') {
                    onClose();
                    return;
                  }
                  setDetail(undefined);
                  setDeleteTarget(undefined);
                  setNotice('');
                  setError('');
                }}
              >
                <X size={16} />
              </button>
              <ActionMenu
                open={Boolean(menuAnchor)}
                anchor={menuAnchor}
                label="备注操作"
                items={[
                  {
                    id: 'locate',
                    label: detail.revision === revision ? '定位备注' : '查看原版',
                    disabled: busy || openingOriginal,
                  },
                  ...(onAttach ? [{ id: 'attach', label: attachLabel, disabled: busy }] : []),
                  ...(canDelete && service.deleteNote && createCommandId
                    ? [{ id: 'delete', label: '删除', tone: 'danger' as const, disabled: busy }]
                    : []),
                ]}
                onRequestClose={() => setMenuAnchor(null)}
                returnFocus={() => menuTrigger.current?.focus()}
                onAction={(id) => {
                  setMenuAnchor(null);
                  if (id === 'delete') {
                    setDeleteTarget(detail.noteId);
                    setError('');
                    return;
                  }
                  if (id === 'locate') {
                    if (detail.revision !== revision) {
                      handleViewOriginal(detail);
                      return;
                    }
                    run(async (signal) => setNotice(await onLocate(detail, signal)));
                    return;
                  }
                  run((signal) => attachNote(detail.noteId, signal));
                }}
              />
            </div>
          </NoteMessageHeader>
          {detail.resolved && <small>已解决</small>}
          <p className="html-note-detail-text">{detail.text}</p>
          {renderSource(detail)}
          {deleteTarget === detail.noteId && (
            <div className="html-note-delete" role="group" aria-label="删除备注确认">
              <p>删除这条备注？</p>
              <div>
                <button
                  type="button"
                  ref={cancelDelete}
                  disabled={busy}
                  onClick={handleDismissDelete}
                >
                  取消
                </button>
                <Button label="确认删除" tone="danger" busy={busy} onActivate={handleDelete} />
              </div>
            </div>
          )}
          <details className="html-note-detail-context">
            <summary>元素上下文</summary>
            <span>
              第 {String(detail.revision)} 版 · {detail.viewportWidth} × {detail.viewportHeight}
            </span>
            <NoteContext targets={detail.targets} />
            {!detail.targets.length && (
              <span>
                画面选区 · 左 {Math.round(detail.x * 100)}% · 上 {Math.round(detail.y * 100)}% · 宽{' '}
                {Math.round(detail.width * 100)}% · 高 {Math.round(detail.height * 100)}%
              </span>
            )}
            {detail.steps && (
              <p>
                复现步骤
                <br />
                {detail.steps}
              </p>
            )}
          </details>
        </>
      )
    );
  }
  const panelAnchor = pointAnchor ?? anchor;
  function handleClosePanel(reason: AnchoredPopoverCloseReason) {
    if (busy) {
      return;
    }

    if (reason === 'escape' && deleteTarget) {
      handleDismissDelete();
    } else {
      onClose();
    }
  }
  usePreviewDismiss(panelAnchor, handleClosePanel, visible && screen !== 'edit');
  const dismissFromOutsideMenu = useEffectEvent(() => handleClosePanel('outside-press'));
  useEffect(() => {
    if (!menuAnchor || !panelAnchor) {
      return;
    }

    const view = menuAnchor.ownerDocument.defaultView;
    const popup = menuAnchor.closest('[role="dialog"]');
    function handlePointerDown(event: PointerEvent) {
      const inside = event.composedPath().some((node) => node === popup || node === panelAnchor);
      if (!inside) {
        dismissFromOutsideMenu();
      }
    }

    view?.addEventListener('pointerdown', handlePointerDown, true);
    return () => view?.removeEventListener('pointerdown', handlePointerDown, true);
  }, [menuAnchor, panelAnchor]);

  if (!visible) {
    if (screen === 'detail') {
      setScreen('edit');
      setDraftHidden(false);
      setDetail(undefined);
      setMenuAnchor(null);
      setDeleteTarget(undefined);
      setSelection(null);
      setNotice('');
      setError('');
    }
    return null;
  }

  return (
    <>
      {selection && (
        <span
          aria-hidden="true"
          ref={setPointAnchor}
          className="html-note-point"
          style={{
            left: selection.area.x * 100 + '%',
            top: selection.area.y * 100 + '%',
          }}
        >
          {screen === 'edit' && <span className="html-note-pin html-note-draft-pin">我</span>}
        </span>
      )}
      {screen === 'edit'
        ? renderEdit()
        : panelAnchor && (
            <AnchoredPopover
              open
              arrow={screen === 'list'}
              label={screen === 'list' ? '所有备注' : '原型备注'}
              anchor={panelAnchor}
              placement={screen === 'detail' ? (selection?.side ?? 'right') : 'bottom'}
              portalRoot={panelAnchor.closest<HTMLElement>('.studio-html-page')}
              align="end"
              initialFocus={() => panel.current?.focus({ preventScroll: true })}
              restoreFocus={() => {
                const document = anchor?.ownerDocument;
                if (
                  document &&
                  (document.activeElement === document.body ||
                    panel.current?.contains(document.activeElement))
                ) {
                  anchor?.focus({ preventScroll: true });
                }
              }}
              onRequestClose={handleClosePanel}
            >
              <section
                className="html-note-panel"
                ref={panel}
                tabIndex={-1}
                aria-label={screen === 'list' ? '备注列表面板' : '备注详情'}
              >
                {screen === 'list' && (
                  <NotePanelHeading
                    title="所有备注"
                    icon={<MessageSquare size={16} />}
                    closeIcon={<X size={18} />}
                    onClose={onClose}
                  />
                )}
                {screen === 'list' && renderList()}
                {screen === 'detail' && renderDetail()}
                {error && <p role="alert">{error}</p>}
                {notice && <p role="status">{notice}</p>}
              </section>
            </AnchoredPopover>
          )}
    </>
  );
}

export function HtmlPageNotes(props: HtmlPageNotesProps) {
  const [version, setVersion] = useState(0);
  const [pin, setPin] = useState<{ note: HtmlPageNote; anchor: HTMLButtonElement }>();
  const [selected, setSelected] = useState<string>();
  const changed = () => setVersion((v) => v + 1);
  const handleClosePin = () => {
    setPin(undefined);
    setSelected(undefined);
  };
  const handleLocate = async (note: HtmlPageNote, signal: AbortSignal) => {
    if (note.revision !== props.revision) {
      setSelected(undefined);
      return '';
    }
    const [rect] = await props.resolveTargets([note], true);
    if (signal.aborted) {
      return '';
    }

    setSelected(rect ? note.noteId : undefined);
    if (!note.targets.length) {
      if (rect) {
        return '已定位原画面选区。';
      }

      return note.scroll
        ? '请恢复备注记录的预览尺寸和滚动位置，再定位画面选区。'
        : '这条备注未记录原滚动位置，无法核对画面选区。';
    }
    if (rect) {
      return '';
    }

    return note.steps
      ? '当前画面没有匹配的元素。请按备注中的步骤重现：' + note.steps
      : '当前画面没有匹配的元素，请重现创建备注时的页面状态。';
  };
  const [previousMode, setPreviousMode] = useState(props.mode);
  if (previousMode !== props.mode) {
    setPreviousMode(props.mode);
    if (props.mode) {
      setPin(undefined);
    }
    if (!pin) {
      setSelected(undefined);
    }
  }
  return (
    <>
      <HtmlNotePins
        pageId={props.pageId}
        revision={props.revision}
        service={props.service}
        version={version}
        resolve={props.resolveTargets}
        watchLayout={props.watchLayout}
        selected={selected}
        hidden={props.mode === 'select'}
        onUnresolvedChange={props.onUnresolvedChange}
        onOpen={(note, anchor) => {
          props.onClose();
          setPin({ note, anchor });
          setSelected(note.noteId);
        }}
      />
      <NotesSession
        key={props.pageId + '/' + props.revision + '/draft'}
        {...props}
        mode="select"
        visible={props.mode === 'select'}
        onChanged={changed}
        onLocate={handleLocate}
      />
      {props.mode === 'list' && (
        <NotesSession
          key={props.pageId + '/' + props.revision + '/list'}
          {...props}
          visible
          onChanged={changed}
          onLocate={handleLocate}
        />
      )}
      {!props.mode && pin && (
        <NotesSession
          key={pin.note.noteId}
          {...props}
          pin={pin.note}
          visible
          anchor={pin.anchor}
          onClose={handleClosePin}
          onChanged={changed}
          onLocate={handleLocate}
        />
      )}
    </>
  );
}
