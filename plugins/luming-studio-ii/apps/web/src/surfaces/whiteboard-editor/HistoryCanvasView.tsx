import { useMemo } from 'react';
import { StatePanel } from '../../ui/base/index.js';
import { Canvas } from '../../ui/domain/canvas/index.js';
import { studioObjectExtensions } from '../../ui/domain/objects/index.js';
import type { BoardPreviewFrame } from './board-features.js';
import { projectPayloads, projectScene } from './canvas-projection.js';
import { useWhiteboardPreviewSession } from './session/use-whiteboard-session.js';

function readOnly() {
  return undefined;
}

const previewLabels = {
  history: {
    loading: '正在加载此版本',
    error: '无法显示这个版本',
    canvas: '白板版本',
  },
  suggestion: {
    loading: '正在加载建议预览',
    error: '无法显示建议预览',
    canvas: '白板建议预览',
  },
};

function ReadOnlyPreviewCanvas({
  scene,
  loadPayloads,
  selection,
  onSelectionChange,
  purpose,
}: BoardPreviewFrame & { readonly purpose: keyof typeof previewLabels }) {
  const labels = previewLabels[purpose];
  const { state, observeVisible } = useWhiteboardPreviewSession({ scene, loadPayloads });
  const source = state.kind === 'ready' ? state.scene : undefined;
  const projection = useMemo(() => (source ? projectScene(source) : undefined), [source]);
  if (state.kind === 'loading') {
    return <StatePanel kind="initial-loading" title={labels.loading} />;
  }
  if (state.kind === 'failed' || !projection) {
    return <StatePanel kind="error" title={labels.error} />;
  }

  const { scene: projected, payloadById } = projectPayloads(projection, state.payloads);

  return (
    <div className="whiteboard-editor__history-canvas">
      <Canvas
        viewId={scene.boardId + ':' + scene.revision.toString()}
        label={purpose === 'suggestion' ? labels.canvas : scene.title || labels.canvas}
        scene={projected}
        selection={selection}
        tool="select"
        canEdit={false}
        fitOnMount
        objectExtensions={studioObjectExtensions}
        payloadById={payloadById}
        onSelectionChange={onSelectionChange}
        onEditIntent={readOnly}
        onVisibleObjectsChange={observeVisible}
      />
      {state.payloadError && (
        <div role="status" className="whiteboard-editor__history-error">
          {state.payloadError}
        </div>
      )}
    </div>
  );
}

export function renderBoardHistoryCanvas(frame: BoardPreviewFrame) {
  return (
    <ReadOnlyPreviewCanvas
      key={frame.scene.boardId + ':' + frame.scene.revision.toString()}
      purpose="history"
      {...frame}
    />
  );
}

export function renderBoardSuggestionCanvas(frame: BoardPreviewFrame) {
  return (
    <ReadOnlyPreviewCanvas
      key={frame.scene.boardId + ':' + frame.scene.revision.toString()}
      purpose="suggestion"
      {...frame}
    />
  );
}
