const offlineContent = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
  "connect-src 'none'",
  "object-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

const disableRealtimeConnections =
  '<script>for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"]) {' +
  "Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false });" +
  "}</script>";

function previewHead(framePolicy: string) {
  const policy = [...offlineContent, framePolicy].join("; ");

  return (
    '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
    '<meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '">'
  );
}

function escapeAttribute(text: string) {
  const chunkSize = 64 * 1024;
  let escaped = "";
  for (let offset = 0; offset < text.length; offset += chunkSize) {
    escaped += text
      .slice(offset, offset + chunkSize)
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }
  return escaped;
}

function sandbox(page: string, size = "width:100%;height:100%") {
  return (
    previewHead("frame-src about:") +
    "<style>html,body,iframe{" +
    size +
    ";border:0;margin:0;display:block;background:white}</style>" +
    '<iframe title="HTML 页面内容" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="' +
    escapeAttribute(page) +
    '"></iframe>'
  );
}

function content(source: string) {
  return previewHead("frame-src 'none'") + disableRealtimeConnections + source;
}

const relay = `<script>
addEventListener("message", event => {
  if (event.source !== parent || event.data?.type !== "studio-locate" || event.ports.length !== 1) return;
  document.querySelector("iframe").contentWindow.postMessage(event.data, "*", event.ports);
});
</script>`;

const locator = `<script>
(() => {
  const privateText = "input,textarea,select,option,[contenteditable],script,style";
  const semantic = "button,a,input,textarea,select,label,[role=button]";
  let selectedElement;

  function controlSelector(element) {
    if (!element.matches("input,textarea,select,button")) return "";
    const type = element.getAttribute("type");
    const tag = element.localName + (type ? '[type="' + CSS.escape(type) + '"]' : "");
    for (const key of ["name", "aria-label", "aria-labelledby"]) {
      const value = element.getAttribute(key);
      if (!value || value.length > 128) continue;
      const result = tag + '[' + key + '="' + CSS.escape(value) + '"]';
      if (result.length > 512) continue;
      if (document.querySelectorAll(result).length === 1) return result;
    }
    return "";
  }

  function siblingIndex(node) {
    const parent = node.parentElement;
    if (!parent) return 1;
    let before = node.previousElementSibling;
    let after = node.nextElementSibling;
    let distance = 0;
    while (before && after) {
      before = before.previousElementSibling;
      after = after.nextElementSibling;
      distance++;
    }
    return before ? parent.childElementCount - distance : distance + 1;
  }

  function selector(element) {
    const path = [];
    for (let node = element; node && path.length < 12; node = node.parentElement) {
      const id = node.getAttribute("data-studio-id");
      if (id && id.length <= 128) {
        path.unshift('[data-studio-id="' + CSS.escape(id) + '"]');
        break;
      }
      if (node.id && node.id.length <= 128) {
        path.unshift("#" + CSS.escape(node.id));
        break;
      }
      if (node === element) {
        const control = controlSelector(element);
        if (control) return control;
      }
      const index = siblingIndex(node);
      path.unshift(CSS.escape(node.localName) + ":nth-child(" + index + ")");
    }
    const result = path.join(" > ");
    return result.length <= 512 ? result : "";
  }

  function excerpt(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let text = "";
    for (let i = 0; i < 64 && text.length < 256 && walker.nextNode(); i++) {
      const node = walker.currentNode;
      if (node.parentElement.closest(privateText) || getComputedStyle(node.parentElement).visibility !== "visible") continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width && r.height && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight) {
        text += " " + node.data.slice(0, 256);
      }
    }
    return text.trim().replace(/\\s+/g, " ").slice(0, 256);
  }

  function locate(area, remember) {
    const hits = new Set();
    const W = innerWidth, H = innerHeight;
    const left = area.x * W, top = area.y * H;
    const right = left + area.width * W, bottom = top + area.height * H;
    function sample(x, y) {
      const hit = document.elementFromPoint(Math.min(W - 1, x), Math.min(H - 1, y));
      if (!hit || hit === document.documentElement || hit === document.body) return;
      hits.add(hit.hasAttribute("data-studio-id") ? hit : hit.closest(semantic) || hit);
    }
    if (area.width && area.height) {
      const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
      for (let i = 0; i < 4000 && hits.size < 8 && nodes.nextNode(); i++) {
        const node = nodes.currentNode;
        if (node.childElementCount && !node.matches(semantic)) continue;
        const r = node.getBoundingClientRect();
        const x1 = Math.max(left, r.left), y1 = Math.max(top, r.top);
        const x2 = Math.min(right, r.right), y2 = Math.min(bottom, r.bottom);
        if (x1 < x2 && y1 < y2) sample((x1 + x2) / 2, (y1 + y2) / 2);
      }
    }
    if (!hits.size) sample((left + right) / 2, (top + bottom) / 2);
    if (remember) {
      const element = hits.values().next().value;
      selectedElement = element ? new WeakRef(element) : undefined;
    }
    return describe(hits);
  }

  function describe(elements) {
    const W = innerWidth, H = innerHeight;
    const targets = [];
    for (const element of elements) {
      const r = element.getBoundingClientRect();
      const x = Math.max(0, r.left / W), y = Math.max(0, r.top / H);
      const width = Math.min(1, r.right / W) - x, height = Math.min(1, r.bottom / H) - y;
      if (width <= 0 || height <= 0) continue;
      const id = element.closest("[data-studio-id]")?.getAttribute("data-studio-id") || "";
      targets.push({
        nodeId: id.length <= 128 ? id : "",
        selector: selector(element),
        tag: element.localName.slice(0, 64),
        excerpt: excerpt(element),
        rect: {x, y, width, height}
      });
    }
    return targets;
  }

  addEventListener("message", event => {
    if (event.source !== parent || event.data?.type !== "studio-locate" || event.ports.length !== 1) return;
    event.stopImmediatePropagation();
    const port = event.ports[0];
    try {
      const element = selectedElement?.deref();
      const visible = element?.isConnected && element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      const targets = event.data.area === "selected-element"
        ? describe(visible ? [element] : [])
        : locate(event.data.area, event.data.remember);
      port.postMessage({ targets, viewportWidth: innerWidth, viewportHeight: innerHeight, scroll: {x: scrollX, y: scrollY} });
    } finally {
      port.close();
    }
  }, true);
})();
</script>`;

export function buildPreview(source: string) {
  return sandbox(content(locator + source)) + relay;
}

export function buildThumbnailDocument(source: string, width: number, height: number) {
  const size = `width:${width}px;height:${height}px`;
  return sandbox(sandbox(content(source), size), size);
}

export function buildHtmlDownload(source: string) {
  return sandbox(content(source));
}
