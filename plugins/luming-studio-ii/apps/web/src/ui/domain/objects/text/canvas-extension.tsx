import { normalizeSectionTitle } from '@codexworkbench/luming-studio-ii-whiteboard-shared/section-title';
import { memo, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Button, StatusText } from '../../../base/index.js';
import type {
  CanvasObjectExtension,
  CanvasObjectPayload,
  CanvasSaveConfirmation,
  CanvasObjectViewProps,
} from '../../canvas/index.js';
import { TextObject } from './TextObject.js';
import type { TextObjectProps } from './TextObject.js';
import { useSectionEditorViewport } from './section-editor-viewport.js';
import { useTextAutosave } from './use-text-autosave.js';

type TextBody = Pick<
  TextObjectProps,
  'text' | 'color' | 'fontFamily' | 'fontSize' | 'align' | 'bold' | 'italic'
>;

interface TextSource {
  version: number;
  body: TextBody;
}

interface TextDraft {
  base: TextSource;
  text: string;
}

interface SaveFailure {
  readonly message: string;
  readonly attempt: TextCommit;
  readonly finish?: FinishMode;
  readonly conflict?: true;
  readonly commandId?: string;
}

type FinishMode = 'close' | 'adjacent';
type SaveMode = 'autosave' | FinishMode;
type TextKind = CanvasObjectViewProps['object']['kind'];

interface TextCommit extends TextDraft {
  readonly mode: SaveMode;
  readonly close: boolean;
  readonly adjacent: boolean;
  readonly clearsText: boolean;
}

interface SaveOptions {
  readonly confirmed?: TextSource;
  readonly retry?: SaveFailure;
}

const commitName = 'text.commit';
const defaultTextLabel = '文本';
const saveFailureMessage = '无法保存文字';
const adjacentTextKinds = new Set<TextKind>(['text', 'note', 'shape', 'section']);

function textCommit(mode: SaveMode, base: TextSource, text: string, kind: TextKind): TextCommit {
  const close = mode !== 'autosave';
  const clearsText = close && kind === 'text' && !text.trim();

  return { mode, base, text, close, clearsText, adjacent: mode === 'adjacent' && !clearsText };
}

