import type { HtmlPageNote, HtmlPageNoteTarget } from '../../data/html-pages/index.js';

import { buildPreview } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';
import { useMemo } from 'react';

export function HtmlPagePreview({
  source,
  onLoad,
}: {
  readonly source: string;
  readonly onLoad: () => void;
}) {
  const preview = useMemo(() => buildPreview(source), [source]);

  return (
    <iframe
      className="studio-html-page__preview"
      title="HTML 页面预览"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={preview}
      onLoad={onLoad}
    />
  );
}

interface PreviewArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LocatedHtmlTarget extends HtmlPageNoteTarget {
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

export async function locateHtmlTargets(frame: HTMLIFrameElement, area: PreviewArea) {
  if (!validArea(area)) {
    throw new Error('预览选区无效。');
  }

  const reply = await queryFrame(frame, { area });
  const { targets, viewportWidth, viewportHeight, scroll } = (reply ?? {}) as Partial<HtmlPageNote>;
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

export async function resolveHtmlTargets(
  frame: HTMLIFrameElement,
  notes: readonly HtmlPageNote[],
  reveal: boolean,
) {
  const groups = notes.map(
    ({ targets, viewportWidth, viewportHeight, scroll, x, y, width, height }) =>
      targets.length
        ? targets
        : { viewportWidth, viewportHeight, scroll, area: { x, y, width, height } },
  );
  const result = await queryFrame(frame, { groups, reveal });
  if (!Array.isArray(result) || result.length !== groups.length) {
    throw new Error('页面定位信息无效。');
  }

  return Array.from(result, (rect: unknown) => {
    if (rect === undefined || validArea(rect)) {
      return rect;
    }

    throw new Error('页面定位信息无效。');
  });
}

export function watchHtmlLayout(frame: HTMLIFrameElement, onLayout: () => void) {
  let port: MessagePort | undefined;
  function close() {
    port?.postMessage('stop');
    port?.close();
  }
  function connect() {
    close();
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = (e) => {
      if (e.data === 'layout') {
        onLayout();
      }
    };
    frame.contentWindow?.postMessage({ type: 'studio-watch-layout' }, '*', [channel.port2]);
  }
  connect();
  frame.addEventListener('load', connect);
  return () => {
    frame.removeEventListener('load', connect);
    close();
  };
}
