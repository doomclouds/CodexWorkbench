import { useMemo, useState } from 'react';
import { StatusText } from '../../../base/index.js';
import type { CanvasObjectExtension, CanvasObjectViewProps } from '../../canvas/index.js';
import type { EmbedKind } from './contracts.js';
import { embedOverviewPreview } from './overview-preview.js';
import './EmbedObject.css';

function CanvasEmbedView({ object, geometry, payload }: CanvasObjectViewProps) {
  const value = payload?.value;
  const html = value && typeof value === 'object' && 'html' in value ? value.html : undefined;
  const source = typeof html === 'string' ? html : undefined;
  const preview = useMemo(
    () => embedOverviewPreview(source, { width: geometry.width, height: geometry.height }),
    [source, geometry.width, geometry.height],
  );
  const [failed, setFailed] = useState<string>();

  if (preview && preview.src !== failed) {
    return (
      <div className="studio-ui-embed">
        <img
          className="studio-ui-embed__preview"
          src={preview.src}
          alt={object.label}
          draggable={false}
          onError={() => setFailed(preview.src)}
        />
      </div>
    );
  }

  const message = payload ? '旧 HTML 图解' : '正在读取旧 HTML 图解。';
  return (
    <div className="studio-ui-embed studio-ui-embed--placeholder">
      <StatusText message={message} />
    </div>
  );
}

function embedExtension(kind: EmbedKind, label: string, width: number, height: number) {
  return {
    kind,
    activateOnDoubleClick: false,
    staticEmbed: true,
    capabilities: { content: 'embedded', move: true, resize: true, rotate: false, connect: true },
    placement: { kind, label, width, height },
    View: CanvasEmbedView,
  } satisfies CanvasObjectExtension;
}

export const htmlExtension = embedExtension('html', 'HTML 图解', 1440, 1120);
export const diagramExtension = embedExtension('diagram', '图解', 288, 220);
export const chartExtension = embedExtension('chart', '图表', 288, 220);
