import { useEffect, useRef, useState } from 'react';
import type { Sheet } from '@fortune-sheet/core';
import { replaceFromNativeWorkbook } from '../../data/workbooks/editor.js';
import type {
  UpdateWorkbookOperation,
  Workbook,
  WorkbookCell,
  WorkbookChart,
  WorkbookService,
  WorkbookSheetSnapshot,
} from '../../data/workbooks/index.js';

type Replace = Extract<UpdateWorkbookOperation, { kind: 'replaceSheets' }>;
type CellUpdate = Extract<UpdateWorkbookOperation, { kind: 'setCells' }>;

const maximumCellUpdates = 1000;

type Charts = Readonly<Record<string, readonly WorkbookChart[]>>;
interface SaveContent {
  readonly operation: Replace | CellUpdate;
  readonly sheets: Replace['sheets'];
}
interface Pending extends SaveContent {
  readonly commandId: string;
  readonly baseline: bigint;
}
export type SaveError = { readonly message: string; readonly conflict: boolean };

function sameLayout(before: WorkbookSheetSnapshot, after: WorkbookSheetSnapshot) {
  return (
    before.sheetId === after.sheetId &&
    before.name === after.name &&
    before.rows.length === after.rows.length &&
    before.nativeJson === after.nativeJson &&
    JSON.stringify(before.columns) === JSON.stringify(after.columns) &&
    JSON.stringify(before.charts) === JSON.stringify(after.charts)
  );
}

function isFormula(value: WorkbookCell) {
  return value !== null && typeof value === 'object';
}

function sameFormula(prior: WorkbookCell, value: WorkbookCell) {
  return (
    isFormula(prior) &&
    isFormula(value) &&
    prior.formula === value.formula &&
    prior.value === value.value
  );
}

function changedValues(before: WorkbookSheetSnapshot, after: WorkbookSheetSnapshot) {
  const cells: CellUpdate['cells'][number][] = [];
  let hasFormula = false;
  for (const [rowIndex, { rowId, values }] of after.rows.entries()) {
    const previous = before.rows[rowIndex]!;
    if (rowId !== previous.rowId || values.length !== previous.values.length) {
      return;
    }

    for (let column = 0; column < values.length; column += 1) {
      const prior = previous.values[column] ?? null;
      const value = values[column] ?? null;
      if (prior === value && !isFormula(value)) {
        continue;
      }

      if (sameFormula(prior, value)) {
        hasFormula = true;
        continue;
      }

      if (isFormula(prior) || isFormula(value) || cells.length === maximumCellUpdates) {
        return;
      }

      cells.push({ rowId, columnId: after.columns[column]!.columnId, value });
    }
  }
  return { cells, hasFormula };
}

function saveOperation(
  previous: Replace['sheets'] | undefined,
  replacement: Replace,
): Replace | CellUpdate | undefined {
  if (previous?.length !== replacement.sheets.length) {
    return replacement;
  }

  let update: CellUpdate | undefined;
  let hasFormula = false;
  for (const [index, sheet] of replacement.sheets.entries()) {
    const prior = previous[index]!;
    if (!sameLayout(prior, sheet)) {
      return replacement;
    }

    const changes = changedValues(prior, sheet);
    if (!changes || (changes.cells.length && update)) {
      return replacement;
    }

    hasFormula ||= changes.hasFormula;
    if (changes.cells.length) {
      update = { kind: 'setCells', sheetId: sheet.sheetId, cells: changes.cells };
    }
  }

  return update && hasFormula ? replacement : update;
}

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
  const confirmed = useRef(initial);
  const snapshot = useRef<Replace['sheets'] | undefined>(undefined);
  const latest = useRef<SaveContent | undefined>(undefined);
  const pending = useRef<Pending | undefined>(undefined);
  const blocked = useRef(false);
  const active = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => active.current?.abort(), []);

  async function flush() {
    if (active.current || blocked.current) {
      return;
    }

    const controller = new AbortController();
    active.current = controller;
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
      active.current = undefined;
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
          reusePresentationFrom: next.operation.kind === 'setCells' ? confirmed.current : undefined,
        },
        signal,
      );

      if (signal.aborted) {
        return;
      }

      confirmed.current = result;
      pending.current = undefined;
      const persisted = next.sheets;
      setSaved((current) => ({
        book: mergeSnapshot(current.book, result, result),
        source: persisted,
      }));
      next = takeLatest();
    }
  }

  function takeLatest(): Pending | undefined {
    const content = latest.current;
    if (!content) {
      return;
    }

    latest.current = undefined;
    const write = { ...content, commandId: createId(), baseline: confirmed.current.revision };
    pending.current = write;
    return write;
  }

  function queueSheets(sheets: Sheet[], charts: Charts) {
    try {
      const replacement = replaceFromNativeWorkbook(
        snapshot.current ?? source,
        sheets,
        createId,
        charts,
      );
      const change = saveOperation(snapshot.current, replacement);
      if (!change) {
        return;
      }

      const operation =
        latest.current && pending.current
          ? (saveOperation(pending.current.sheets, replacement) ?? replacement)
          : change;
      snapshot.current = replacement.sheets;
      latest.current = { operation, sheets: replacement.sheets };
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
