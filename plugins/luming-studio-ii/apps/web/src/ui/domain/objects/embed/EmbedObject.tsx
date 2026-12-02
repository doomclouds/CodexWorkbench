import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type RefObject,
} from 'react';
import { Disclosure, OperationNotice } from '../../../base/index.js';
import type { EmbedJson as Json, EmbedObjectProps, EmbedObjectValue } from './contracts.js';
import { requestFrameAdmission } from './frame-admission.js';
import {
  attachEmbedFrame,
  authoritativeState,
  frameSource,
  permissionChanged,
} from './frame-session.js';
import type { FrameSession, FrameSource, SaveView } from './frame-session.js';
import { EmbedSourceEditor } from './EmbedSourceEditor.js';
import { embedOverviewPreview } from './overview-preview.js';
import type { EmbedPreview } from './overview-preview.js';
import { SvgBitmapPreview } from './SvgBitmapPreview.js';
import './EmbedObject.css';

function useFrameSaveView(element: EmbedObjectValue, writable: boolean) {
  const [trackedSource, setTrackedSource] = useState(() => ({
    source: frameSource(element),
    explicitRevision: element.sourceRevision,
  }));
  const { source, explicitRevision } = trackedSource;
  const [saveView, setSaveView] = useState<SaveView | null>(null);
  const [previousWritable, setPreviousWritable] = useState(writable);
  const activeSave = saveView?.source === source ? saveView : null;
  const contentChanged = source.regionId !== element.id || source.html !== element.html;
  const sourceInputsChanged =
    contentChanged || !Object.is(explicitRevision, element.sourceRevision);
  const nextSource = sourceInputsChanged ? frameSource(element) : source;
  const sourceChanged =
    contentChanged || !Object.is(source.sourceRevision, nextSource.sourceRevision);

  if (sourceInputsChanged) {
    setTrackedSource({
      source: sourceChanged ? nextSource : source,
      explicitRevision: element.sourceRevision,
    });

    if (sourceChanged) {
      setSaveView(null);
    }
  }
  if (previousWritable !== writable) {
    setPreviousWritable(writable);
    if (!writable && !sourceChanged && activeSave) {
      setSaveView({ ...activeSave, error: permissionChanged });
    }
  }
  return { source, activeSave, setSaveView };
}

export function EmbedObject(props: EmbedObjectProps) {
  const { kind, value } = props;
  if (kind !== 'html' && typeof value.html !== 'string') {
    return <div className="studio-ui-embed__label">{value.title || defaultTitle[kind]}</div>;
  }

  return <EmbedHtmlBody {...props} />;
}

function useAnnotationHandoff(
  source: FrameSource,
  annotation: boolean,
  interactive: boolean | undefined,
) {
  const [readyFor, setReadyFor] = useState<FrameSource>();
  const pending = annotation && readyFor !== source;
  const needsInput = annotation || interactive;
  const receivesInput = needsInput && !pending;
  const acknowledge = useCallback(
    (ready: boolean) => setReadyFor(ready ? source : undefined),
    [source],
  );
  function handleAnnotationPointer(event: PointerEvent<HTMLDivElement>) {
    if (pending && event.button === 0 && !event.shiftKey) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
  }

  return { needsInput, receivesInput, acknowledge, handleAnnotationPointer };
}

function useLiveFrame(
  host: RefObject<HTMLDivElement | null>,
  source: FrameSource,
  requested: boolean,
  immediate: boolean,
) {
  const [admitted, setAdmitted] = useState(false);
  if (!requested && admitted) {
    setAdmitted(false);
  } else if (requested && immediate && !admitted) {
    setAdmitted(true);
  }

  const pending = requested && !immediate && !admitted;
  useLayoutEffect(() => {
    if (!pending) {
      return;
    }

    const element = host.current;
    return element ? requestFrameAdmission(element, () => setAdmitted(true)) : undefined;
  }, [host, pending, source]);

  return requested && (immediate || admitted);
}

interface RenderedPreview {
  readonly source: FrameSource;
  readonly image: EmbedPreview;
}

