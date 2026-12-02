import { useMemo } from 'react';

const offlineContent = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "object-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

const disableRealtimeConnections =
  '<script>for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"]) {' +
  'Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false });' +
  '}</script>';

function previewHead(framePolicy: string) {
  const policy = [...offlineContent, framePolicy].join('; ');

  return (
    '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '">'
  );
}

function escapeAttribute(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function buildPreview(source: string) {
  const page = previewHead("frame-src 'none'") + disableRealtimeConnections + source;
  return (
    previewHead('frame-src about:') +
    '<style>html,body,iframe{width:100%;height:100%;border:0;margin:0;display:block;background:white}</style>' +
    '<iframe title="HTML 页面内容" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="' +
    escapeAttribute(page) +
    '"></iframe>'
  );
}

export function HtmlPagePreview({ source }: { readonly source: string }) {
  const preview = useMemo(() => buildPreview(source), [source]);

  return (
    <iframe
      className="studio-html-page__preview"
      title="HTML 页面预览"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={preview}
    />
  );
}
