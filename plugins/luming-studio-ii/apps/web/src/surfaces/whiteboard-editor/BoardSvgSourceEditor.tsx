import { useState } from 'react';
import { Button, Dialog, StatusText } from '../../ui/base/index.js';
import type {
  CanvasObject,
  CanvasObjectIntent,
  CanvasObjectPayload,
  CanvasObjectReceipt,
} from '../../ui/domain/canvas/index.js';
import { record } from './content-edit-value.js';
import { SvgSourceDialog } from './SvgSourceDialog.js';

interface SourceTarget {
  readonly object: CanvasObject;
  readonly payloadVersion: number;
  readonly source: string;
  readonly legacyRevision?: number;
}

interface SourceEdit {
  readonly target: SourceTarget;
  readonly mode: 'edit' | 'legacy' | 'convert';
  readonly source: string;
}

function svgTarget(object: CanvasObject, payload: CanvasObjectPayload): SourceTarget | undefined {
  if (record(payload.value) && typeof payload.value.source === 'string') {
    return { object, payloadVersion: payload.version, source: payload.value.source };
  }
}

function legacyTarget(
  object: CanvasObject,
  payload: CanvasObjectPayload,
): SourceTarget | undefined {
  if (!record(payload.value) || typeof payload.value.html !== 'string') {
    return undefined;
  }

  const revision = payload.value.sourceRevision;
  const legacyRevision = typeof revision === 'number' ? revision : 0;

  return { object, payloadVersion: payload.version, source: payload.value.html, legacyRevision };
}

function targetFor(object: CanvasObject, payload: CanvasObjectPayload | undefined) {
  if (!payload) {
    return undefined;
  }
  if (object.kind === 'svg') {
    return svgTarget(object, payload);
  }
  if (object.kind === 'html' || object.kind === 'diagram' || object.kind === 'chart') {
    return legacyTarget(object, payload);
  }
}

function trimmedSvg(source: string) {
  const trimmed = source.trim();
  return /^<svg(?=[\s/>])/iu.test(trimmed) ? trimmed : '';
}

type SaveLegacyHtml = (input: { readonly title: string; readonly source: string }) => Promise<void>;

interface SvgSourceEditorOptions {
  readonly submit: (intent: CanvasObjectIntent) => Promise<CanvasObjectReceipt>;
  readonly canEdit: boolean;
  readonly onSaveLegacyHtml?: SaveLegacyHtml;
}

export function useBoardSvgSourceEditor({
  submit,
  canEdit,
  onSaveLegacyHtml,
}: SvgSourceEditorOptions) {
  const [edit, setEdit] = useState<SourceEdit>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  function open(object: CanvasObject, payload: CanvasObjectPayload | undefined) {
    const target = targetFor(object, payload);
    if (!target) {
      return false;
    }

    setError(undefined);
    setEdit({ target, source: target.source, mode: object.kind === 'svg' ? 'edit' : 'legacy' });
    return true;
  }

  function close() {
    if (!busy) {
      setEdit(undefined);
    }
  }

  function convert() {
    if (edit && canEdit && !edit.target.object.locked) {
      setError(undefined);
      setEdit({ ...edit, mode: 'convert', source: trimmedSvg(edit.target.source) });
    }
  }

  function change(source: string) {
    setEdit((current) => current && { ...current, source });
  }

  async function save() {
    const blocked = busy || !canEdit;
    if (!edit || blocked) {
      return;
    }
    if (edit.mode === 'legacy' || edit.target.object.locked) {
      return;
    }

    const { target, source } = edit;
    const convertLegacy = edit.mode === 'convert';
    setBusy(true);
    setError(undefined);
    try {
      const result = await submit({
        objectId: target.object.id,
        kind: target.object.kind,
        expectedVersion: target.payloadVersion,
        name: convertLegacy ? 'embed.convert-svg' : 'svg.save-source',
        value: convertLegacy
          ? {
              source,
              expectedGeometryVersion: target.object.version,
              expectedSourceRevision: target.legacyRevision,
            }
          : { source },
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

  async function saveAsPage() {
    const blocked = busy || !canEdit;
    if (!edit || blocked || !onSaveLegacyHtml) {
      return;
    }

    setBusy(true);
    setError(undefined);
    try {
      await onSaveLegacyHtml({
        title: edit.target.object.label || '旧 HTML 图解',
        source: edit.target.source,
      });
      setEdit(undefined);
    } finally {
      setBusy(false);
    }
  }

  function submitSvg() {
    save().catch((failure: unknown) => {
      setError(failure instanceof Error ? failure.message : '保存 SVG 失败。');
    });
  }

  function submitPage() {
    saveAsPage().catch((failure: unknown) => {
      setError(failure instanceof Error ? failure.message : '另存为 HTML 页面失败。');
    });
  }

  return {
    edit,
    busy,
    error,
    open,
    close,
    convert,
    change,
    save: submitSvg,
    saveAsPage: submitPage,
    canEdit,
    canSaveAsPage: canEdit && Boolean(onSaveLegacyHtml),
  };
}

interface BoardSvgSourceEditorProps {
  readonly editor: ReturnType<typeof useBoardSvgSourceEditor>;
  readonly onRestoreFocus: () => void;
}

export function BoardSvgSourceEditor({ editor, onRestoreFocus }: BoardSvgSourceEditorProps) {
  const { edit, busy, error } = editor;
  if (!edit) {
    return null;
  }
  if (edit.mode !== 'legacy') {
    return (
      <SvgSourceDialog
        mode={edit.mode}
        draft={{ title: edit.target.object.label, source: edit.source }}
        saving={busy}
        disabled={!editor.canEdit}
        error={error}
        onChange={({ source }) => editor.change(source)}
        onSave={editor.save}
        onClose={editor.close}
        onRestoreFocus={onRestoreFocus}
      />
    );
  }

  return (
    <Dialog
      open
      title="原始 HTML"
      closeLabel="关闭原始 HTML"
      restoreFocus={onRestoreFocus}
      dismissPolicy={{ escape: !busy }}
      onRequestClose={editor.close}
    >
      <div className="whiteboard-editor__source-dialog">
        <pre aria-label="原始 HTML 源码" className="whiteboard-editor__legacy-source">
          {edit.target.source}
        </pre>
        {error && <StatusText message={error} tone="error" announcement="assertive" />}
        <div className="whiteboard-editor__source-actions">
          <Button label="关闭" disabled={busy} onActivate={editor.close} />
          {editor.canEdit && (
            <Button
              label="转为 SVG"
              disabled={busy || edit.target.object.locked}
              onActivate={editor.convert}
            />
          )}
          {editor.canSaveAsPage && (
            <Button
              label="另存为 HTML 页面"
              busy={busy}
              disabled={busy}
              onActivate={editor.saveAsPage}
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}
