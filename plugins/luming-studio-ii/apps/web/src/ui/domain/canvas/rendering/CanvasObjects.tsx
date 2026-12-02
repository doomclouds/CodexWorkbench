import { memo, useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';

import { builtInFrame, CanvasObjectContent } from '../adapters/index.js';
import { hasEmbedCaption, type EmbedCaptionPlacement } from '../adapters/caption-metrics.js';
import type { ResolvedConnection } from '../connectors/geometry.js';
import type {
  CanvasObjectCapabilities,
  CanvasGeometry,
  CanvasObjectDraft,
  CanvasObjectExtension,
  CanvasObjectNavigation,
  CanvasObjectPayload,
  CanvasObjectViewProps,
  CanvasObjectRegistry,
  CanvasProps,
} from '../contracts.js';
import type { ProjectedCanvasObject } from '../scene/index.js';
import { CanvasRegisteredBody } from './CanvasRegisteredBody.js';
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
  objects: readonly ProjectedCanvasObject[];
  movePreview: CanvasObjectStore<ProjectedCanvasObject>;
  registry: CanvasObjectRegistry;
  selection: readonly string[];
  canEdit: boolean;
  contentById?: ReadonlyMap<string, ReactNode>;
  payloads: CanvasObjectStore<CanvasObjectPayload>;
  paintedPayloads?: CanvasProps['payloadById'];
  projectedMove?: ReadonlyMap<string, ProjectedCanvasObject>;
  nativeGeometryScene?: boolean;
  drafts?: readonly CanvasDraftView[];
  zoom?: number;
  sectionCaptionWidths?: ReadonlyMap<string, number>;
  embedCaptionPlacements?: ReadonlyMap<string, EmbedCaptionPlacement>;
  activeZoom: CanvasObjectStore<number>;
  activeZoomIds: ReadonlySet<string>;
  activeEmbedId?: string;
  editRequest?: { readonly id: string; readonly sequence: number };
  formatObjectRequest?: CanvasProps['formatObjectRequest'];
  viewing?: boolean;
  presentationIds?: ReadonlySet<string>;
  backgroundZoom?: number;
  focusObjectId?: string;
  expandedObjectId?: string;
  canEditExpandedObject?: boolean;
  downloadFile?: CanvasProps['downloadFile'];
  onOpenNativeSource?: CanvasProps['onOpenNativeSource'];
  nativeSourceLabel?: CanvasProps['nativeSourceLabel'];
  nativeSourceRequest?: CanvasProps['nativeSourceRequest'];
  annotationActive?: CanvasProps['annotationActive'];
  hasContentEditPermission?: CanvasProps['hasContentEditPermission'];
  onAnnotateContent?: CanvasProps['onAnnotateContent'];
  contentTracking?: CanvasProps['contentTracking'];
  isLocked?: (id: string) => boolean;
  canWriteObject?: CanvasProps['canWriteObject'];
  onObjectIntent?: CanvasProps['onObjectIntent'];
  onOpenPresentation?: CanvasProps['onOpenPresentation'];
  onClosePresentation?: CanvasProps['onClosePresentation'];
  onObjectNavigation?: (id: string, event: CanvasObjectNavigation) => void;
  onObjectRetentionChange?: (id: string, retain: boolean) => void;
  onObjectEditingChange?: CanvasProps['onObjectEditingChange'];
}

interface CanvasRenderedObjectProps {
  object: CanvasObjectDraft;
  id?: string;
  geometry: CanvasGeometry;
  content?: ReactNode;
  payload?: CanvasObjectPayload;
  connectorRoute?: ResolvedConnection;
  extension?: CanvasObjectExtension;
  frame?: ReturnType<typeof builtInFrame>;
  hidden?: boolean;
  selected?: boolean;
  singleSelected?: boolean;
  sectionCaptionWidth?: number;
  embedCaption?: EmbedCaptionPlacement;
  keepPassiveContent?: boolean;
  embedActive?: boolean;
  canEdit?: boolean;
  canEditContent?: boolean;
  locked?: boolean;
  editRequest?: number;
  formatRequest?: CanvasObjectViewProps['formatRequest'];
  viewing?: boolean;
  focusedReading?: boolean;
  expanded?: boolean;
  downloadFile?: CanvasObjectsProps['downloadFile'];
  onOpenNativeSource?: CanvasObjectsProps['onOpenNativeSource'];
  nativeSourceLabel?: CanvasObjectsProps['nativeSourceLabel'];
  nativeSourceRequest?: CanvasObjectsProps['nativeSourceRequest'];
  annotationActive?: CanvasObjectsProps['annotationActive'];
  onAnnotateContent?: CanvasObjectsProps['onAnnotateContent'];
  contentTracking?: CanvasObjectViewProps['contentTracking'];
  onObjectIntent?: CanvasObjectsProps['onObjectIntent'];
  onOpenPresentation?: CanvasObjectsProps['onOpenPresentation'];
  onClosePresentation?: CanvasObjectsProps['onClosePresentation'];
  onObjectNavigation?: CanvasObjectsProps['onObjectNavigation'];
  onObjectRetentionChange?: CanvasObjectsProps['onObjectRetentionChange'];
  onObjectEditingChange?: CanvasObjectsProps['onObjectEditingChange'];
  zoom: number;
}

