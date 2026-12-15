import { useCallback, useEffectEvent, useLayoutEffect, useState } from 'react';
import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import type { ImageCrop, ImageCropPatch, MediaObjectStatus, MediaSize } from './contracts.js';
import { LinkDialog, type LinkDraft } from './LinkDialog.js';
import { LinkObject } from './LinkObject.js';
import { validMediaSize } from './media-geometry.js';
import { MediaObject } from './MediaObject.js';

export interface ImageCanvasValue {
  readonly src?: string;
  readonly href?: string;
  readonly crop?: ImageCrop;
  readonly naturalSize?: MediaSize;
  readonly status?: MediaObjectStatus;
}

export interface VideoCanvasValue {
  readonly src?: string;
  readonly poster?: string;
  readonly status?: MediaObjectStatus;
}

export interface LinkCanvasValue {
  readonly href?: string;
}

const mediaCapabilities = {
  move: true,
  resize: true,
  rotate: true,
  connect: true,
  content: 'native',
} as const;
const minimumControlSize = { width: 128, height: 72 };
const loadingMedia: MediaObjectStatus = { status: 'loading' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function mediaStatus(value: unknown): MediaObjectStatus | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (value.status === 'error') {
    return { status: 'error', message: text(value.message) };
  }
  if (value.status === 'ready' || value.status === 'loading') {
    return { status: value.status };
  }
}

function mediaSize(value: unknown): MediaSize | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const { width, height } = value;
  if (typeof width === 'number' && typeof height === 'number') {
    const size = { width, height };
    return validMediaSize(size) ? size : undefined;
  }
}

function imageCrop(value: unknown): ImageCrop | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const { zoom, x, y } = value;
  if (typeof zoom === 'number' && typeof x === 'number' && typeof y === 'number') {
    return { zoom, x, y };
  }
}

function imageValue(input: unknown): ImageCanvasValue {
  const value = isRecord(input) ? input : {};

  return {
    src: text(value.src),
    href: text(value.href),
    crop: imageCrop(value.crop),
    naturalSize: mediaSize(value.naturalSize),
    status: mediaStatus(value.status),
  };
}

function ImageView({
  object,
  geometry,
  payload,
  interactive,
  readOnly,
  locked,
  zoom,
  expanded,
  focusedReading,
  editRequest,
  request,
  onRetentionChange,
  onEditingChange,
}: CanvasObjectViewProps) {
  const image = imageValue(payload?.value);
  const canReadControls =
    geometry.width * zoom >= minimumControlSize.width &&
    geometry.height * zoom >= minimumControlSize.height;
  const handleCropActivity = useCallback(
    (active: boolean) => {
      onRetentionChange?.(active);
      onEditingChange?.(active && !readOnly);
    },
    [onRetentionChange, onEditingChange, readOnly],
  );

  async function saveCrop(patch: ImageCropPatch) {
    if (!payload) {
      return false;
    }

    const receipt = await request({
      name: 'media.crop',
      expectedVersion: payload.version,
      value: patch,
    });

    if (!receipt.ok) {
      throw new Error(receipt.message);
    }
  }

  return (
    <MediaObject
      kind="image"
      label={object.label}
      width={geometry.width}
      height={geometry.height}
      {...image}
      status={payload ? image.status : loadingMedia}
      interactive={interactive}
      readOnly={readOnly}
      locked={locked}
      editRequest={editRequest}
      showCropControl={false}
      showLinkControl={Boolean(expanded || focusedReading || canReadControls)}
      onCropActivityChange={handleCropActivity}
      onSaveCrop={payload ? saveCrop : undefined}
    />
  );
}

function VideoView({
  object,
  payload,
  interactive,
  expanded,
  focusedReading,
  annotationActive,
}: CanvasObjectViewProps) {
  const value = isRecord(payload?.value) ? payload.value : {};

  return (
    <MediaObject
      kind="video"
      label={object.label}
      src={text(value.src)}
      poster={text(value.poster)}
      status={payload ? mediaStatus(value.status) : loadingMedia}
      interactive={!annotationActive && Boolean(interactive || expanded || focusedReading)}
    />
  );
}

export const imageExtension = {
  kind: 'image',
  capabilities: { ...mediaCapabilities, rendersMultiSelection: false },
  placement: { kind: 'image', label: '图片', width: 360, height: 240 },
  View: ImageView,
} satisfies CanvasObjectExtension;

export const videoExtension = {
  kind: 'video',
  capabilities: mediaCapabilities,
  placement: { kind: 'video', label: '视频', width: 480, height: 270 },
  View: VideoView,
} satisfies CanvasObjectExtension;

interface OpenLink {
  readonly request: number;
  readonly version: number;
  readonly draft: LinkDraft;
}

const minimumTextSize = { width: 32, height: 12, font: 8 };
const defaultLinkFont = 17;

function visibleText({ geometry, zoom, expanded, focusedReading }: CanvasObjectViewProps) {
  const dimensionsFit =
    geometry.width * zoom >= minimumTextSize.width &&
    geometry.height * zoom >= minimumTextSize.height;
  const textFits = dimensionsFit && defaultLinkFont * zoom >= minimumTextSize.font;

  return Boolean(textFits || expanded || focusedReading);
}

function linkAddress(value: unknown) {
  return value && typeof value === 'object' && 'href' in value ? text(value.href) : undefined;
}

function LinkView(props: CanvasObjectViewProps) {
  const { object, payload, interactive, editRequest, readOnly, request, onRetentionChange } = props;
  const href = linkAddress(payload?.value);
  const [handled, setHandled] = useState<number>();
  const [editor, setEditor] = useState<OpenLink>();
  const retain = useEffectEvent((retained: boolean) => onRetentionChange?.(retained));
  const writable = !readOnly;
  const open = editor !== undefined;
  const reportEditing = useEffectEvent(() => {
    props.onEditingChange?.(true);

    return () => props.onEditingChange?.(false);
  });
  useLayoutEffect(() => {
    if (open && writable) {
      return reportEditing();
    }
  }, [open, writable]);

  if (editRequest !== handled) {
    setHandled(editRequest);
    if (writable && payload && editRequest !== undefined) {
      setEditor({
        request: editRequest,
        version: payload.version,
        draft: { title: object.label, href: href ?? '' },
      });
    }
  }

  useLayoutEffect(() => {
    if (open) {
      retain(true);
      return () => retain(false);
    }
  }, [open]);

  function handleClose() {
    setEditor(undefined);
  }

  async function handleSave(draft: LinkDraft) {
    if (!editor || !writable) {
      return false;
    }

    const result = await request({
      name: 'link.commit',
      expectedVersion: editor.version,
      value: draft,
    });

    if (!result.ok) {
      throw new Error(result.message);
    }

    return true;
  }

  return (
    <>
      <LinkObject
        label={object.label}
        paper={object.fill}
        href={href}
        interactive={interactive}
        showDetails={visibleText(props)}
      />
      {editor && (
        <LinkDialog
          key={editor.request}
          initial={editor.draft}
          readOnly={!writable}
          onClose={handleClose}
          onSave={handleSave}
        />
      )}
    </>
  );
}

export const linkExtension = {
  kind: 'link',
  capabilities: mediaCapabilities,
  placement: { kind: 'link', label: '链接', width: 320, height: 94 },
  View: LinkView,
} satisfies CanvasObjectExtension;
