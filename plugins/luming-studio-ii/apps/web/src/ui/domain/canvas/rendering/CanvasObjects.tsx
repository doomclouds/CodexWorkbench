import {
  createContext,
  memo,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import { builtInFrame, CanvasObjectContent } from '../adapters/index.js';
import type { SectionCaptionLayout } from '../adapters/caption-metrics.js';
import { hasDefaultShapeOutline } from '../adapters/shape-outline-style.js';
import type { ResolvedConnection } from '../connectors/geometry.js';
import type {
  CanvasContentTracking,
  CanvasGeometry,
  CanvasObject,
  CanvasObjectDraft,
  CanvasObjectExtension,
  CanvasObjectRegistry,
  CanvasProps,
} from '../contracts.js';
import type { ProjectedCanvasObject } from '../scene/index.js';
import { BoardEditing, CanvasRegisteredBody, useEditPermission } from './CanvasRegisteredBody.js';
import { RasterGeometryBatch } from './RasterGeometryBatch.js';
import type { CanvasObjectStore } from './object-store.js';
import { useContentTracking } from './native-content-locations.js';
import { planRasterBatches } from './raster-batches.js';
import './CanvasObjects.css';

interface CanvasDraftView {
  readonly key: string;
  readonly object: CanvasObjectDraft;
  readonly connectorRoute?: ResolvedConnection;
}

interface CanvasObjectsProps {
  downloadFile?: CanvasProps['downloadFile'];
  onOpenNativeSource?: CanvasProps['onOpenNativeSource'];
  nativeSourceLabel?: CanvasProps['nativeSourceLabel'];
  nativeSourceRequest?: CanvasProps['nativeSourceRequest'];
  annotationActive?: CanvasProps['annotationActive'];
  onAnnotateContent?: CanvasProps['onAnnotateContent'];
  onObjectIntent?: CanvasProps['onObjectIntent'];
  onOpenPresentation?: CanvasProps['onOpenPresentation'];
  onClosePresentation?: CanvasProps['onClosePresentation'];
  onObjectRetentionChange?: (id: string, retain: boolean) => void;
  onObjectEditingChange?: CanvasProps['onObjectEditingChange'];
  objects: readonly ProjectedCanvasObject[];
  bodyZooms?: ReadonlyMap<string, number>;
  concealedLabels?: ReadonlySet<string>;
  store: CanvasObjectStore;
  registry: CanvasObjectRegistry;
  selection: readonly string[];
  contentById?: ReadonlyMap<string, ReactNode>;
  paintedPayloads?: CanvasProps['payloadById'];
  projectedMove?: ReadonlyMap<string, ProjectedCanvasObject>;
  rasterEnabled: boolean;
  drafts?: readonly CanvasDraftView[];
  zoom?: number;
  sectionCaptions?: ReadonlyMap<string, SectionCaptionLayout>;
  activeZoomIds: ReadonlySet<string>;
  editRequest?: { readonly id: string; readonly sequence: number };
  formatObjectRequest?: CanvasProps['formatObjectRequest'];
  viewing?: boolean;
  presentationIds?: ReadonlySet<string>;
  backgroundZoom?: number;
  focusObjectId?: string;
  expandedObjectId?: string;
  canEditExpandedObject?: boolean;
  hasContentEditPermission?: CanvasProps['hasContentEditPermission'];
  contentTracking?: CanvasProps['contentTracking'];
  isLocked?: (id: string) => boolean;
  canWriteObject: NonNullable<CanvasProps['canWriteObject']>;
}

interface CanvasRenderedObjectProps extends Omit<
  ComponentProps<typeof CanvasRegisteredBody>,
  'View' | 'interactive' | 'selected'
> {
  connectorRoute?: ResolvedConnection;
  extension?: CanvasObjectExtension;
  frame?: ReturnType<typeof builtInFrame>;
  hidden?: boolean;
  selected?: boolean;
  singleSelected?: boolean;
  sectionCaption?: SectionCaptionLayout;
  keepPassiveContent?: boolean;
  contentTracking?: CanvasContentTracking;
  canEdit?: boolean | 'board';
}

const emptyContentTracking: NonNullable<CanvasProps['contentTracking']> = new Map();
const DetailZoom = createContext(1);
const minimumRasterZoomQuality = 0.25;

const RasterHitTarget = memo(
  ({ entry, locked }: { entry: ProjectedCanvasObject; locked: boolean }) => {
    const { object, geometry } = entry;

    return (
      <div
        className={'studio-ui-canvas-raster-hit studio-ui-canvas-object--' + object.kind}
        data-canvas-object={object.id}
        title={object.label || undefined}
        data-canvas-locked={locked || undefined}
        style={{
          left: geometry.x,
          top: geometry.y,
          width: geometry.width,
          height: geometry.height,
        }}
      />
    );
  },
);

const RasterHitTargets = memo(
  ({
    entries,
    isLocked,
  }: {
    entries: readonly ProjectedCanvasObject[];
    isLocked?: CanvasObjectsProps['isLocked'];
  }) =>
    entries.map((entry) => {
      const { id, locked } = entry.object;

      return <RasterHitTarget key={id} entry={entry} locked={Boolean(locked || isLocked?.(id))} />;
    }),
  (before, after) =>
    before.isLocked === after.isLocked &&
    before.entries.length === after.entries.length &&
    before.entries.every((entry, index) => entry === after.entries[index]),
);

interface CanvasObjectStyle extends CSSProperties {
  '--studio-ui-canvas-object-fill'?: string;
  '--studio-ui-canvas-object-stroke'?: string;
  '--studio-ui-canvas-object-stroke-width'?: string;
  '--studio-ui-canvas-object-line-style'?: string;
}

function objectStyle(
  object: CanvasObjectDraft,
  { x, y, width, height, rotation }: CanvasGeometry,
  focusedReading?: boolean,
) {
  const native = object.kind === 'document' || object.kind === 'todo';
  const omitIdentity = (native || object.kind === 'section') && rotation === 0;
  const style: CanvasObjectStyle = {
    left: x,
    top: y,
    width,
    height,
    transform: omitIdentity ? undefined : `rotate(${rotation}deg)`,
    '--studio-ui-canvas-object-fill': object.fill,
    '--studio-ui-canvas-object-stroke': object.stroke,
    '--studio-ui-canvas-object-stroke-width':
      object.strokeWidth === undefined ? undefined : `${object.strokeWidth}px`,
    '--studio-ui-canvas-object-line-style': object.dashed ? 'dashed' : undefined,
  };

  return focusedReading
    ? { ...style, left: 0, top: 0, width: '100%', height: '100%', transform: 'none' }
    : style;
}

const minimumVideoControlWidth = 128;
const minimumVideoControlHeight = 72;

function nativeBodyActive(
  { id, object: { kind }, geometry, zoom, extension }: CanvasRenderedObjectProps,
  singleSelected: boolean,
) {
  if (id === undefined || extension?.capabilities.content !== 'native') {
    return false;
  }
  if (!extension.View) {
    return true;
  }
  if (kind === 'document' || kind === 'todo') {
    return singleSelected;
  }
  if (kind === 'video') {
    return (
      geometry.width * zoom >= minimumVideoControlWidth &&
      geometry.height * zoom >= minimumVideoControlHeight
    );
  }

  return true;
}

const ownedFrameKinds = new Set<CanvasObjectDraft['kind']>([
  'document',
  'todo',
  'table',
  'link',
  'image',
  'video',
]);

function usesOwnedFrame(kind: CanvasObjectDraft['kind'], view: CanvasObjectExtension['View']) {
  return Boolean(view) && ownedFrameKinds.has(kind);
}

function editAccess(
  extension: CanvasObjectExtension | undefined,
  active: boolean,
  selected: boolean,
  expanded: boolean,
  access: CanvasObjectsProps,
) {
  const editable = expanded && access.canEditExpandedObject ? true : 'board';
  const annotation =
    access.annotationActive &&
    access.hasContentEditPermission &&
    extension?.capabilities.managesAnnotationEditing === true;
  const scoped = extension?.capabilities.editOnlyWhenSelected;
  const canEdit = (!scoped || active) && editable;
  const onObjectIntent =
    extension && access.canWriteObject(extension.kind) ? access.onObjectIntent : undefined;

  return {
    canMoveVideo: selected && extension?.kind === 'video' && editable,
    canEditContent: Boolean(onObjectIntent && extension?.View) && (annotation || canEdit),
    onObjectIntent,
  } as const;
}

function showObjectBody(props: CanvasRenderedObjectProps, selected: boolean) {
  const { extension, object, geometry, payload, zoom } = props;
  return (
    extension?.capabilities.content !== 'passive' ||
    selected ||
    props.keepPassiveContent ||
    props.editRequest !== undefined ||
    props.formatRequest !== undefined ||
    props.contentTracking !== undefined ||
    props.content != null ||
    extension.isPassiveContentVisible?.({ object, geometry, payload, zoom }) !== false
  );
}

function contentEditAccess(props: CanvasRenderedObjectProps, interactive: boolean) {
  const { extension, canEditContent, object, geometry, zoom, payload } = props;
  if (canEditContent !== 'board' || interactive || props.keepPassiveContent) {
    return canEditContent;
  }

  const editing = props.annotationActive || props.editRequest !== undefined;
  const native =
    extension?.capabilities.content === 'native' && extension.capabilities.managesAnnotationEditing;

  if (editing || !native) {
    return canEditContent;
  }

  return extension.isPassiveContentVisible?.({ object, geometry, zoom, payload }) === false
    ? false
    : canEditContent;
}

function hoverTitle(
  object: CanvasObjectDraft,
  id: string | undefined,
  focusedReading: boolean | undefined,
) {
  const available = id !== undefined && !focusedReading;
  const { kind, label } = object;
  const hasTitle = kind === 'document' || kind === 'todo';

  return available && hasTitle ? label : undefined;
}

const CanvasObjectView = memo((props: CanvasRenderedObjectProps & { concealed?: boolean }) => {
  const {
    id,
    object,
    geometry,
    content,
    payload,
    extension,
    frame,
    hidden,
    selected = false,
    singleSelected,
    canEdit = false,
    locked,
    editRequest,
    formatRequest,
    focusedReading,
    contentTracking,
    onObjectIntent,
    zoom,
  } = props;
  const draft = id === undefined;
  const transparent = object.kind === 'section' && object.transparent;
  const mode = extension ? extension.capabilities.content : 'passive';
  const root = useRef<HTMLDivElement>(null);
  const revealing = useContentTracking(root, {
    contentTracking,
    mode,
    geometry,
    zoom,
    focusedReading,
  });
  const bodySelected = [singleSelected, focusedReading, props.expanded, revealing].some(Boolean);
  const showBody =
    props.concealed === undefined ? showObjectBody(props, bodySelected) : !props.concealed;
  const View = showBody ? extension?.View : undefined;
  const interactive = nativeBodyActive(props, bodySelected);
  const canMove = useEditPermission(canEdit);
  const ownsFrame = !draft && usesOwnedFrame(object.kind, View);
  const focusedAttribute = focusedReading ? '' : undefined;
  const body = View ? (
    <CanvasRegisteredBody
      View={View}
      object={object}
      id={id}
      geometry={geometry}
      zoom={zoom}
      content={content}
      payload={payload}
      selected={selected}
      interactive={interactive}
      canEditContent={contentEditAccess(props, interactive)}
      locked={locked}
      editRequest={editRequest}
      formatRequest={formatRequest}
      viewing={props.viewing}
      focusedReading={focusedReading}
      expanded={props.expanded}
      downloadFile={props.downloadFile}
      onOpenNativeSource={props.onOpenNativeSource}
      nativeSourceLabel={props.nativeSourceLabel}
      nativeSourceRequest={props.nativeSourceRequest}
      annotationActive={props.annotationActive}
      onAnnotateContent={props.onAnnotateContent}
      onOpenPresentation={props.onOpenPresentation}
      onClosePresentation={props.onClosePresentation}
      onObjectIntent={onObjectIntent}
      onObjectRetentionChange={props.onObjectRetentionChange}
      onObjectEditingChange={props.onObjectEditingChange}
    />
  ) : (
    showBody && content
  );

  return (
    <div
      ref={root}
      className={'studio-ui-canvas-object studio-ui-canvas-object--' + object.kind}
      data-canvas-object={id}
      data-canvas-draft={draft ? '' : undefined}
      data-canvas-transparent={transparent ? '' : undefined}
      data-canvas-single-selected={singleSelected}
      data-canvas-locked={locked ? '' : undefined}
      data-canvas-focused-reading={focusedAttribute}
      data-canvas-controls={focusedAttribute}
      hidden={hidden}
      inert={hidden}
      aria-hidden={draft || undefined}
      title={
        !showBody && object.kind === 'shape' ? object.label : hoverTitle(object, id, focusedReading)
      }
      style={objectStyle(object, geometry, focusedReading)}
    >
      <CanvasObjectContent
        object={object}
        geometry={geometry}
        zoom={zoom}
        content={body}
        connectorRoute={props.connectorRoute}
        interactive={interactive}
        inert={draft}
        ownsFrame={ownsFrame}
        canEdit={canMove}
        locked={locked === true}
        selected={selected}
        sectionCaption={props.sectionCaption}
        mode={mode}
        Frame={frame?.Frame}
      />
    </div>
  );
});

const SubscribedCanvasObject = memo(
  ({
    id,
    store,
    concealedLabel,
    ...props
  }: Omit<CanvasRenderedObjectProps, 'zoom'> & {
    zoom?: number;
    id: string;
    object: CanvasObject;
    store: CanvasObjectStore;
    concealedLabel?: boolean;
  }) => {
    const { read, subscribe } = useMemo(
      () => store.forObject(id, props.object),
      [id, store, props.object],
    );
    const { preview, payload, zoom: exactZoom } = useSyncExternalStore(subscribe, read, read);

    const scale = props.hidden ? props.zoom : (exactZoom ?? props.zoom);
    const zoom = objectZoom(props.frame, props.extension, scale ?? use(DetailZoom));
    const view = {
      ...props,
      id,
      payload,
      zoom,
      object: preview?.object ?? props.object,
      geometry: preview?.geometry ?? props.geometry,
      connectorRoute: preview ? preview.connectorRoute : props.connectorRoute,
    };
    const active = Boolean(props.singleSelected || props.focusedReading || props.expanded);
    const concealed = concealedLabel || !showObjectBody(view, active);

    return (
      <CanvasObjectView
        {...view}
        concealed={concealed}
        zoom={concealed && !props.frame?.usesZoom ? 1 : zoom}
      />
    );
  },
);

function objectZoom(
  frame: CanvasRenderedObjectProps['frame'],
  extension: CanvasRenderedObjectProps['extension'],
  zoom: number,
) {
  return frame?.usesZoom || extension?.View ? zoom : 1;
}

function allowedFormatRequest(
  request: CanvasObjectsProps['formatObjectRequest'],
  id: string,
  extension: CanvasRenderedObjectProps['extension'],
) {
  if (request?.id !== id || !extension?.capabilities.inlineFormats?.includes(request.format)) {
    return;
  }

  return request;
}

export function CanvasObjects({ canEdit, ...props }: CanvasObjectsProps & { canEdit: boolean }) {
  const drafts = props.drafts?.length ? props.drafts : undefined;
  const layerNeedsZoom = props.rasterEnabled || drafts || props.viewing;
  const localZoom = !layerNeedsZoom && props.objects.length >= 256;
  return (
    <BoardEditing.Provider value={canEdit}>
      <DetailZoom.Provider value={props.zoom ?? 1}>
        <ObjectLayer
          {...props}
          zoom={localZoom ? undefined : props.zoom}
          drafts={drafts}
          hasContentEditPermission={props.annotationActive && props.hasContentEditPermission}
        />
      </DetailZoom.Provider>
    </BoardEditing.Provider>
  );
}

const ObjectLayer = memo((props: CanvasObjectsProps) => {
  const {
    objects,
    registry,
    selection,
    paintedPayloads,
    projectedMove,
    rasterEnabled,
    zoom = 1,
    activeZoomIds,
    editRequest,
    formatObjectRequest,
    viewing,
    nativeSourceRequest,
    annotationActive,
    onAnnotateContent,
    contentTracking = emptyContentTracking,
    isLocked,
    contentById,
  } = props;
  const [rasterAvailable, setRasterAvailable] = useState(true);
  const disableRaster = useCallback(() => setRasterAvailable(false), []);
  const selectedIds = useMemo(() => new Set(selection), [selection]);
  const editId = editRequest?.id;
  const nativeSourceId = nativeSourceRequest?.source.elementId;
  const rasterBatches = useMemo(
    () =>
      planRasterBatches({
        enabled: rasterEnabled && rasterAvailable,
        objects,
        registry,
        zoom,
        selectedIds,
        activeZoomIds,
        projectedMove,
        contentById,
        contentTracking,
        payloads: paintedPayloads,
        editId,
        nativeSourceId,
      }),
    [
      rasterEnabled,
      rasterAvailable,
      objects,
      registry,
      zoom,
      selectedIds,
      activeZoomIds,
      projectedMove,
      contentById,
      contentTracking,
      paintedPayloads,
      editId,
      nativeSourceId,
    ],
  );
  const single = selection.length === 1;
  const formatRequest =
    single && selectedIds.has(formatObjectRequest?.id ?? '') ? formatObjectRequest : undefined;

  function labelConcealed(id: string, activeLabel: boolean) {
    if (!props.concealedLabels?.has(id) || activeLabel || editId === id) {
      return false;
    }

    return !contentTracking.has(id) && !contentById?.has(id);
  }

  function objectPresentation(id: string, activeLabel: boolean) {
    const hidden = props.presentationIds?.has(id) === false;
    const active = activeLabel || selectedIds.has(id) || viewing;
    const retainedZoom = active || annotationActive ? undefined : props.bodyZooms?.get(id);
    const scale = hidden ? (props.backgroundZoom ?? zoom) : (retainedZoom ?? props.zoom);
    const concealedLabel = labelConcealed(id, activeLabel);

    return {
      hidden,
      viewing: Boolean(viewing && !hidden),
      zoom: concealedLabel ? 1 : scale,
      concealedLabel,
    };
  }

  function selectionForView(id: string, extension?: CanvasObjectExtension) {
    if (!selectedIds.has(id)) {
      return false;
    }

    return (
      single ||
      extension?.capabilities.rendersMultiSelection !== false ||
      activeZoomIds.has(id) ||
      editId === id
    );
  }

  const renderObject = ({ object, geometry, connectorRoute }: ProjectedCanvasObject) => {
    const { id, kind, locked } = object;
    const extension = registry.get(kind);
    const frame = builtInFrame(kind);
    const expanded = id === props.expandedObjectId;
    const focused = id === props.focusObjectId;
    const selected = selectionForView(id, extension);
    const singleSelected = single && selected;
    const activeLabel = [selected, expanded, focused, activeZoomIds.has(id)].some(Boolean);
    const presentation = objectPresentation(id, activeLabel);
    const { canMoveVideo, canEditContent, onObjectIntent } = editAccess(
      extension,
      activeLabel,
      selected,
      expanded,
      props,
    );
    const nativeSource =
      nativeSourceRequest?.source.elementId === id ? nativeSourceRequest : undefined;

    return (
      <SubscribedCanvasObject
        key={'object-' + id}
        object={object}
        id={id}
        store={props.store}
        content={contentById?.get(id)}
        geometry={geometry}
        connectorRoute={connectorRoute}
        extension={extension}
        frame={frame}
        hidden={presentation.hidden}
        viewing={presentation.viewing}
        zoom={presentation.zoom}
        concealedLabel={presentation.concealedLabel}
        selected={selected}
        singleSelected={singleSelected || undefined}
        sectionCaption={props.sectionCaptions?.get(id)}
        keepPassiveContent={extension?.isPassiveContentVisible ? activeLabel : undefined}
        focusedReading={focused}
        expanded={expanded}
        canEdit={canMoveVideo}
        canEditContent={canEditContent}
        locked={locked || Boolean(isLocked?.(id))}
        editRequest={editRequest?.id === id ? editRequest.sequence : undefined}
        formatRequest={allowedFormatRequest(formatRequest, id, extension)}
        downloadFile={props.downloadFile}
        onOpenNativeSource={props.onOpenNativeSource}
        nativeSourceLabel={props.nativeSourceLabel}
        nativeSourceRequest={nativeSource}
        annotationActive={annotationActive}
        onAnnotateContent={viewing && !focused ? undefined : onAnnotateContent}
        contentTracking={contentTracking.get(id)}
        onObjectIntent={onObjectIntent}
        onOpenPresentation={props.onOpenPresentation}
        onClosePresentation={expanded || focused ? props.onClosePresentation : undefined}
        onObjectRetentionChange={props.onObjectRetentionChange}
        onObjectEditingChange={props.onObjectEditingChange}
      />
    );
  };
  function renderProjectedObjects() {
    const projected: ReactNode[] = [];
    for (let index = 0; index < objects.length; index++) {
      const entry = objects[index];
      const batch = rasterBatches.get(index);
      if (batch && entry) {
        const rasterZoom =
          entry.object.kind === 'shape' &&
          !batch.some(({ object }) => hasDefaultShapeOutline(object))
            ? Math.max(minimumRasterZoomQuality, zoom)
            : zoom;
        projected.push(
          <RasterGeometryBatch
            key={'raster-' + entry.object.id}
            entries={batch}
            zoom={rasterZoom}
            onUnavailable={disableRaster}
          />,
          <RasterHitTargets key={'hits-' + entry.object.id} entries={batch} isLocked={isLocked} />,
        );
        index += batch.length - 1;
      } else if (entry) {
        projected.push(renderObject(entry));
      }
    }

    return projected;
  }

  const projected = renderProjectedObjects();
  const previews = props.drafts?.map(({ key, object, connectorRoute }) => {
    const extension = registry.get(object.kind);
    const frame = builtInFrame(object.kind);

    return (
      <CanvasObjectView
        key={key}
        object={object}
        geometry={object.geometry}
        connectorRoute={connectorRoute}
        extension={extension}
        frame={frame}
        zoom={objectZoom(frame, extension, zoom)}
      />
    );
  });

  return (
    <>
      {projected}
      {previews}
    </>
  );
});
