import { useEffect, useRef, useState } from 'react';
import type { ManageWorkbookInput, Workbook, WorkbookService } from '../../data/workbooks/index.js';
import type { WorkHeaderProps } from '../../ui/base/index.js';
import { isWorkbookConflict } from './use-workbook-save.js';

interface TitleDraft {
  readonly value: string;
  readonly entryVersion: bigint;
}

interface TitleOptions {
  readonly workbook: Workbook;
  readonly service: WorkbookService;
  readonly createId: () => string;
  readonly onSaved: (workbook: Workbook) => void;
}

export function useWorkbookTitle({ workbook, service, createId, onSaved }: TitleOptions) {
  const [draft, setDraft] = useState<TitleDraft>();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<{
    readonly message: string;
    readonly conflict: boolean;
  }>();
  const active = useRef<AbortController | null>(null);
  const command = useRef<ManageWorkbookInput | null>(null);

  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );

  function discard() {
    setDraft(undefined);
    setFailure(undefined);
    command.current = null;
  }

  async function save(input: ManageWorkbookInput, controller: AbortController) {
    try {
      const response = await service.manage(input, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      if (!response) {
        throw new Error('未读取到重命名后的工作簿。');
      }

      onSaved(response);
      discard();
    } finally {
      active.current = null;
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  }

  function submit(retry = false) {
    const waitForRetry = Boolean(failure && !retry);
    if (!draft || active.current || waitForRetry) {
      return;
    }

    const title = draft.value.trim();
    if (!title || title === workbook.title) {
      discard();
      return;
    }

    const controller = new AbortController();
    const input = command.current ?? {
      workbookId: workbook.workbookId,
      expectedEntryVersion: draft.entryVersion,
      commandId: createId(),
      operation: { kind: 'title', title },
    };
    command.current = input;
    active.current = controller;
    setSaving(true);
    setFailure(undefined);
    void save(input, controller).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setFailure({
          message: error instanceof Error ? error.message : '无法重命名工作簿。',
          conflict: isWorkbookConflict(error),
        });
      }
    });
  }

  const editor: NonNullable<WorkHeaderProps['titleEditor']> = {
    draft: draft?.value ?? workbook.title,
    saving,
    change(value) {
      setDraft((previous) => ({
        value,
        entryVersion: previous?.entryVersion ?? workbook.entryVersion,
      }));
      setFailure(undefined);
      command.current = null;
    },
    submit,
    discard,
  };

  return {
    editor,
    failure,
    dirty: Boolean(draft && draft.value !== workbook.title),
    retry: () => submit(true),
  };
}
