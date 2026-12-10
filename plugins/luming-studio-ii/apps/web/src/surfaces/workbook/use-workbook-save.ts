import { useEffect, useRef, useState } from 'react';
import type { Sheet } from '@fortune-sheet/core';
import { replaceFromNativeWorkbook } from '../../data/workbooks/editor.js';
import type {
  UpdateWorkbookOperation,
  Workbook,
  WorkbookChart,
  WorkbookService,
  WorkbookSheetSnapshot,
} from '../../data/workbooks/index.js';

type Replace = Extract<UpdateWorkbookOperation, { kind: 'replaceSheets' }>;
type Charts = Readonly<Record<string, readonly WorkbookChart[]>>;
type Pending = {
  readonly operation: Replace;
  readonly commandId: string;
  readonly baseline: bigint;
};
type SaveError = { readonly message: string; readonly conflict: boolean };

export function isWorkbookConflict(error: unknown) {
  return (
    error instanceof Error &&
    (('status' in error && error.status === 409) || ('code' in error && error.code === 'CONFLICT'))
  );
}

function saveError(error: unknown): SaveError {
  const conflict = isWorkbookConflict(error);
  const message = error instanceof Error ? error.message : '无法保存工作簿。';
  return {
    message: conflict ? '工作簿已有更新。请先读取最新版本，避免覆盖其他修改。' : message,
    conflict,
  };
}

function mergeSnapshot(current: Workbook, response: Workbook, content: Workbook): Workbook {
  const entry = response.entryVersion >= current.entryVersion ? response : current;
  const updatedAtMillis =
    response.updatedAtMillis >= current.updatedAtMillis
      ? response.updatedAtMillis
      : current.updatedAtMillis;

  return { ...entry, revision: content.revision, sheets: content.sheets, updatedAtMillis };
}

interface SaveOptions {
  readonly initial: Workbook;
  readonly source: readonly WorkbookSheetSnapshot[];
  readonly service: WorkbookService;
  readonly createId: () => string;
}

export function useWorkbookSave({ initial, source, service, createId }: SaveOptions) {
  const [{ book: saved, source: savedSource }, setSaved] = useState({ book: initial, source });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<SaveError>();
  const revision = useRef(initial.revision);
  const snapshot = useRef(source);
  const latest = useRef<Replace | undefined>(undefined);
  const pending = useRef<Pending | undefined>(undefined);
  const writing = useRef(false);
  const blocked = useRef(false);
  const fingerprint = useRef('');
  const abort = useRef<AbortController | undefined>(undefined);

  useEffect(
    () => () => {
      abort.current?.abort();
    },
    [],
  );

  async function flush() {
    if (writing.current || blocked.current) {
      return;
    }

    writing.current = true;
    const controller = new AbortController();
    abort.current = controller;
    setSaving(true);
    setError(undefined);
    try {
      await savePending(controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted) {
        const failure = saveError(cause);
        blocked.current = failure.conflict;
        setError(failure);
      }
    } finally {
      writing.current = false;
      if (!controller.signal.aborted) {
        setSaving(false);
      }
    }
  }

  async function savePending(signal: AbortSignal) {
    let next = pending.current ?? takeLatest();
    while (next) {
      const result = await service.update(
        {
          workbookId: initial.workbookId,
          expectedRevision: next.baseline,
          commandId: next.commandId,
          operation: next.operation,
        },
        signal,
      );

      if (signal.aborted) {
        return;
      }

      revision.current = result.revision;
      pending.current = undefined;
      const persisted = next.operation.sheets;
      setSaved((current) => ({
        book: mergeSnapshot(current.book, result, result),
        source: persisted,
      }));
      next = takeLatest();
    }
  }

  function takeLatest(): Pending | undefined {
    const operation = latest.current;
    if (!operation) {
      return;
    }

    latest.current = undefined;
    const write = { operation, commandId: createId(), baseline: revision.current };
    pending.current = write;
    return write;
  }

  function queueSheets(sheets: Sheet[], charts: Charts) {
    try {
      const operation = replaceFromNativeWorkbook(snapshot.current, sheets, createId, charts);
      const encoded = JSON.stringify(operation);
      if (encoded === fingerprint.current) {
        return;
      }

      fingerprint.current = encoded;
      snapshot.current = operation.sheets;
      latest.current = operation;
      if (!pending.current) {
        void flush().catch((cause: unknown) => setError(saveError(cause)));
      }
    } catch (cause) {
      setError(saveError(cause));
    }
  }

  function updateEntry(response: Workbook) {
    setSaved((current) => ({
      ...current,
      book: mergeSnapshot(current.book, response, current.book),
    }));
  }

  return { saved, savedSource, saving, error, queueSheets, retrySave: flush, updateEntry };
}