const emptyContentTracking: NonNullable<CanvasProps['contentTracking']> = new Map();
const minimumRasterZoomQuality = 0.25;

const RasterHitTarget = memo(
  ({ entry, locked }: { entry: ProjectedCanvasObject; locked: boolean }) => {
    const { object, geometry } = entry;

    return (
      <div
        className={'studio-ui-canvas-raster-hit studio-ui-canvas-object--' + object.kind}
        data-canvas-object={object.id}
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
);

function renderProjectedObjects({
  objects,
  rasterBatches,
  renderObject,
  zoom,
  disableRaster,
  isLocked,
}: {
  objects: readonly ProjectedCanvasObject[];
  rasterBatches: ReadonlyMap<number, readonly ProjectedCanvasObject[]>;
  renderObject: (entry: ProjectedCanvasObject) => ReactNode;
  zoom: number;
  disableRaster: () => void;
  isLocked?: CanvasObjectsProps['isLocked'];
}) {
  const projected: ReactNode[] = [];
  for (let index = 0; index < objects.length; index++) {
    const entry = objects[index];
    const batch = rasterBatches.get(index);
    if (batch && entry) {
      const rasterZoom =
        entry.object.kind === 'shape' ? Math.max(minimumRasterZoomQuality, zoom) : zoom;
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
  const fill = object.fill?.toLowerCase();
  const pinnedNote = object.kind === 'note' && fill === '#f9e56f';
  const native = object.kind === 'document' || object.kind === 'todo';
  const omitIdentity =
    (native || object.kind === 'section' || object.kind === 'html') && rotation === 0;
  const style: CanvasObjectStyle = {
    left: x,
    top: y,
    width,
    height,
    transform: omitIdentity ? undefined : `rotate(${rotation}deg)`,
    color: pinnedNote ? 'light-dark(#0b0b0b, #efefef)' : undefined,
    '--studio-ui-canvas-object-fill': pinnedNote ? 'light-dark(#f9e56f, #f5d515)' : object.fill,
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
  kind: CanvasObjectDraft['kind'],
  geometry: CanvasGeometry,
  zoom: number,
  singleSelected: boolean,
) {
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

function bodyInteractionMode(
  mode: CanvasObjectCapabilities['content'],
  extension: CanvasObjectExtension | undefined,
) {
  return extension?.staticEmbed ? 'passive' : mode;
}

function bodyInteraction(
  mode: CanvasObjectCapabilities['content'],
  draft: boolean,
  embedActive: boolean,
  nativeActive: boolean,
) {
  const embedded = mode === 'embedded';
  const interactive = !draft && (embedded ? embedActive : mode === 'native' && nativeActive);
  const blockedEmbed = embedded && !interactive;

  return { interactive, blockedEmbed, inert: draft || blockedEmbed };
}

const ownedFrameKinds = new Set<CanvasObjectDraft['kind']>([
  'document',
  'todo',
  'table',
  'link',
  'image',
  'video',
  'html',
  'diagram',
  'chart',
]);

function usesOwnedFrame(kind: CanvasObjectDraft['kind'], view: CanvasObjectExtension['View']) {
  return Boolean(view) && ownedFrameKinds.has(kind);
}

function managesAnnotationEditing(extension: CanvasObjectExtension | undefined, enabled: boolean) {
  return enabled && extension?.capabilities.managesAnnotationEditing === true;
}

function hasEditCaption(
  kind: CanvasObjectDraft['kind'],
  extension: CanvasObjectExtension | undefined,
  selected: boolean,
) {
  const caption = extension?.capabilities.content === 'embedded' || (kind === 'video' && selected);

  return caption && usesOwnedFrame(kind, extension?.View);
}

function editAccess(
  extension: CanvasObjectExtension | undefined,
  active: boolean,
  expanded: boolean,
  allowAnnotation: boolean,
  access: Pick<CanvasObjectsProps, 'canEdit' | 'canEditExpandedObject'>,
) {
  const editable = access.canEdit || Boolean(expanded && access.canEditExpandedObject);
  const annotation = managesAnnotationEditing(extension, allowAnnotation);
  const scoped = extension?.capabilities.editOnlyWhenSelected;
  const canEdit = editable && (!scoped || active);

  return { editable, canEditContent: Boolean(extension?.View && (canEdit || annotation)) };
}

function passiveBody(
  extension: CanvasObjectExtension | undefined,
  active: boolean,
  view: Pick<CanvasObjectViewProps, 'object' | 'geometry' | 'payload' | 'zoom'>,
  body: ReactNode,
) {
  if (active || extension?.capabilities.content !== 'passive') {
    return body;
  }

  return extension.isPassiveContentVisible?.(view) === false ? false : body;
}

function hoverTitle(
  object: CanvasObjectDraft,
  id: string | undefined,
  focusedReading: boolean | undefined,
) {
  const available = id !== undefined && !focusedReading;
  const { kind, label } = object;
  const hasTitle = hasEmbedCaption(kind) || kind === 'document' || kind === 'todo';

  return available && hasTitle ? label : undefined;
}

const CanvasObjectView = memo(
  ({
    object,
    id,
    geometry,
    content,
    payload,
    connectorRoute,
    extension,
    frame,
    hidden,
    selected = false,
    singleSelected,
    sectionCaptionWidth,
    embedCaption,
    keepPassiveContent,
    embedActive = false,
    canEdit = false,
    canEditContent,
    locked,
    editRequest,
    formatRequest,
    viewing,
    focusedReading,
    expanded,
    downloadFile,
    onOpenNativeSource,
    nativeSourceLabel,
    nativeSourceRequest,
    annotationActive,
    onAnnotateContent,
    contentTracking,
    onObjectIntent,
    onOpenPresentation,
    onClosePresentation,
    onObjectNavigation,
    onObjectRetentionChange,
    onObjectEditingChange,
    zoom,
  }: CanvasRenderedObjectProps) => {
    const draft = id === undefined;
    const transparent = object.kind === 'section' && object.transparent;
    const mode = extension ? extension.capabilities.content : 'passive';
    const bodyMode = bodyInteractionMode(mode, extension);
    const View = extension?.View;
    const root = useRef<HTMLDivElement>(null);
    const { embedded, revealing } = useContentTracking(root, {
      contentTracking,
      mode: bodyMode,
      geometry,
      zoom,
      focusedReading,
    });
    const bodySelected = [singleSelected, focusedReading, expanded, revealing].some(Boolean);
    const activeContent = [
      keepPassiveContent,
      bodySelected,
      editRequest !== undefined,
      formatRequest,
      contentTracking,
      content != null,
    ].some(Boolean);
    const nativeActive = !View || nativeBodyActive(object.kind, geometry, zoom, bodySelected);
    const { interactive, blockedEmbed, inert } = bodyInteraction(
      bodyMode,
      draft,
      embedActive,
      nativeActive,
    );
    const readOnly = !canEditContent || !onObjectIntent;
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
        readOnly={readOnly}
        locked={locked}
        editRequest={editRequest}
        formatRequest={readOnly ? undefined : formatRequest}
        viewing={viewing}
        focusedReading={focusedReading}
        expanded={expanded}
        downloadFile={downloadFile}
        onOpenNativeSource={onOpenNativeSource}
        nativeSourceLabel={nativeSourceLabel}
        nativeSourceRequest={nativeSourceRequest}
        annotationActive={annotationActive}
        onAnnotateContent={onAnnotateContent}
        contentTracking={embedded}
        onOpenPresentation={onOpenPresentation}
        onClosePresentation={onClosePresentation}
        onObjectIntent={blockedEmbed ? undefined : onObjectIntent}
        onObjectNavigation={interactive ? onObjectNavigation : undefined}
        onObjectRetentionChange={onObjectRetentionChange}
        onObjectEditingChange={onObjectEditingChange}
      />
    ) : (
      content
    );

    return (
      <div
        ref={root}
        className={'studio-ui-canvas-object studio-ui-canvas-object--' + object.kind}
        data-canvas-object={id}
        data-canvas-draft={draft ? '' : undefined}
        data-canvas-transparent={transparent ? '' : undefined}
        data-canvas-locked={locked ? '' : undefined}
        data-canvas-focused-reading={focusedAttribute}
        data-canvas-controls={focusedAttribute}
        hidden={hidden}
        inert={hidden}
        aria-hidden={draft || undefined}
        title={hoverTitle(object, id, focusedReading)}
        style={objectStyle(object, geometry, focusedReading)}
      >
        <CanvasObjectContent
          object={object}
          geometry={geometry}
          zoom={zoom}
          content={passiveBody(extension, activeContent, { object, geometry, payload, zoom }, body)}
          connectorRoute={connectorRoute}
          interactive={interactive}
          inert={inert}
          ownsFrame={ownsFrame}
          canEdit={canEdit}
          locked={locked === true}
          selected={selected}
          sectionCaptionWidth={sectionCaptionWidth}
          embedCaption={embedCaption}
          mode={mode}
          Frame={frame?.Frame}
        />
      </div>
    );
  },
);

function useObjectSnapshot<Value>(store: CanvasObjectStore<Value>, id: string) {
  const subscribe = useCallback((notify: () => void) => store.subscribe(id, notify), [id, store]);
  const read = useCallback(() => store.read(id), [id, store]);

  return useSyncExternalStore(subscribe, read, read);
}

const SubscribedCanvasObject = memo(
  ({
    id,
    movePreview,
    payloads,
    activeZoom,
    ...props
  }: CanvasRenderedObjectProps & {
    id: string;
    movePreview: CanvasObjectsProps['movePreview'];
    payloads: CanvasObjectsProps['payloads'];
    activeZoom: CanvasObjectsProps['activeZoom'];
  }) => {
    const preview = useObjectSnapshot(movePreview, id);
    const payload = useObjectSnapshot(payloads, id);
    const exactZoom = useObjectSnapshot(activeZoom, id);
    const { object, extension, selected } = props;
    const caption = hasEditCaption(object.kind, extension, selected === true);

    return (
      <CanvasObjectView
        {...props}
        id={id}
        payload={payload}
        zoom={objectZoom(
          props.frame,
          extension,
          props.hidden ? props.zoom : (exactZoom ?? props.zoom),
        )}
        canEdit={props.canEdit && caption}
        object={preview?.object ?? props.object}
        geometry={preview?.geometry ?? props.geometry}
        connectorRoute={preview ? preview.connectorRoute : props.connectorRoute}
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

function objectPresentation(
  id: string,
  {
    presentationIds,
    backgroundZoom,
    zoom = 1,
    viewing,
    activeEmbedId,
    annotateEmbeds,
  }: Pick<
    CanvasObjectsProps,
    'presentationIds' | 'backgroundZoom' | 'zoom' | 'viewing' | 'activeEmbedId'
  > & {
    annotateEmbeds: boolean;
  },
) {
  const hidden = presentationIds?.has(id) === false;

  return {
    hidden,
    viewing: Boolean(viewing && !hidden),
    embedActive: !hidden && (viewing || id === activeEmbedId || annotateEmbeds),
    zoom: hidden ? (backgroundZoom ?? zoom) : zoom,
  };
}

function canCloseObjectPresentation(
  expanded: boolean,
  focused: boolean,
  viewing: boolean,
  extension: CanvasObjectExtension | undefined,
) {
  return expanded || focused || (viewing && extension?.capabilities.content === 'embedded');
}

export const CanvasObjects = memo(
  ({
    objects,
    movePreview,
    registry,
    selection,
    canEdit,
    contentById,
    payloads,
    paintedPayloads,
    projectedMove,
    nativeGeometryScene,
    drafts,
    zoom = 1,
    sectionCaptionWidths,
    embedCaptionPlacements,
    activeZoom,
    activeZoomIds,
    activeEmbedId,
    editRequest,
    formatObjectRequest,
    viewing,
    presentationIds,
    backgroundZoom,
    focusObjectId,
    expandedObjectId,
    canEditExpandedObject,
    downloadFile,
    onOpenNativeSource,
    nativeSourceLabel,
    nativeSourceRequest,
    annotationActive,
    onAnnotateContent,
    hasContentEditPermission,
    contentTracking = emptyContentTracking,
    isLocked,
    canWriteObject = () => true,
    onObjectIntent,
    onOpenPresentation,
    onClosePresentation,
    onObjectNavigation,
    onObjectRetentionChange,
    onObjectEditingChange,
  }: CanvasObjectsProps) => {
    const [rasterAvailable, setRasterAvailable] = useState(true);
    const disableRaster = useCallback(() => setRasterAvailable(false), []);
    const selectedIds = useMemo(() => new Set(selection), [selection]);
    const standardView = !viewing && !annotationActive;
    const rasterEnabled = rasterAvailable && Boolean(nativeGeometryScene) && standardView;
    const editId = editRequest?.id;
    const nativeSourceId = nativeSourceRequest?.source.elementId;
    const rasterBatches = useMemo(
      () =>
        planRasterBatches({
          enabled: rasterEnabled,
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
    const annotateEmbeds = Boolean(annotationActive && onAnnotateContent);
    const presentation = {
      presentationIds,
      backgroundZoom,
      zoom,
      viewing,
      activeEmbedId,
      annotateEmbeds,
    };
    const editPermissions = { canEdit, canEditExpandedObject };
    const allowManagedAnnotation = Boolean(annotationActive && hasContentEditPermission);
    const single = selection.length === 1;
    const formatRequest =
      selection.length === 1 && selectedIds.has(formatObjectRequest?.id ?? '')
        ? formatObjectRequest
        : undefined;
    const renderObject = ({ object, geometry, connectorRoute }: ProjectedCanvasObject) => {
      const { id, kind, locked } = object;
      const extension = registry.get(kind);
      const frame = builtInFrame(kind);
      const objectView = objectPresentation(id, presentation);
      const expanded = id === expandedObjectId;
      const focused = id === focusObjectId;
      const selected = selectedIds.has(id);
      const singleSelected = single && selected;
      const activeLabel = [selected, expanded, focused, activeZoomIds.has(id)].some(Boolean);
      const { editable, canEditContent } = editAccess(
        extension,
        activeLabel,
        expanded,
        allowManagedAnnotation,
        editPermissions,
      );
      const nativeSource =
        nativeSourceRequest?.source.elementId === id ? nativeSourceRequest : undefined;

      return (
        <SubscribedCanvasObject
          key={'object-' + id}
          object={object}
          id={id}
          movePreview={movePreview}
          content={contentById?.get(id)}
          payloads={payloads}
          activeZoom={activeZoom}
          geometry={geometry}
          connectorRoute={connectorRoute}
          extension={extension}
          frame={frame}
          {...objectView}
          selected={selected}
          singleSelected={singleSelected}
          sectionCaptionWidth={sectionCaptionWidths?.get(id)}
          embedCaption={viewing ? undefined : embedCaptionPlacements?.get(id)}
          keepPassiveContent={extension?.isPassiveContentVisible ? activeLabel : undefined}
          focusedReading={focused}
          expanded={expanded}
          canEdit={editable}
          canEditContent={canEditContent}
          locked={locked || isLocked?.(id)}
          editRequest={editRequest?.id === id ? editRequest.sequence : undefined}
          formatRequest={allowedFormatRequest(formatRequest, id, extension)}
          downloadFile={downloadFile}
          onOpenNativeSource={onOpenNativeSource}
          nativeSourceLabel={nativeSourceLabel}
          nativeSourceRequest={nativeSource}
          annotationActive={annotationActive}
          onAnnotateContent={viewing && !focused ? undefined : onAnnotateContent}
          contentTracking={contentTracking.get(id)}
          onObjectIntent={canWriteObject(kind) ? onObjectIntent : undefined}
          onOpenPresentation={onOpenPresentation}
          onClosePresentation={
            canCloseObjectPresentation(expanded, focused, objectView.viewing, extension)
              ? onClosePresentation
              : undefined
          }
          onObjectNavigation={onObjectNavigation}
          onObjectRetentionChange={onObjectRetentionChange}
          onObjectEditingChange={onObjectEditingChange}
        />
      );
    };
    const projected = renderProjectedObjects({
      objects,
      rasterBatches,
      renderObject,
      zoom,
      disableRaster,
      isLocked,
    });
    const previews = drafts?.map(({ key, object, connectorRoute }) => {
      const extension = registry.get(object.kind);
      const frame = builtInFrame(object.kind);

      return (
        <CanvasObjectView
          key={key}
          object={object}
          geometry={connectorRoute?.geometry ?? object.geometry}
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
  },
);
