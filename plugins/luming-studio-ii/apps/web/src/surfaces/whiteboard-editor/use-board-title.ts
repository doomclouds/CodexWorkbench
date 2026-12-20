import type { WorkHeaderProps } from '../../ui/base/index.js';
import { useState } from 'react';

export type RenameBoard = (boardId: string, currentTitle: string, title: string) => Promise<void>;

interface BoardTitleOptions {
  readonly boardId: string;
  readonly title: string;
  readonly renameBoard?: RenameBoard;
  readonly onSaved: (previousTitle: string, title: string) => void;
}

interface TitleDraft {
  readonly sourceTitle: string;
  readonly value: string;
  readonly error?: string;
}

export type BoardTitleEditor = NonNullable<WorkHeaderProps['titleEditor']>;

export function useBoardTitle({ boardId, title, renameBoard, onSaved }: BoardTitleOptions) {
  const [draft, setDraft] = useState<TitleDraft>();
  const [saving, setSaving] = useState(false);

  function submit(retry = false) {
    if (!renameBoard || saving) {
      return;
    }
    if (!draft || (draft.error && !retry)) {
      return;
    }

    const nextTitle = draft.value.trim();
    if (!nextTitle || nextTitle === title) {
      setDraft(undefined);
      return;
    }

    setSaving(true);
    setDraft({ sourceTitle: draft.sourceTitle, value: draft.value });
    Promise.resolve()
      .then(() => renameBoard(boardId, draft.sourceTitle, nextTitle))
      .then(() => {
        onSaved(draft.sourceTitle, nextTitle);
        setDraft(undefined);
      })
      .catch((failure: unknown) => {
        const error =
          failure instanceof Error && failure.message ? failure.message : '重命名失败。';
        setDraft({ ...draft, error });
      })
      .finally(() => setSaving(false));
  }

  const editor: BoardTitleEditor | undefined = renameBoard && {
    draft: draft?.value ?? title,
    saving,
    change: (value) =>
      setDraft((current) => ({ sourceTitle: current?.sourceTitle ?? title, value })),
    submit,
    discard: () => setDraft(undefined),
  };
  const failure = draft?.error && {
    message: draft.error,
    retry: renameBoard ? () => submit(true) : undefined,
  };

  return { editor, failure, saving, dirty: Boolean(draft && draft.value !== title) };
}
