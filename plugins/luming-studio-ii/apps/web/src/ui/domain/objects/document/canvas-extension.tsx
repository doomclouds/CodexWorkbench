import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import { documentBlockTypes } from './contracts.js';
import type {
  DocumentActivity,
  DocumentBlock,
  DocumentCommit,
  DocumentCommitResult,
  DocumentDraft,
  DocumentExportFormat,
  DocumentNoteSource,
  DocumentValue,
} from './contracts.js';
import {
  exportDocumentFile,
  resolveDocumentAsset,
  type DocumentAssetReader,
} from './document-export.js';
import { canvasDocumentPaper } from './document-paper.js';
import { DocumentCanvasAppearance, documentLayout } from './document-presentation.js';
import { DocumentContentUnavailable, DocumentObject } from './DocumentObject.js';
import { documentIcons } from './DocumentToolbar.js';
import { documentText, documentTreeDepth, isRecord } from './model.js';
import './document-object.css';

export interface DocumentCanvasAssetAccess {
  readonly readAsset?: DocumentAssetReader;
  readonly uploadImage?: (objectId: string, file: File, signal: AbortSignal) => Promise<string>;
}

const documentAssets = createContext<DocumentCanvasAssetAccess>({});

export function DocumentCanvasAssets({
  readAsset,
  uploadImage,
  children,
}: DocumentCanvasAssetAccess & { readonly children: ReactNode }) {
  const access = useMemo(() => ({ readAsset, uploadImage }), [readAsset, uploadImage]);

  return <documentAssets.Provider value={access}>{children}</documentAssets.Provider>;
}

function useDocumentImageUpload(
  id: string | undefined,
  uploadImage: DocumentCanvasAssetAccess['uploadImage'],
) {
  const authority = useRef<
    | {
        readonly id: string;
        readonly controller: AbortController;
        uploadImage: NonNullable<typeof uploadImage>;
      }
    | undefined
  >(undefined);
  useLayoutEffect(() => {
    const current = authority.current;
    if (current && current.id === id && uploadImage) {
      current.uploadImage = uploadImage;
      return;
    }

    current?.controller.abort();
    authority.current =
      id !== undefined && uploadImage
        ? { id, controller: new AbortController(), uploadImage }
        : undefined;
  }, [id, uploadImage]);
  useLayoutEffect(
    () => () => {
      const current = authority.current;
      authority.current = undefined;
      current?.controller.abort();
    },
    [],
  );

  const upload = useCallback(
    (file: File) => {
      const active = authority.current;

      return active && active.id === id
        ? active.uploadImage(active.id, file, active.controller.signal)
        : Promise.reject(new Error('文档当前无法上传图片。'));
    },
    [id],
  );

  return id !== undefined && uploadImage ? upload : undefined;
}

const blankPaper = '#ffffff';
const blockTypes = new Set<string>(documentBlockTypes);

function validBlock(block: unknown, depth: number): block is DocumentBlock {
  if (!isRecord(block) || !isRecord(block.props) || depth === documentTreeDepth) {
    return false;
  }
  if (
    typeof block.id !== 'string' ||
    typeof block.type !== 'string' ||
    !blockTypes.has(block.type)
  ) {
    return false;
  }

  return (
    block.children === undefined ||
    (Array.isArray(block.children) && block.children.every((child) => validBlock(child, depth + 1)))
  );
}

function readDocument(value: unknown): DocumentValue | undefined {
  if (!isRecord(value) || !isRecord(value.document)) {
    return undefined;
  }

  const document = value.document;
  const validVersion = typeof value.version === 'number' && Number.isSafeInteger(value.version);
  if (typeof value.title !== 'string' || !validVersion || document.schemaVersion !== 1) {
    return undefined;
  }
  if (Array.isArray(document.blocks) && document.blocks.every((block) => validBlock(block, 0))) {
    return value as unknown as DocumentValue;
  }
}

export function describeDocumentContents(value: unknown): string | undefined {
  const document = isRecord(value) ? readDocument({ ...value, version: 0 }) : undefined;
  return document && [document.title, documentText(document.document)].filter(Boolean).join('\n');
}

