import {
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import type { ComponentType } from 'react';
import type {
  CanvasContentAnnotationRequest,
  CanvasObjectOperation,
  CanvasObjectReceipt,
  CanvasObjectViewProps,
  CanvasProps,
} from '../contracts.js';

type SubmitObjectIntent = NonNullable<CanvasProps['onObjectIntent']>;
type RetainObject = (id: string, retain: boolean) => void;

export const CanvasDraftPublisher = createContext<CanvasProps['onObjectDraftChange']>(undefined);
export const CanvasSaveNoticePublisher =
  createContext<CanvasObjectViewProps['onSaveIssue']>(undefined);

export const BoardEditing = createContext(false);

export function useEditPermission(access?: boolean | 'board') {
  return access === 'board' ? use(BoardEditing) : Boolean(access);
}

interface CanvasRegisteredBodyProps extends Omit<
  CanvasObjectViewProps,
  | 'readOnly'
  | 'request'
  | 'onDraftChange'
  | 'onSaveIssue'
  | 'onRetentionChange'
  | 'onEditingChange'
  | 'onOpenPresentation'
  | 'onAnnotateContent'
> {
  readonly canEditContent?: boolean | 'board';
  readonly View: ComponentType<CanvasObjectViewProps>;
  readonly onObjectIntent?: SubmitObjectIntent;
  readonly onObjectRetentionChange?: RetainObject;
  readonly onObjectEditingChange?: CanvasProps['onObjectEditingChange'];
  readonly onOpenPresentation?: CanvasProps['onOpenPresentation'];
  readonly onAnnotateContent?: CanvasProps['onAnnotateContent'];
}

interface CanvasBodyTarget {
  readonly id?: string;
  readonly kind: CanvasObjectViewProps['object']['kind'];
  readonly View: ComponentType<CanvasObjectViewProps>;
}

interface CanvasBodyAuthority {
  readonly target: CanvasBodyTarget;
  readonly submit?: SubmitObjectIntent;
  readonly annotate?: CanvasProps['onAnnotateContent'];
}

const unavailableReceipt: CanvasObjectReceipt = Object.freeze({
  ok: false,
  message: '当前对象不可编辑。',
});

export function CanvasRegisteredBody({
  View,
  canEditContent,
  onObjectIntent,
  onObjectRetentionChange,
  onObjectEditingChange,
  onOpenPresentation,
  onAnnotateContent,
  ...props
}: CanvasRegisteredBodyProps) {
  const { id, object } = props;
  const readOnly = !useEditPermission(canEditContent) || !onObjectIntent;
  const { kind } = object;
  const stage = use(CanvasDraftPublisher);
  const publishIssue = use(CanvasSaveNoticePublisher);
  const [editorVersion, resetEditor] = useReducer((version: number) => version + 1, 0);
  const onDraftChange = useCallback(
    (operation: CanvasObjectOperation | undefined, keep?: boolean) => {
      if (id !== undefined) {
        stage?.(id, operation && { ...operation, objectId: id, kind }, keep, resetEditor);
      }
    },
    [id, kind, stage],
  );
  const target = useMemo(() => ({ id, kind, View }), [id, kind, View]);
  const authority = useRef<CanvasBodyAuthority | null>(null);
  const explicitRetention = useRef(false);
  const pending = useRef(0);
  const reportedRetention = useRef(false);
  const reportedEditing = useRef(false);

  const reportEditing = useCallback(
    (editing: boolean) => {
      if (id === undefined || reportedEditing.current === editing) {
        return;
      }

      reportedEditing.current = editing;
      onObjectEditingChange?.(id, editing);
    },
    [id, onObjectEditingChange],
  );

  useLayoutEffect(() => () => reportEditing(false), [reportEditing, target]);

  const publishRetention = useCallback(() => {
    const retain = explicitRetention.current || pending.current > 0;
    if (id === undefined || reportedRetention.current === retain) {
      return;
    }

    reportedRetention.current = retain;
    onObjectRetentionChange?.(id, retain);
  }, [id, onObjectRetentionChange]);

  useLayoutEffect(
    () => () => {
      explicitRetention.current = false;
      pending.current = 0;
      reportedRetention.current = false;
      if (id !== undefined) {
        onObjectRetentionChange?.(id, false);
      }
    },
    [id, onObjectRetentionChange, target],
  );

  useLayoutEffect(() => {
    authority.current = {
      target,
      submit: readOnly ? undefined : onObjectIntent,
      annotate: onAnnotateContent,
    };
    publishRetention();

    return () => {
      authority.current = null;
    };
  }, [target, readOnly, onObjectIntent, onAnnotateContent, publishRetention]);

  const request = useCallback(
    async (operation: CanvasObjectOperation): Promise<CanvasObjectReceipt> => {
      const active = authority.current;
      if (id === undefined || active?.target !== target || !active.submit) {
        return unavailableReceipt;
      }

      pending.current += 1;
      publishRetention();
      try {
        return await active.submit({
          objectId: id,
          kind,
          name: operation.name,
          expectedVersion: operation.expectedVersion,
          value: operation.value,
        });
      } finally {
        if (authority.current?.target === target) {
          pending.current -= 1;
          publishRetention();
        }
      }
    },
    [id, kind, publishRetention, target],
  );
  const retain = useCallback(
    (value: boolean) => {
      const active = authority.current;
      if (active && active.target !== target) {
        return;
      }

      explicitRetention.current = value;
      if (active) {
        publishRetention();
      }
    },
    [publishRetention, target],
  );
  const openPresentation = useCallback(() => {
    if (id !== undefined && authority.current?.target === target) {
      onOpenPresentation?.([id]);
    }
  }, [id, target, onOpenPresentation]);
  const annotate = useCallback(
    (annotation: CanvasContentAnnotationRequest) => {
      const active = authority.current;
      if (id !== undefined && active?.target === target) {
        active.annotate?.(id, annotation);
      }
    },
    [id, target],
  );

  return (
    <View
      {...props}
      key={editorVersion}
      onDraftChange={stage && id !== undefined ? onDraftChange : undefined}
      onSaveIssue={publishIssue}
      readOnly={readOnly}
      formatRequest={readOnly ? undefined : props.formatRequest}
      request={request}
      onRetentionChange={id !== undefined && onObjectRetentionChange ? retain : undefined}
      onEditingChange={id !== undefined && onObjectEditingChange ? reportEditing : undefined}
      onOpenPresentation={onOpenPresentation && id !== undefined ? openPresentation : undefined}
      onAnnotateContent={onAnnotateContent && id !== undefined ? annotate : undefined}
    />
  );
}