function useFramePresentation(
  props: EmbedObjectProps,
  host: RefObject<HTMLDivElement | null>,
  source: FrameSource,
  needsFrame: boolean,
  scrolled: boolean,
) {
  const immediate =
    needsFrame || props.overviewSize === undefined || props.initialScroll !== undefined;
  const { image, failImage } = useOverviewImage(props, immediate, scrolled);
  const liveFrame = useLiveFrame(host, source, image === undefined, immediate);
  const [lastPreview, setLastPreview] = useState<RenderedPreview>();
  const currentPreview = lastPreview?.source === source ? lastPreview.image : undefined;
  if (image && image !== currentPreview) {
    setLastPreview({ source, image });
  } else if (lastPreview && currentPreview === undefined) {
    setLastPreview(undefined);
  }

  const displayedPreview = image ?? (immediate ? undefined : currentPreview);
  const onReady = useCallback((readySource: FrameSource) => {
    setLastPreview((previous) => (previous?.source === readySource ? undefined : previous));
  }, []);

  return {
    liveFrame,
    displayedPreview,
    passiveCanvasFrame: !immediate,
    onReady,
    ariaBusy: !liveFrame && displayedPreview === undefined ? true : undefined,
    placeholderCoversFrame: displayedPreview ? true : undefined,
    onPreviewError: () => {
      failImage(displayedPreview?.src);
      setLastPreview(undefined);
    },
  };
}

function frameStyle(
  zoom: number,
  passiveCanvasFrame: boolean,
  receivesInput: boolean | undefined,
): CSSProperties {
  const displayRaster = zoom >= 0.5;
  const rasterZoom = displayRaster ? zoom : 1;
  const keepRasterZoom = !passiveCanvasFrame || rasterZoom !== 1;
  const size = String(rasterZoom * 100) + '%';

  return {
    width: size,
    height: size,
    zoom: keepRasterZoom ? rasterZoom : undefined,
    transform: displayRaster && keepRasterZoom ? 'scale(' + 1 / zoom + ')' : undefined,
    transformOrigin: '0 0',
    pointerEvents: receivesInput ? 'auto' : 'none',
  };
}

function EmbedHtmlBody(props: EmbedObjectProps) {
  const {
    value: element,
    committedState,
    annotation = false,
    interactive,
    zoom = 1,
    preserveScroll = false,
    initialScroll,
    panMode = false,
    onSaveState,
    annotationLocations,
  } = props;
  const label = element.title || defaultTitle[props.kind];
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const session = useRef<FrameSession | null>(null);
  const committedProps = useRef(props);
  const scrollPosition = useRef<{ regionId: string; x: number; y: number } | null>(null);
  const [editingRegion, setEditingRegion] = useState<string>();
  const [scrolledRegion, setScrolledRegion] = useState<string>();
  const writable = Boolean(onSaveState);
  const { source, activeSave, setSaveView } = useFrameSaveView(element, writable);
  const handoff = useAnnotationHandoff(source, annotation, interactive);
  const saved = committedState ?? element;
  const shouldRetain = activeSave !== null || editingRegion === element.id;
  const needsFrame = handoff.needsInput || shouldRetain || props.editRequest !== undefined;
  const presentation = useFramePresentation(
    props,
    host,
    source,
    needsFrame,
    scrolledRegion === element.id,
  );
  const { liveFrame, displayedPreview } = presentation;
  const frameReady = useEffectEvent((readySource: FrameSource) =>
    presentation.onReady(readySource),
  );
  const observeRetention = useEffectEvent((retain: boolean) => props.onRetentionChange?.(retain));

  function handleSourceEditing(editing: boolean) {
    props.onSourceEditingChange?.(editing);
    const id = element.id;
    setEditingRegion((current) => {
      if (editing) {
        return id;
      }

      return current === id ? undefined : current;
    });
  }

  useLayoutEffect(() => {
    if (shouldRetain) {
      observeRetention(true);

      return () => observeRetention(false);
    }
  }, [shouldRetain]);

  useLayoutEffect(() => {
    committedProps.current = props;
  }, [props]);
  useLayoutEffect(() => {
    const iframe = frame.current;
    const view = iframe?.ownerDocument.defaultView;
    if (!iframe || !view) {
      return;
    }

    const frameSession = attachEmbedFrame({
      iframe,
      view,
      source,
      readProps: () => committedProps.current,
      setSaveView,
      scrollPosition,
      onScrollActivity: (scrolled) => setScrolledRegion(scrolled ? source.regionId : undefined),
      onAnnotationReady: handoff.acknowledge,
      onReady: () => {
        iframe.dataset.frameReady = '';
        frameReady(source);
      },
    });
    session.current = frameSession;

    return () => {
      session.current = null;
      delete iframe.dataset.frameReady;
      frameSession.close();
    };
  }, [source, setSaveView, liveFrame, handoff.acknowledge]);

  useLayoutEffect(() => {
    if (!writable) {
      session.current?.pauseSaves();
    }
  }, [source, writable]);
  useEffect(() => {
    if (initialScroll && preserveScroll) {
      session.current?.restoreScroll(initialScroll);
    }
  }, [element.id, initialScroll, preserveScroll]);
  useEffect(() => {
    if (!annotation && !interactive) {
      session.current?.clearInteraction();
    }
  }, [annotation, interactive]);
  useLayoutEffect(() => {
    session.current?.postMode();
  }, [annotation, source, writable, preserveScroll, panMode]);
  useEffect(() => {
    session.current?.postAnnotationLocations();
  }, [source, annotationLocations]);
  useEffect(() => {
    session.current?.postSavedState();
  }, [saved.state, saved.version, source]);

  return (
    <div
      ref={host}
      className="studio-ui-embed"
      data-kind={props.kind}
      data-annotating={annotation || undefined}
      aria-busy={presentation.ariaBusy}
      onPointerDown={handoff.handleAnnotationPointer}
    >
      {displayedPreview?.rasterSize && (
        <SvgBitmapPreview
          key={displayedPreview.src}
          src={displayedPreview.src}
          size={displayedPreview.rasterSize}
          zoom={zoom}
          label={label}
          onError={presentation.onPreviewError}
        />
      )}
      {displayedPreview && !displayedPreview.rasterSize && (
        <img
          className="studio-ui-embed__preview"
          src={displayedPreview.src}
          alt={label}
          draggable={false}
          onError={presentation.onPreviewError}
        />
      )}
      {liveFrame && (
        <iframe
          ref={frame}
          title={label}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
          tabIndex={handoff.receivesInput ? 0 : -1}
          aria-hidden={presentation.placeholderCoversFrame}
          onLoad={() => session.current?.postMode()}
          style={frameStyle(zoom, presentation.passiveCanvasFrame, handoff.receivesInput)}
        />
      )}
      {activeSave && activeSave.error !== null && (
        <EmbedSaveNotice
          message={activeSave.error}
          state={authoritativeState(saved, activeSave.accepted).state}
          saving={activeSave.processing}
          writable={writable}
          onRetry={() => session.current?.retrySave()}
          onAdopt={() => session.current?.adoptSharedState()}
        />
      )}
      <EmbedSourceEditor
        key={element.id}
        value={element}
        interactive={interactive}
        editRequest={props.editRequest}
        useCanvasTools={props.useCanvasTools}
        readHtmlSource={props.readHtmlSource}
        onSave={props.onSaveSource}
        onEditingChange={handleSourceEditing}
      />
    </div>
  );
}