function hasTextFields(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textSize(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function readTextBody(value: unknown, fallback: string): TextBody {
  if (!hasTextFields(value)) {
    return { text: fallback };
  }

  const { text, color, fontFamily, fontSize, align, bold, italic } = value;
  const validAlignment = align === 'left' || align === 'center' || align === 'right';

  return {
    text: typeof text === 'string' ? text : fallback,
    color: typeof color === 'string' ? color : undefined,
    fontFamily: typeof fontFamily === 'string' ? fontFamily : undefined,
    fontSize: textSize(fontSize),
    align: validAlignment ? align : undefined,
    bold: bold === true,
    italic: italic === true,
  };
}

function hasTextVersion(payload?: CanvasObjectPayload): payload is CanvasObjectPayload {
  return !!payload && Number.isSafeInteger(payload.version) && payload.version >= 0;
}

function readTextSource(payload: CanvasObjectPayload | undefined, fallback: string) {
  if (!hasTextVersion(payload)) {
    return undefined;
  }

  return { version: payload.version, body: readTextBody(payload.value, fallback) };
}

function resolveSource(incoming: TextSource | undefined, receipt: TextSource | undefined) {
  const newer = incoming && receipt && receipt.version >= incoming.version;

  return newer ? receipt : incoming;
}

function useTextActivity(active: boolean, onChange?: (active: boolean) => void) {
  const start = useEffectEvent(() => {
    onChange?.(true);

    return () => onChange?.(false);
  });
  useLayoutEffect(() => {
    if (active) {
      return start();
    }
  }, [active]);
}

function TextNotice({
  message,
  children,
}: {
  readonly message: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="studio-ui-canvas-text-failure" data-canvas-native="" data-canvas-controls="">
      <StatusText message={message} tone="error" announcement="assertive" />
      {children}
    </div>
  );
}

interface TextPaintStyle extends CSSProperties {
  '--studio-ui-text-link'?: string;
  '--studio-ui-shape-lines'?: number;
}

function linearChannel(hex: string) {
  const channel = parseInt(hex, 16) / 255;

  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function textPaintStyle({
  kind,
  hollow,
  fill,
}: CanvasObjectViewProps['object']): TextPaintStyle | undefined {
  if (hollow || (kind !== 'shape' && kind !== 'note')) {
    return undefined;
  }

  const background = fill ?? (kind === 'note' ? '#fce9c2' : '');
  const hex =
    /^#([\da-f]{6})(?:ff)?$/iu.exec(background)?.[1] ??
    /^#([\da-f]{3})$/iu.exec(background)?.[1]?.replace(/./gu, '$&$&');

  if (!hex) {
    return undefined;
  }

  const luminance =
    0.2126 * linearChannel(hex.slice(0, 2)) +
    0.7152 * linearChannel(hex.slice(2, 4)) +
    0.0722 * linearChannel(hex.slice(4));

  if (kind === 'note' && luminance >= 0.5) {
    return { color: '#3b2c1d', '--studio-ui-text-link': '#713e20' };
  }

  return {
    color: luminance >= 0.179 ? '#111827' : '#f5f5f5',
    '--studio-ui-text-link': luminance >= 0.22 ? '#14356e' : '#bcd8ff',
  };
}

function displayText(kind: TextKind, text: string, label: string) {
  if (kind === 'section') {
    return normalizeSectionTitle(text) ?? normalizeSectionTitle(label) ?? '';
  }

  return text;
}

function automaticText(draft: TextDraft | undefined, kind: TextKind, allowed: boolean) {
  if (!allowed || !draft) {
    return undefined;
  }
  if (kind === 'section') {
    return normalizeSectionTitle(draft.text);
  }

  return kind === 'text' && !draft.text.trim() ? undefined : draft.text;
}

function activeRequest(sequence: number | undefined, closed: number | undefined) {
  return sequence !== undefined && sequence !== closed;
}

function removedText(value: unknown): boolean {
  if (value === null || typeof value !== 'object') {
    return false;
  }

  return 'removed' in value && value.removed === true;
}

function confirmedText(
  receipt: Awaited<ReturnType<CanvasObjectViewProps['request']>>,
  { base, text, clearsText }: TextCommit,
) {
  if (!receipt.ok) {
    return {
      kind: 'failed' as const,
      message: receipt.message || saveFailureMessage,
      current: readTextSource(receipt.current, base.body.text),
      conflict: receipt.conflict,
    };
  }

  if (removedText(receipt.payload.value)) {
    if (clearsText && receipt.payload.version === base.version) {
      return { kind: 'removed' as const };
    }

    return { kind: 'failed' as const, message: '删除回执与原始文字版本不一致。' };
  }

  const source = readTextSource(receipt.payload, text);
  if (!source || source.version < base.version) {
    return { kind: 'failed' as const, message: '保存回执缺少可用的文字版本' };
  }

  return { kind: 'saved' as const, source };
}

const overviewFont = 10;
const minimumLabelWidth = 24;
const minimumLabelHeight = 12;

function fitsCaption({ geometry, zoom }: Pick<CanvasObjectViewProps, 'geometry' | 'zoom'>) {
  return geometry.width * zoom >= minimumLabelWidth && geometry.height * zoom >= minimumLabelHeight;
}

function captionLayout(
  props: CanvasObjectViewProps,
  text: string,
  fontSize: number | undefined,
  active: boolean,
) {
  const { object, zoom, geometry } = props;
  const style = textPaintStyle(object);
  const normal = { style, fontSize, title: undefined };
  if (active) {
    return { ...normal, state: 'active' };
  }
  if (object.kind !== 'shape' || props.expanded || props.focusedReading) {
    return { ...normal, state: undefined };
  }
  if (!fitsCaption(props)) {
    return;
  }
  if (zoom >= 1 || (fontSize ?? 16) * zoom >= overviewFont) {
    return { ...normal, state: undefined };
  }

  const width = geometry.width * zoom;
  const height = geometry.height * zoom;
  const size = Math.min(overviewFont, Math.max(8, width / 3.4));
  const lines = Math.max(1, Math.floor((height - 3) / (size * 1.2)));
  return {
    state: 'overview',
    style: { ...style, '--studio-ui-shape-lines': lines },
    fontSize: size / zoom,
    title: text,
  };
}

function editorControls(
  { id, object: { kind }, readOnly, selected }: CanvasObjectViewProps,
  source?: TextSource,
) {
  const canMutate = Boolean(id) && !readOnly && Boolean(source);
  const writable = selected && canMutate;

  return {
    canMutate,
    writable,
    canRequestDirectly: writable && (kind === 'text' || kind === 'note'),
    singleLine: kind === 'section' || kind === 'connector',
    label: kind === 'connector' ? '连接线文字' : '编辑文字',
  };
}

function CanvasTextBody(props: CanvasObjectViewProps) {
  const {
    id,
    object,
    payload,
    selected,
    editRequest,
    formatRequest,
    request,
    content,
    onRetentionChange,
    onEditingChange,
  } = props;
  const [receiptSource, setReceiptSource] = useState<TextSource>();
  const [draft, setDraft] = useState<TextDraft>();
  const [localEdit, setLocalEdit] = useState(false);
  const [closedRequest, setClosedRequest] = useState<number>();
  const [closedFormatRequest, setClosedFormatRequest] = useState<number>();
  const [failure, setFailure] = useState<SaveFailure>();
  const latestFailure = useRef(failure);
  useLayoutEffect(() => {
    latestFailure.current = failure;
  }, [failure]);
  const [missingTitle, setMissingTitle] = useState(false);
  const [saving, setSaving] = useState<SaveMode>();
  const latestDraft = useRef<TextDraft | undefined>(undefined);
  const writeInFlight = useRef<SaveMode | undefined>(undefined);
  const pendingFinish = useRef<FinishMode | undefined>(undefined);
  const canWrite = useRef(false);
  const { onSaveIssue: publishNotice, onDraftChange: stage } = props;
  const source = resolveSource(readTextSource(payload, object.label), receiptSource);
  const body = source?.body ?? { text: object.label };
  const savedText = displayText(object.kind, body.text, object.label);
  const { canMutate, writable, canRequestDirectly, singleLine, label } = editorControls(
    props,
    source,
  );
  const requested = activeRequest(editRequest, closedRequest);
  const formatSequence = formatRequest?.sequence;
  const formatting = activeRequest(formatSequence, closedFormatRequest);
  const editingRequested = requested || formatting || localEdit;
  const editing = writable && editingRequested;
  const bodyRef = useSectionEditorViewport(object.kind, editing);
  useTextActivity(shouldRetain(), onRetentionChange);
  useTextActivity(editing, onEditingChange);

  useLayoutEffect(() => {
    canWrite.current = canMutate;
  }, [canMutate]);

  function displayedText() {
    const showDraft = canMutate && (editing || object.kind !== 'section');
    return showDraft ? (draft?.text ?? savedText) : savedText;
  }

  function shouldRetain() {
    const retained = editing || saving !== undefined || Boolean(draft ?? failure);
    return retained && onRetentionChange !== undefined;
  }

  function renderNotices() {
    return (
      <>
        {editing && missingTitle && (
          <TextNotice message="请输入分区名称。">
            <Button label="取消更名" variant="ghost" onActivate={handleCloseEditor} />
          </TextNotice>
        )}
        {!publishNotice && failure && selected && (
          <TextNotice message={failure.message}>
            {writable && !failure.conflict && (
              <Button label="重试保存文字" onActivate={handleRetry} />
            )}
            {writable && (
              <Button
                label="放弃文字修改"
                variant="ghost"
                tone="danger"
                onActivate={handleCloseEditor}
              />
            )}
          </TextNotice>
        )}
      </>
    );
  }

  function applyDraft(value: TextDraft | undefined, keep?: boolean) {
    latestDraft.current = value;
    setDraft(value);
    if (id && (canMutate || !value)) {
      stage?.(
        value && {
          name: commitName,
          expectedVersion: value.base.version,
          value: { text: value.text, baseText: value.base.body.text },
        },
        keep,
      );
    }
  }

  function handleCloseEditor() {
    const body = bodyRef.current;
    if (body?.contains(body.ownerDocument.activeElement)) {
      body.closest<HTMLElement>('[data-canvas-root]')?.focus({ preventScroll: true });
    }
    applyDraft(undefined, Boolean(failure));
    setLocalEdit(false);
    setClosedRequest(editRequest);
    setClosedFormatRequest(formatSequence);
    setFailure(undefined);
    setMissingTitle(false);
  }

  function handleTextChange(text: string) {
    const writing = writeInFlight.current;
    if (writing && writing !== 'autosave') {
      return;
    }

    const current = latestDraft.current;
    const base = current?.base ?? source;
    if (base) {
      const baseText = displayText(object.kind, base.body.text, object.label);
      const matchesSaved = text === baseText && !writing;
      applyDraft(matchesSaved ? undefined : { base, text });
      if (missingTitle && normalizeSectionTitle(text)) {
        setMissingTitle(false);
      }
    }
  }

  function beginSave(mode: SaveMode, saved: TextSource | undefined, retry?: SaveFailure) {
    if (!canWrite.current || !saved) {
      return undefined;
    }

    if (writeInFlight.current) {
      if (writeInFlight.current === 'autosave' && mode !== 'autosave') {
        pendingFinish.current = pendingFinish.current === 'adjacent' ? 'adjacent' : mode;
      }

      return undefined;
    }

    if (retry) {
      pendingFinish.current = retry.finish;
      return retry.attempt;
    }

    const active = latestDraft.current;
    const text = active?.text ?? displayText(object.kind, saved.body.text, object.label);
    if (object.kind === 'section' && !normalizeSectionTitle(text)) {
      if (mode !== 'autosave') {
        setMissingTitle(true);
      }
      return undefined;
    }

    const attempt = textCommit(mode, active?.base ?? saved, text, object.kind);
    const changed = Boolean(active) || text !== saved.body.text;
    const needsCommand = changed || attempt.adjacent || attempt.clearsText;
    if (!needsCommand) {
      if (mode === 'close') {
        handleCloseEditor();
      }

      return undefined;
    }

    return attempt;
  }

  function synchronizeDraft(confirmed: TextSource, submitted: string, mode: SaveMode) {
    setReceiptSource(confirmed);
    const latest = latestDraft.current?.text;
    const editedSinceRequest = latest !== undefined && latest !== submitted;
    applyDraft(editedSinceRequest ? { base: confirmed, text: latest } : undefined);
    if (mode !== 'autosave' && !editedSinceRequest) {
      handleCloseEditor();
    }
  }

  function reportSaveFailure(
    message: string,
    attempt: TextCommit,
    conflict?: true,
    commandId?: string,
  ) {
    setFailure({ message, attempt, finish: pendingFinish.current, conflict, commandId });
  }

  async function save(mode: SaveMode, { confirmed = source, retry }: SaveOptions = {}) {
    const next = beginSave(mode, confirmed, retry);
    if (!next) {
      return;
    }

    const { base, text, adjacent, close } = next;
    writeInFlight.current = mode;
    setSaving(mode);
    setFailure(undefined);
    let followUp: { mode: SaveMode; source: TextSource } | undefined;
    try {
      const receipt = await request({
        name: commitName,
        expectedVersion: base.version,
        value: {
          text: object.kind === 'section' ? (normalizeSectionTitle(text) ?? text) : text,
          baseText: base.body.text,
          adjacent,
          close,
        },
      });

      const result = confirmedText(receipt, next);
      if (result.kind === 'failed') {
        if (result.current) {
          setReceiptSource(result.current);
        }

        reportSaveFailure(
          result.message,
          next,
          result.conflict,
          receipt.ok ? undefined : receipt.commandId,
        );

        return;
      }
      if (result.kind === 'removed') {
        handleCloseEditor();
        return;
      }

      synchronizeDraft(result.source, text, mode);
      if (pendingFinish.current) {
        followUp = { mode: pendingFinish.current, source: result.source };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : saveFailureMessage;
      reportSaveFailure(message, next);
    } finally {
      writeInFlight.current = undefined;
      pendingFinish.current = undefined;
      setSaving(undefined);
    }
    if (followUp) {
      await save(followUp.mode, { confirmed: followUp.source });
    }
  }

  function sendSave(mode: SaveMode, options?: SaveOptions) {
    save(mode, options).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : saveFailureMessage;
      const active = latestDraft.current;
      const base = active?.base ?? source;
      if (base) {
        const attempt =
          options?.retry?.attempt ??
          textCommit(mode, base, active?.text ?? base.body.text, object.kind);
        reportSaveFailure(message, attempt);
      }
    });
  }

  function handleCommit(adjacent?: boolean) {
    if (!failure) {
      const addsAdjacent = adjacent && adjacentTextKinds.has(object.kind);
      sendSave(addsAdjacent ? 'adjacent' : 'close');
    }
  }

  function handleRetry() {
    if (failure && !failure.conflict) {
      sendSave(failure.attempt.mode, { retry: failure });
    }
  }

  function acknowledgeFailure(current: SaveFailure, confirmation: CanvasSaveConfirmation) {
    if (
      latestFailure.current !== current ||
      current.commandId !== confirmation.commandId ||
      current.attempt.base.version !== confirmation.expectedVersion
    ) {
      return;
    }

    const { attempt } = current;
    const confirmed = readTextSource(confirmation.payload, attempt.text);
    const latest = latestDraft.current?.text;
    const newer = latest !== undefined && latest !== attempt.text;
    if (confirmed) {
      setFailure(undefined);
      synchronizeDraft(confirmed, attempt.text, attempt.mode);
    } else if (newer) {
      setFailure({
        ...current,
        message: '原保存已确认。新的本机修改需核对最新正文。',
        conflict: true,
      });
    } else {
      handleCloseEditor();
    }
  }

  const publishSaveFailure = useEffectEvent((objectId: string, current: SaveFailure) =>
    publishNotice?.({
      objectId,
      kind: 'text',
      message: current.message + ' 你的修改仍在本机。',
      retry: canMutate && !current.conflict ? handleRetry : undefined,
      discard: handleCloseEditor,
      acknowledge: (confirmation) => acknowledgeFailure(current, confirmation),
    }),
  );
  useLayoutEffect(() => {
    if (publishNotice && id && failure) {
      return publishSaveFailure(id, failure);
    }
  }, [id, failure, publishNotice, canMutate, editRequest, formatSequence]);

  const autosaveAllowed = editing && !saving && !failure;
  useTextAutosave(automaticText(draft, object.kind, autosaveAllowed), () => sendSave('autosave'));

  if (content != null && !payload) {
    return content;
  }

  const finishing = saving !== undefined && saving !== 'autosave';
  const text = displayedText();
  const caption = captionLayout(
    props,
    text,
    body.fontSize,
    editing || saving !== undefined || failure !== undefined,
  );

  if (!caption) {
    return null;
  }

  return (
    <div
      ref={bodyRef}
      className="studio-ui-canvas-text-body"
      data-canvas-label-state={caption.state}
      data-canvas-label-empty={
        object.kind === 'connector' && !text.trim() && caption.state !== 'active' ? '' : undefined
      }
      style={caption.style}
      title={caption.title}
    >
      <div inert={finishing}>
        <TextObject
          {...body}
          fontSize={caption.fontSize}
          text={text}
          label={label}
          editing={editing}
          readOnly={!writable}
          singleLine={singleLine}
          formatRequest={formatting ? formatRequest : undefined}
          onTextChange={handleTextChange}
          onCommit={handleCommit}
          onRequestEdit={canRequestDirectly ? () => setLocalEdit(true) : undefined}
        />
      </div>
      {renderNotices()}
    </div>
  );
}

const richLabelCapabilities: CanvasObjectExtension['capabilities'] = {
  content: 'passive',
  editOnlyWhenSelected: true,
  move: true,
  resize: true,
  rotate: true,
  connect: true,
  inlineFormats: ['link', 'bullets'],
};

const MemoizedCanvasTextBody = memo(CanvasTextBody);

function CanvasTextView(props: CanvasObjectViewProps) {
  const { id, object, geometry, zoom } = props;
  const newText = id === undefined && object.kind === 'text';
  if (newText && object.label === defaultTextLabel && zoom < 0.5) {
    return (
      <span
        className="studio-ui-canvas-text-placement"
        aria-hidden="true"
        style={{ height: Math.min(2 / zoom, geometry.height / 3) }}
      />
    );
  }

  const scaledByCamera = id !== undefined && (object.kind === 'text' || object.kind === 'note');
  return <MemoizedCanvasTextBody {...props} zoom={scaledByCamera ? 1 : zoom} />;
}

export const textExtension: CanvasObjectExtension = {
  kind: 'text',
  capabilities: richLabelCapabilities,
  placement: { kind: 'text', label: defaultTextLabel, width: 300, height: 70, fill: 'transparent' },
  View: CanvasTextView,
};

export const noteExtension: CanvasObjectExtension = {
  kind: 'note',
  capabilities: richLabelCapabilities,
  placement: { kind: 'note', label: '便签', width: 208, height: 184, fill: '#FCE9C2' },
  portClick: 'place',
  View: CanvasTextView,
};

export const shapeExtension: CanvasObjectExtension = {
  kind: 'shape',
  isPassiveContentVisible: fitsCaption,
  capabilities: { ...richLabelCapabilities, rendersMultiSelection: false },
  placement: {
    kind: 'shape',
    shape: 'rounded',
    label: '形状',
    width: 208,
    height: 112,
    fill: '#EFEFEF',
    stroke: 'transparent',
  },
  portClick: 'connect',
  View: CanvasTextView,
};

export const sectionExtension: CanvasObjectExtension = {
  kind: 'section',
  capabilities: { ...richLabelCapabilities, rotate: false },
  blocksPlacement: false,
  placement: {
    kind: 'section',
    label: '分区',
    width: 600,
    height: 360,
  },
  View: CanvasTextView,
};

export const connectorExtension: CanvasObjectExtension = {
  kind: 'connector',
  capabilities: { ...richLabelCapabilities, resize: false, connect: false },
  blocksPlacement: false,
  View: CanvasTextView,
};
