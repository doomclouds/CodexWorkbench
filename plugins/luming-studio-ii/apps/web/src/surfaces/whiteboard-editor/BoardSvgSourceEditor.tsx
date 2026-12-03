import { useState } from 'react';
import type {
  CanvasObject,
  CanvasObjectIntent,
  CanvasObjectPayload,
  CanvasObjectReceipt,
} from '../../ui/domain/canvas/index.js';
import { SvgSourceDialog } from './SvgSourceDialog.js';

interface SvgEdit {
  readonly id: string;
  readonly version: number;
  readonly source: string;
  readonly locked?: boolean;
}

export function useBoardSvgSourceEditor({
  submit,
  canEdit,
}: {
  readonly submit: (intent: CanvasObjectIntent) => Promise<CanvasObjectReceipt>;
  readonly canEdit: boolean;
}) {
  const [edit, setEdit] = useState<SvgEdit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function open(object: CanvasObject, payload: CanvasObjectPayload | undefined) {
    const value = payload?.value;
    const record = value && typeof value === 'object' && 'source' in value;
    if (object.kind !== 'svg' || !payload || !record) {
      return false;
    }
    if (typeof value.source !== 'string') {
      return false;
    }

    setError(undefined);
    setEdit({
      id: object.id,
      version: payload.version,
      source: value.source,
      locked: object.locked,
    });

    return true;
  }

  function close() {
    if (!busy) {
      setEdit(undefined);
    }
  }

  function change(source: string) {
    setEdit((current) => current && { ...current, source });
  }

  async function save() {
    const unavailable = busy || !canEdit;
    if (!edit || unavailable || edit.locked) {
      return;
    }

    setBusy(true);
    setError(undefined);
    try {
      const result = await submit({
        objectId: edit.id,
        kind: 'svg',
        expectedVersion: edit.version,
        name: 'svg.save-source',
        value: { source: edit.source },
      });

      if (result.ok) {
        setEdit(undefined);
      } else {
        setError(result.message);
      }
    } finally {
      setBusy(false);
    }
  }

  function submitSvg() {
    save().catch((failure: unknown) => {
      setError(failure instanceof Error ? failure.message : '保存 SVG 失败。');
    });
  }

  return { edit, busy, error, open, close, change, save: submitSvg, canEdit };
}

export function BoardSvgSourceEditor({
  editor,
  onRestoreFocus,
}: {
  readonly editor: ReturnType<typeof useBoardSvgSourceEditor>;
  readonly onRestoreFocus: () => void;
}) {
  const { edit, busy, error } = editor;
  if (!edit) {
    return null;
  }

  return (
    <SvgSourceDialog
      source={edit.source}
      saving={busy}
      disabled={!editor.canEdit || edit.locked}
      error={error}
      onChange={editor.change}
      onSave={editor.save}
      onClose={editor.close}
      onRestoreFocus={onRestoreFocus}
    />
  );
}
