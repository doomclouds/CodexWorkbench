import { memo, useMemo, useState } from 'react';
import { StatusText } from '../../../base/index.js';
import './SvgObject.css';

interface SvgObjectProps {
  readonly source?: string;
  readonly label: string;
}

export function svgResource(source: string | undefined) {
  if (!source) {
    return undefined;
  }

  try {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source);
  } catch (error) {
    if (error instanceof URIError) {
      return undefined;
    }

    throw error;
  }
}

function SvgObjectView({ source, label }: SvgObjectProps) {
  const resource = useMemo(() => svgResource(source), [source]);
  const [failed, setFailed] = useState<string>();
  if (!resource || failed === resource) {
    const message = source ? 'SVG 图解无法显示。' : '正在读取 SVG 源码。';
    return (
      <div className="studio-ui-svg-object" data-svg-loading={source ? undefined : ''}>
        <StatusText message={message} />
      </div>
    );
  }

  return (
    <div className="studio-ui-svg-object">
      <img
        src={resource}
        alt={label || 'SVG 图解'}
        draggable={false}
        onError={() => setFailed(resource)}
      />
    </div>
  );
}

export const SvgObject = memo(SvgObjectView);
