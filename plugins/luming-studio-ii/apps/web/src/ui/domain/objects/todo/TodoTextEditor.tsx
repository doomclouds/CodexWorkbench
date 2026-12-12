import { useLayoutEffect, useRef } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { Button } from '../../../base/index.js';
import type { TodoObjectItem } from './contracts.js';
import { maxTodoTextBytes, maxTodoTitleLength } from './todo-edit.js';
import type { TodoEditorSession } from './useTodoEditor.js';

interface TodoTextEditorProps {
  label: string;
  session: TodoEditorSession;
}

export function plainKey(event: KeyboardEvent) {
  return !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

export function todoLabel(session: TodoEditorSession, title: string, item?: TodoObjectItem) {
  const target = session.draft?.target;
  const editing = item
    ? target?.kind === 'item' && target.id === item.id
    : target?.kind === 'title';

  if (editing) {
    return <TodoTextEditor label={item ? '任务文字' : '任务清单标题'} session={session} />;
  }

  const annotating = item && session.annotating;
  const taskAction = annotating ? '备注任务：' : '编辑任务：';
  const label = item ? taskAction : '编辑清单标题：';
  if (session.showsEditControls) {
    const start = () =>
      item
        ? session.start({ kind: 'item', id: item.id }, item.text)
        : session.start({ kind: 'title' }, title);

    return (
      <Button
        label={label + title}
        icon={title}
        iconOnly
        variant="ghost"
        disabled={!annotating && !session.writable}
        onActivate={annotating ? undefined : start}
      />
    );
  }
  if (annotating) {
    return (
      <button type="button" className="studio-object-todo__note-target" aria-label={label + title}>
        <span>{title}</span>
      </button>
    );
  }

  return item ? <span title={title}>{title}</span> : <h3 title={title}>{title}</h3>;
}

export function TodoTextEditor({ label, session }: TodoTextEditorProps) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (session.paused || event.nativeEvent.isComposing || event.key === 'Process') {
      return;
    }

    if (event.key === 'Enter' && plainKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      session.commit(true);
    } else if (event.key === 'Escape' && !session.pending) {
      event.preventDefault();
      event.stopPropagation();
      session.cancel();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    if (session.draft?.target.kind !== 'new') {
      return;
    }

    const field = event.currentTarget;
    const pasted = event.clipboardData.getData('text/plain');
    if (!/[\r\n]/u.test(pasted)) {
      return;
    }

    const before = field.value.slice(0, field.selectionStart ?? 0);
    const after = field.value.slice(field.selectionEnd ?? field.value.length);
    if (session.paste(before + pasted + after)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  const title = session.draft?.target.kind === 'title';
  const adding = session.draft?.target.kind === 'new';
  const maximum = title ? maxTodoTitleLength : maxTodoTextBytes;
  const text = session.draft?.text ?? '';

  return (
    <input
      ref={input}
      type="text"
      className="studio-object-todo__editor"
      aria-label={label}
      placeholder={adding ? '输入任务' : undefined}
      maxLength={maximum}
      value={text}
      readOnly={!session.writable}
      onChange={(event) => session.setText(event.currentTarget.value)}
      onKeyDown={handleKey}
      onPaste={handlePaste}
      onFocus={() => session.trackFocus(true)}
      onBlur={() => {
        session.trackFocus(false);
        session.commit();
      }}
    />
  );
}