function DocumentCanvasSession({
  id,
  payload,
  interactive,
  readOnly,
  editRequest,
  focusedReading,
  locked,
  onOpenPresentation,
  onClosePresentation,
  onRetentionChange,
  onEditingChange,
  onAnnotateContent,
  annotationActive,
  nativeSourceRequest,
  downloadFile,
  onDraftChange,
  request,
  object,
}: Omit<CanvasObjectViewProps, 'geometry' | 'zoom'>) {
  const { readAsset, uploadImage } = useContext(documentAssets);
  const upload = useDocumentImageUpload(id, readOnly ? undefined : uploadImage);
  const resolveImage = useCallback(
    (source: string, signal: AbortSignal) => resolveDocumentAsset(source, signal, readAsset),
    [readAsset],
  );
  const sourceValue = payload?.value;
  const value = useMemo(() => readDocument(sourceValue), [sourceValue]);

  const paper = canvasDocumentPaper(object.fill ?? blankPaper);
  if (!value) {
    return (
      <DocumentContentUnavailable
        title={object.label}
        paper={paper}
        focusedReading={focusedReading}
      />
    );
  }

  const source = nativeSourceRequest?.source;
  const blockId = source?.elementId === id ? source?.blockId : undefined;
  const nativeBlockRequest =
    blockId && nativeSourceRequest
      ? { id: blockId, sequence: nativeSourceRequest.sequence }
      : undefined;

  function operation(draft: DocumentCommit) {
    return { name: 'document.commit', expectedVersion: draft.expectedVersion, value: draft };
  }

  async function handleCommit(draft: DocumentCommit): Promise<DocumentCommitResult> {
    const receipt = await request(operation(draft));

    if (!receipt.ok) {
      return { ok: false, message: receipt.message, current: readDocument(receipt.current?.value) };
    }

    const confirmed = readDocument(receipt.payload.value);

    return confirmed
      ? { ok: true, value: confirmed }
      : { ok: false, message: '文档保存回执缺少有效正文。' };
  }

  function handleActivity({ mode, dirty, saving, composing }: DocumentActivity) {
    const busy = dirty || saving || composing;
    onRetentionChange?.(busy || mode !== 'inline');
    onEditingChange?.(mode === 'edit' && !readOnly);
  }

  async function handleExport(
    format: DocumentExportFormat,
    draft: DocumentDraft,
    signal: AbortSignal,
  ) {
    const file = await exportDocumentFile(format, draft, {
      paper: canvasDocumentPaper(object.fill),
      readAsset,
      signal,
    });

    if (!signal.aborted) {
      downloadFile?.(file);
    }
  }

  function handleAnnotate({ blockIds, quote, u, v }: DocumentNoteSource) {
    onAnnotateContent?.({ target: { kind: 'document', blockIds }, excerpt: quote, u, v });
  }

  return (
    <DocumentObject
      value={value}
      paper={paper}
      interactive={interactive}
      readOnly={readOnly}
      editRequest={editRequest}
      focusedReading={focusedReading}
      annotationActive={annotationActive}
      nativeBlockRequest={nativeBlockRequest}
      expandControl={{ label: '展开文档', title: '展开阅读与编辑' }}
      locked={locked}
      onOpenPresentation={onOpenPresentation}
      onClosePresentation={onClosePresentation}
      onCommit={handleCommit}
      onDraftChange={onDraftChange && ((draft) => onDraftChange(draft && operation(draft)))}
      onExport={downloadFile ? handleExport : undefined}
      onAnnotate={onAnnotateContent ? handleAnnotate : undefined}
      resolveImage={readAsset ? resolveImage : undefined}
      uploadImage={upload}
      onActivity={handleActivity}
    />
  );
}

const MemoizedDocumentCanvasSession = memo(DocumentCanvasSession);

function DocumentCanvasView({ geometry, zoom, ...props }: CanvasObjectViewProps) {
  const [retained, setRetained] = useState(false);
  const { onRetentionChange } = props;
  const handleRetention = useCallback(
    (active: boolean) => {
      setRetained(active);
      onRetentionChange?.(active);
    },
    [onRetentionChange],
  );

  if (props.id === undefined && !props.payload) {
    return (
      <div
        className="studio-document-placement-preview"
        style={{ fontSize: Math.max(14, 11 / zoom) }}
        aria-hidden="true"
      >
        {documentIcons.read}
        {props.object.label}
      </div>
    );
  }

  const canvas = { width: geometry.width, height: geometry.height, zoom };
  const inactiveOutline =
    !retained &&
    !props.interactive &&
    !props.annotationActive &&
    props.editRequest === undefined &&
    documentLayout(canvas) === 'outline';

  return (
    <DocumentCanvasAppearance canvas={canvas}>
      <MemoizedDocumentCanvasSession
        {...props}
        readOnly={props.readOnly || inactiveOutline}
        onRetentionChange={handleRetention}
      />
    </DocumentCanvasAppearance>
  );
}

export const documentExtension = {
  kind: 'document',
  isPassiveContentVisible: ({ geometry, zoom }) =>
    documentLayout({ width: geometry.width, height: geometry.height, zoom }) !== 'outline',
  capabilities: {
    content: 'native',
    rendersMultiSelection: false,
    move: true,
    resize: true,
    rotate: false,
    connect: true,
    managesAnnotationEditing: true,
  },
  placement: {
    kind: 'document',
    label: '文档',
    width: 680,
    height: 560,
    fill: blankPaper,
  },
  View: DocumentCanvasView,
} satisfies CanvasObjectExtension;
