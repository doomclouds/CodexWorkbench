import { memo, useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Dialog } from '../../../base/index.js';
import type {
  CanvasObjectExtension,
  CanvasObjectPayload,
  CanvasObjectViewProps,
} from '../../canvas/index.js';
import type {
  TodoObjectEdit,
  TodoObjectItem,
  TodoObjectSnapshot,
  TodoSourceRef,
} from './contracts.js';
import {
  isTodoOverview,
  TodoContentUnavailable,
  todoHeadingLayout,
  TodoObject,
  visibleTodoOverviewRows,
} from './TodoObject.js';
import { TodoContentConflict } from './useTodoEditor.js';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalText(value: unknown) {
  return value === undefined || typeof value === 'string';
}

function isSource(value: unknown): value is TodoSourceRef {
  if (!record(value) || typeof value.elementId !== 'string') {
    return false;
  }

  const identifiers = [value.artifactId, value.blockId, value.itemId];
  const version = value.version;
  const validVersion =
    version === undefined || (typeof version === 'number' && Number.isSafeInteger(version));

  return validVersion && identifiers.every(optionalText);
}

function isTodoItem(value: unknown): value is TodoObjectItem {
  if (!record(value) || typeof value.id !== 'string') {
    return false;
  }
  if (typeof value.text !== 'string' || typeof value.checked !== 'boolean') {
    return false;
  }

  return value.sourceRef === undefined || isSource(value.sourceRef);
}

function isTodoSnapshot(value: unknown, id: string, revision: number): value is TodoObjectSnapshot {
  if (!record(value) || value.id !== id || value.revision !== revision) {
    return false;
  }

  return (
    typeof value.title === 'string' && Array.isArray(value.items) && value.items.every(isTodoItem)
  );
}

function todoPayload(id: string | undefined, payload: CanvasObjectPayload | undefined) {
  if (id && payload && isTodoSnapshot(payload.value, id, payload.version)) {
    return payload.value;
  }
}

function useLoadedTodoSnapshot(value: TodoObjectSnapshot | undefined, retaining: boolean) {
  const [loaded, setLoaded] = useState(value);
  if (value && value !== loaded) {
    setLoaded(value);
  }

  return value ?? (retaining ? loaded : undefined);
}

function TodoPlacementView(props: CanvasObjectViewProps) {
  const { id, object, zoom, geometry, onRetentionChange } = props;
  const [retained, setRetained] = useState(false);
  const handleRetention = useCallback(
    (active: boolean) => {
      setRetained(active);
      onRetentionChange?.(active);
    },
    [onRetentionChange],
  );

  if (id === undefined) {
    return (
      <div
        className="studio-object-todo__placement-heading"
        style={{ fontSize: Math.max(15, 11 / zoom) }}
        aria-hidden="true"
      >
        <strong>{object.label}</strong>
        <span className="studio-object-todo__placement-count">0/0 完成</span>
      </div>
    );
  }

  const inactiveOutline =
    !retained &&
    !props.interactive &&
    !props.annotationActive &&
    props.editRequest === undefined &&
    todoHeadingLayout(geometry.width * zoom, geometry.height * zoom) === 'outline';

  return (
    <MemoizedTodoCanvasBody
      {...props}
      readOnly={props.readOnly || inactiveOutline}
      onRetentionChange={handleRetention}
    />
  );
}

function useTodoCanvasActivity(
  { onRetentionChange, onEditingChange }: CanvasObjectViewProps,
  active: boolean,
  retained: boolean,
) {
  const report = useEffectEvent((editing: boolean, retained: boolean) => {
    onEditingChange?.(editing);
    onRetentionChange?.(retained);
  });
  useEffect(() => report(active, retained), [active, retained]);
  useEffect(() => () => report(false, false), []);
}

function TodoCanvasBody(props: CanvasObjectViewProps) {
  const {
    id,
    payload,
    readOnly,
    focusedReading = false,
    onOpenPresentation,
    object,
    geometry,
    zoom,
    request,
  } = props;
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [expandedEditing, setExpandedEditing] = useState(false);
  const current = useMemo(() => todoPayload(id, payload), [id, payload]);
  const editingContent = editing || expandedEditing;
  const keepExpanded = expanded || expandedEditing;
  const nativeExpanded = props.expanded || focusedReading;
  const retaining = nativeExpanded || editing || keepExpanded;
  const value = useLoadedTodoSnapshot(current, retaining);
  const bodyReadOnly = readOnly || current === undefined;
  useTodoCanvasActivity(props, !bodyReadOnly && editingContent, value !== undefined && retaining);

  const width = geometry.width * zoom;
  const height = geometry.height * zoom;
  const overview = isTodoOverview(width, height);
  const appearance = {
    paper: object.fill,
    uiScale: focusedReading ? 1 : 1 / zoom,
    headingLayout: todoHeadingLayout(width, height),
  };

  if (!value) {
    return (
      props.content ?? (
        <TodoContentUnavailable
          title={object.label}
          appearance={appearance}
          overview={overview}
          expanded={nativeExpanded}
          focusedReading={focusedReading}
        />
      )
    );
  }

  async function handleEdit(operation: TodoObjectEdit) {
    const receipt = await request({
      name: 'todo.edit',
      expectedVersion: operation.expectedRevision,
      value: operation,
    });

    if (receipt.ok) {
      return todoPayload(operation.objectId, receipt.payload) ?? false;
    }
    if (receipt.conflict) {
      throw new TodoContentConflict(
        receipt.message,
        todoPayload(operation.objectId, receipt.current),
      );
    }
    if (receipt.message) {
      throw new Error(receipt.message);
    }

    return false;
  }

  const open = onOpenPresentation ?? (() => setExpanded(true));
  const shared = {
    value,
    readOnly: bodyReadOnly,
    appearance,
    onEdit: handleEdit,
    onOpenSource: props.onOpenNativeSource,
    sourceLabel: props.nativeSourceLabel,
    sourceRequest: props.nativeSourceRequest,
    annotationActive: props.annotationActive,
    onAnnotateContent: props.onAnnotateContent,
  };

  return (
    <>
      <TodoObject
        {...shared}
        interactive={props.interactive}
        editRequest={props.editRequest}
        focusedReading={focusedReading}
        expanded={nativeExpanded}
        movable={!nativeExpanded && !bodyReadOnly}
        locked={props.locked}
        overview={overview}
        overviewRows={overview ? visibleTodoOverviewRows(width, height) : undefined}
        onEditingChange={setEditing}
        onRequestExpand={open}
      />
      {!nativeExpanded && !onOpenPresentation && (
        <Dialog
          title={value.title}
          open={expanded}
          closeLabel="关闭待办"
          onRequestClose={() => setExpanded(false)}
        >
          {keepExpanded && <TodoObject {...shared} expanded onEditingChange={setExpandedEditing} />}
        </Dialog>
      )}
    </>
  );
}

const MemoizedTodoCanvasBody = memo(TodoCanvasBody);

export const todoExtension: CanvasObjectExtension = {
  kind: 'todo',
  isPassiveContentVisible: ({ geometry, zoom }) =>
    todoHeadingLayout(geometry.width * zoom, geometry.height * zoom) !== 'outline',
  placement: { kind: 'todo', label: '任务清单', width: 540, height: 420 },
  capabilities: {
    move: true,
    resize: true,
    rotate: false,
    connect: true,
    content: 'native',
    rendersMultiSelection: false,
    managesAnnotationEditing: true,
  },
  View: TodoPlacementView,
};
