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
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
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
  if (event.source !== parent || !["studio-locate", "studio-watch-layout"].includes(event.data?.type) || event.ports.length !== 1) return;
  document.querySelector("iframe").contentWindow.postMessage(event.data, "*", event.ports);
});
</script>`;

const locator = `<script>
(() => {
  const privateText = "input,textarea,select,option,[contenteditable],script,style";
  const semantic = "button,a,input,textarea,select,label,[role=button]";

  function controlSelector(element, expected) {
    if (!element.matches("input,textarea,select,button")) return "";
    const type = element.getAttribute("type");
    const tag = element.localName + (type ? '[type="' + CSS.escape(type) + '"]' : "");
    for (const key of ["name", "aria-label", "aria-labelledby"]) {
      const value = element.getAttribute(key);
      if (!value || value.length > 128) continue;
      const result = tag + '[' + key + '="' + CSS.escape(value) + '"]';
      if (result.length > 512 || (expected && result !== expected)) continue;
      if (document.querySelectorAll(result).length === 1) return result;
    }
    return "";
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
      const index = node.parentElement ? Array.prototype.indexOf.call(node.parentElement.children, node) + 1 : 1;
      path.unshift(CSS.escape(node.localName) + ":nth-child(" + index + ")");
    }
    const result = path.join(" > ");
    return result.length <= 512 ? result : "";
  }

  function excerpt(element, includeOffscreen = false) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let text = "";
    for (let i = 0; i < 64 && text.length < 256 && walker.nextNode(); i++) {
      const node = walker.currentNode;
      if (node.parentElement.closest(privateText) || getComputedStyle(node.parentElement).visibility !== "visible") continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width && r.height && (includeOffscreen || (r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight))) {
        text += " " + node.data.slice(0, 256);
      }
    }
    return text.trim().replace(/\\s+/g, " ").slice(0, 256);
  }

  function locate(area) {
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

  function resolveTargets(targets, reveal) {
    const elements = [];
    for (const target of targets.slice(0, 8)) {
      if (!target.selector || target.selector.length > 512) continue;
      let found;
      try { found = document.querySelectorAll(target.selector); } catch { continue; }
      if (found.length !== 1) continue;
      const el = found[0];
      const stable = el.closest("[data-studio-id]")?.getAttribute("data-studio-id") || "";
      if (el.localName !== target.tag || stable !== target.nodeId) continue;
      const exactId = el.id && target.selector === "#" + CSS.escape(el.id);
      if (!target.nodeId && !target.excerpt && !exactId && target.selector !== controlSelector(el, target.selector)) continue;
      if (target.excerpt && ![excerpt(el), excerpt(el, true)].includes(target.excerpt)) continue;
      if (!el.getClientRects().length || getComputedStyle(el).visibility !== "visible") continue;
      elements.push(el);
    }
    if (reveal && elements.length) elements[0].scrollIntoView({block:"nearest", inline:"nearest", behavior:"instant"});
    return describe(elements.filter(el => {
      const r = el.getBoundingClientRect();
      const left = Math.max(0, r.left), right = Math.min(innerWidth, r.right);
      const top = Math.max(0, r.top), bottom = Math.min(innerHeight, r.bottom);
      if (left >= right || top >= bottom) return false;
      const x = (left+right)/2, y = (top+bottom)/2;
      return [[x,y], [left+0.5,top+0.5], [right-0.5,bottom-0.5]]
        .some(([a,b]) => el.contains(document.elementFromPoint(a,b)));
    }));
  }

  function resolveGroup(group, reveal) {
    if (Array.isArray(group)) return resolveTargets(group, reveal)[0]?.rect;
    if (!group?.scroll || group.viewportWidth !== innerWidth || group.viewportHeight !== innerHeight) return;
    if (reveal) scrollTo({left:group.scroll.x, top:group.scroll.y, behavior:"instant"});
    if (Math.abs(scrollX - group.scroll.x) > 0.5 || Math.abs(scrollY - group.scroll.y) > 0.5) return;
    return group.area;
  }

  function watchLayout(port) {
    let pending = false;
    let timer;
    function changed() {
      if (pending) return;
      pending = true;
      timer = setTimeout(() => { pending = false; port.postMessage("layout"); }, 80);
    }
    const mutations = new MutationObserver(changed);
    mutations.observe(document.documentElement, {childList:true, subtree:true, attributes:true, characterData:true});
    const sizes = new ResizeObserver(changed);
    sizes.observe(document.documentElement);
    if (document.body) sizes.observe(document.body);
    const events = ["scroll","resize","load","transitionend","animationend"];
    for (const type of events) addEventListener(type, changed, true);
    port.onmessage = () => {
      clearTimeout(timer);
      mutations.disconnect();
      sizes.disconnect();
      for (const type of events) removeEventListener(type, changed, true);
      port.close();
    };
    changed();
  }

  addEventListener("message", event => {
    if (event.source !== parent || !["studio-locate", "studio-watch-layout"].includes(event.data?.type) || event.ports.length !== 1) return;
    event.stopImmediatePropagation();
    const port = event.ports[0];
    if (event.data.type === "studio-watch-layout") {
      watchLayout(port);
      return;
    }
    try {
      const { groups, reveal } = event.data;
      port.postMessage(Array.isArray(groups)
        ? groups.slice(0, 32).map(group => resolveGroup(group, reveal === true && groups.length === 1))
        : { targets: locate(event.data.area), viewportWidth: innerWidth, viewportHeight: innerHeight, scroll: {x: scrollX, y: scrollY} });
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