const overviewEnterZoom = 0.23;
const overviewInitialZoom = 0.25;
const overviewExitZoom = 0.27;

function useOverviewImage(props: EmbedObjectProps, needsFrame: boolean, scrolled: boolean) {
  const { width, height } = props.overviewSize ?? {};
  const source = props.value.html;
  const zoom = props.zoom ?? 1;
  const [wasOverview, setWasOverview] = useState(zoom < overviewInitialZoom);
  const withinThreshold = wasOverview ? zoom < overviewExitZoom : zoom <= overviewEnterZoom;
  const canUsePreview = Boolean(props.overviewSize) && !needsFrame && !scrolled;
  const overview = withinThreshold && canUsePreview;
  if (overview !== wasOverview) {
    setWasOverview(overview);
  }

  const [failedImage, setFailedImage] = useState<string>();
  const preview = useMemo(() => {
    if (!canUsePreview || width === undefined || height === undefined) {
      return undefined;
    }

    return embedOverviewPreview(
      source,
      { width, height },
      overview ? 'overview' : 'standalone-svg',
    );
  }, [canUsePreview, height, overview, source, width]);
  const image = preview?.src === failedImage ? undefined : preview;

  return { image, failImage: setFailedImage };
}

const defaultTitle = {
  html: 'HTML 图解',
  diagram: '图解',
  chart: '图表',
};

interface EmbedSaveNoticeProps {
  message: string;
  state: Json;
  saving: boolean;
  writable: boolean;
  onRetry: () => void;
  onAdopt: () => void;
}

function EmbedSaveNotice({
  message,
  state,
  saving,
  writable,
  onRetry,
  onAdopt,
}: EmbedSaveNoticeProps) {
  const id = useId();
  const [details, setDetails] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) {
    return null;
  }

  return (
    <div className="studio-ui-embed__notice">
      <OperationNotice
        id={id}
        level="error"
        message={message + ' 本地交互修改已保留。'}
        dismissible
        dismissLabel="关闭 HTML 保存通知"
        onDismiss={() => setDismissed(true)}
        actions={[
          { id: 'retry', label: '重试保存', disabled: !writable || saving, onActivate: onRetry },
          { id: 'adopt', label: '使用共享状态', disabled: saving, onActivate: onAdopt },
        ]}
      />
      <Disclosure label="查看共享状态" open={details} onOpenChange={setDetails}>
        <pre>{JSON.stringify(state, null, 2)}</pre>
      </Disclosure>
    </div>
  );
}
