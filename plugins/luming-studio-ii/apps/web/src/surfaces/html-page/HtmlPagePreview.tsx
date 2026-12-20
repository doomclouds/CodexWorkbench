import type { HtmlPageContextTarget } from '../../data/html-pages/index.js';

import { buildPreview } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';
import { useMemo } from 'react';

export function HtmlPagePreview({
  source,
  selecting,
}: {
  readonly source: string;
  readonly selecting: boolean;
}) {
  const preview = useMemo(() => buildPreview(source), [source]);

  return (
    <iframe
      className="studio-html-page__preview"
      title="HTML 页面预览"
      sandbox="allow-scripts"
      inert={selecting}
      tabIndex={selecting ? -1 : undefined}
      referrerPolicy="no-referrer"
      srcDoc={preview}
    />
  );
}

export interface PreviewArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LocatedHtmlTarget extends HtmlPageContextTarget {
  readonly rect: PreviewArea;
}

function validArea(value: unknown): value is PreviewArea {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const { x, y, width, height } = value as PreviewArea;
  return (
    [x, y, width, height].every((v) => Number.isFinite(v) && v >= 0) &&
    x + width <= 1 + Number.EPSILON &&
    y + height <= 1 + Number.EPSILON
  );
}

function bounded(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function decodeTargets(value: unknown): LocatedHtmlTarget[] {
  if (!Array.isArray(value) || value.length > 8) {
    throw new Error('页面返回的定位信息无效。');
  }

  return Array.from(value, (item: unknown) => {
    const { nodeId, selector, tag, excerpt, rect } = (item ?? {}) as Partial<LocatedHtmlTarget>;
    const validIdentity = bounded(nodeId, 128) && bounded(selector, 512);
    const validText = bounded(tag, 64) && tag !== '' && bounded(excerpt, 256);
    const validRect = validArea(rect) && rect.width > 0 && rect.height > 0;
    if (!validIdentity || !validText || !validRect) {
      throw new Error('页面返回的定位信息无效。');
    }

    const { x, y, width, height } = rect;
    return { nodeId, selector, tag, excerpt, rect: { x, y, width, height } };
  });
}

async function queryFrame(frame: HTMLIFrameElement, message: object): Promise<unknown> {
  const destination = frame.contentWindow;
  if (!destination) {
    throw new Error('预览选区无效。');
  }

  const { port1, port2 } = new MessageChannel();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const source = frame.getAttribute('srcdoc');
  try {
    const result = await new Promise<unknown>((resolve, reject) => {
      port1.onmessage = (event) => resolve(event.data);
      timer = setTimeout(() => reject(new Error('页面定位超时，请重试。')), 2000);
      destination.postMessage({ type: 'studio-locate', ...message }, '*', [port2]);
    });

    if (!frame.isConnected || frame.getAttribute('srcdoc') !== source) {
      throw new Error('页面已切换，请重新选择。');
    }

    return result;
  } finally {
    clearTimeout(timer);
    port1.close();
    port2.close();
  }
}

function viewportDimension(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

interface LocateReply {
  readonly targets?: unknown;
  readonly viewportWidth?: unknown;
  readonly viewportHeight?: unknown;
  readonly scroll?: { readonly x: number; readonly y: number };
}

export async function locateHtmlTargets(
  frame: HTMLIFrameElement,
  area: PreviewArea | 'selected-element',
  remember = false,
) {
  if (area !== 'selected-element' && !validArea(area)) {
    throw new Error('预览选区无效。');
  }

  const reply = await queryFrame(frame, { area, remember });
  const { targets, viewportWidth, viewportHeight, scroll } = (reply ?? {}) as LocateReply;
  const validScroll = scroll && Number.isFinite(scroll.x) && Number.isFinite(scroll.y);
  if (!validScroll || !viewportDimension(viewportWidth) || !viewportDimension(viewportHeight)) {
    throw new Error('页面返回的视口信息无效。');
  }

  return {
    targets: decodeTargets(targets),
    viewportWidth,
    viewportHeight,
    scroll: { x: scroll.x, y: scroll.y },
  };
}
