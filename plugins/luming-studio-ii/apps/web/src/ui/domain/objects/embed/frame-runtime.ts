import type {
  EmbedJson as Json,
  EmbedNavigationEvent,
  EmbedPoint,
  EmbedRuntimeOptions,
} from './contracts.js';
import type { rebaseHtmlState } from './state.js';

export function selectionRuntime(
  config: EmbedRuntimeOptions & { commentCursor: string; cursorLayer: string },
  rebase: typeof rebaseHtmlState,
): void {
  let enabled = config.annotation;
  let areaStart: { x: number; y: number } | null = null;
  let pointerStart: { x: number; y: number } | null = null;
  let suppressClick = false;
  let outline: HTMLDivElement | null = null;
  let area: HTMLDivElement | null = null;
  let cursorStyle: HTMLStyleElement | null = null;
  let navigationSpace = false;
  let externalPanMode = config.panMode === true;
  let navigationPan: { pointerId: number; screenX: number; screenY: number } | null = null;
  let navigationClick = false;
  let forcedCursor = '';
  let lastSentAt = 0;
  let embedState: Json = config.state ?? null;
  let authoritativeState: Json = config.state ?? null;
  let elementVersion = config.elementVersion ?? 0;
  let writeBaseVersion = elementVersion;
  let saveSequence = 0;
  let acknowledgedSequence = 0;
  const submittedStates = new Map<number, Json>();
  const stateListeners = new Set<(state: Json) => void>();
  const cloneState = (value: Json): Json => JSON.parse(JSON.stringify(value)) as Json;
  const showStateError = (message: string, saveId?: number) =>
    window.dispatchEvent(
      new CustomEvent('studio-embed-error', {
        detail: {
          message,
          saveId,
          localState: cloneState(embedState),
          remoteState: cloneState(authoritativeState),
          version: elementVersion,
        },
      }),
    );
  const replaceState = (value: Json) => {
    const changed = JSON.stringify(value) !== JSON.stringify(embedState);
    embedState = cloneState(value);
    if (changed) {
      for (const listener of stateListeners) {
        try {
          listener(cloneState(embedState));
        } catch (error) {
          console.error('嵌入状态订阅回调失败。', error);
        }
      }
    }
  };
  const isPendingSave = (saveId: number) =>
    Number.isInteger(saveId) && saveId > acknowledgedSequence && submittedStates.has(saveId);
  const receiveState = (value: Json, version: number, saveId?: number) => {
    if (saveId !== undefined && !isPendingSave(saveId)) {
      return;
    }

    if (version >= elementVersion) {
      authoritativeState = cloneState(value);
      elementVersion = version;
    }
    if (saveId !== undefined) {
      const submitted = submittedStates.get(saveId)!;
      const rebased = rebase(submitted, embedState, value);
      acknowledgedSequence = saveId;

      if (!rebased.conflicted) {
        writeBaseVersion = version;
      }
      for (const [sequence, state] of submittedStates) {
        if (sequence <= saveId) {
          submittedStates.delete(sequence);
        } else if (!rebased.conflicted) {
          submittedStates.set(sequence, rebase(submitted, state, value).state);
        }
      }
      if (submittedStates.size && !rebased.conflicted) {
        replaceState(rebased.state);
      }
    }
    if (!submittedStates.size) {
      writeBaseVersion = elementVersion;
      replaceState(authoritativeState);
    }
  };
  Object.defineProperty(window, 'studioEmbed', {
    configurable: false,
    writable: false,
    value: Object.freeze({
      load: () => cloneState(embedState),
      save: (value: unknown) => {
        if (!config.writable) {
          showStateError('当前视图没有保存嵌入状态的权限。');
          return;
        }
        let encoded: string;
        try {
          encoded = JSON.stringify(value);
        } catch (error) {
          if (!(error instanceof TypeError)) {
            console.error('嵌入状态序列化失败。', error);
          }
          showStateError('嵌入状态必须是可序列化的 JSON 对象。');
          return;
        }
        const isStateObject = value !== null && typeof value === 'object' && !Array.isArray(value);
        if (!isStateObject || !encoded || new TextEncoder().encode(encoded).byteLength > 65536) {
          showStateError('嵌入状态必须是 64 KB 以内的 JSON 对象。');
          return;
        }
        embedState = JSON.parse(encoded) as Json;
        submittedStates.set(++saveSequence, cloneState(embedState));
        window.parent.postMessage(
          {
            type: 'studio-html-state',
            channel: config.channel,
            regionId: config.regionId,
            sourceRevision: config.sourceRevision,
            baseVersion: writeBaseVersion,
            saveId: saveSequence,
            state: cloneState(embedState),
          },
          '*',
        );
      },
      onLoad: (listener: (state: Json) => void) => {
        if (typeof listener !== 'function') {
          throw new TypeError('onLoad 需要一个函数。');
        }

        stateListeners.add(listener);
        return () => stateListeners.delete(listener);
      },
    }),
  });
  const limit = (text: string, length: number) => text.slice(0, length);
  const escape = (value: string) => CSS.escape(value);
  const toElement = (node: EventTarget | Node | null): Element | null => {
    if (node instanceof Element) {
      return node;
    }

    return node instanceof Node ? node.parentElement : null;
  };
  const visible = (element: Element): boolean => {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') {
      return false;
    }

    for (let current: Element | null = element; current; current = current.parentElement) {
      if (getComputedStyle(current).display === 'none') {
        return false;
      }

      const parent: Element | null = current.parentElement;
      if (
        parent?.localName === 'details' &&
        !parent.hasAttribute('open') &&
        current !== [...parent.children].find((child) => child.localName === 'summary')
      ) {
        return false;
      }
    }
    return true;
  };
  const semantic = (element: Element | null): Element | null => {
    if (!element || element.closest('[data-studio-runtime]')) {
      return null;
    }

    const closed = element.closest('details:not([open])');
    const summary = closed && [...closed.children].find((child) => child.localName === 'summary');
    const control = summary ?? element.closest('summary,button,a,input,select,textarea');
    if (control) {
      return visible(control) ? control : null;
    }
    if (!visible(element)) {
      return null;
    }

    for (
      let current: Element | null = element;
      current?.namespaceURI === 'http://www.w3.org/2000/svg';
      current = current.parentElement
    ) {
      if (current.hasAttribute('data-studio-id')) {
        return current;
      }
    }
    return (
      element.closest(
        '[data-studio-id],text,path,rect,circle,ellipse,polygon,polyline,line,h1,h2,h3,h4,h5,h6,p,li,td,th,figure,section,article,blockquote,ul,ol,table,header,footer,aside,nav,details',
      ) ?? element
    );
  };
  const visibleText = (element: Element): string => {
    if (element instanceof HTMLElement && typeof element.innerText === 'string') {
      return element.innerText.trim();
    }

    const read = (node: Node): string => {
      if (
        node instanceof Element &&
        (node.matches('script,style,[data-studio-runtime]') || !visible(node))
      ) {
        return '';
      }

      return node.nodeType === Node.TEXT_NODE
        ? (node.textContent ?? '')
        : [...node.childNodes].map(read).join('');
    };

    return read(element).trim();
  };
  const selector = (element: Element): string => {
    const id = element.getAttribute('data-studio-id');
    if (id) {
      return `[data-studio-id="${escape(id)}"]`;
    }
    if (element.id) {
      return `#${escape(element.id)}`;
    }

    const parts: string[] = [];
    let current: Element | null = element;
    while (current && current !== document.documentElement && parts.length < 10) {
      const tag = current.localName;
      const siblings: Element[] = current.parentElement
        ? [...current.parentElement.children].filter((child) => child.localName === tag)
        : [current];
      parts.unshift(`${tag}:nth-of-type(${siblings.indexOf(current) + 1})`);
      current = current.parentElement;
    }
    return parts.join(' > ');
  };
  const excerpt = (element: Element): string => {
    const copy = (element.closest('[data-studio-id]') ?? element).cloneNode(true) as Element;
    copy.querySelectorAll('[data-studio-runtime],script').forEach((child) => child.remove());
    return limit(copy.outerHTML, 15000);
  };
  const rectOf = (rect: DOMRect) => ({
    x: rect.x + window.scrollX,
    y: rect.y + window.scrollY,
    w: rect.width,
    h: rect.height,
  });
  const send = (
    elements: Element[],
    quote: string,
    rect: { x: number; y: number; w: number; h: number },
    point: { x: number; y: number },
  ) => {
    const now = Date.now();
    if (now - lastSentAt < 120) {
      return;
    }

    lastSentAt = now;
    const selected = elements
      .filter((element) => !element.closest('[data-studio-runtime]'))
      .slice(0, 64);
    const targetIds = [
      ...new Set(
        selected
          .map((element) => element.closest('[data-studio-id]')?.getAttribute('data-studio-id'))
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const first = selected[0];
    window.parent.postMessage(
      {
        type: 'studio-html-selection',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
        targetIds,
        quote: limit(quote, 4000),
        excerpt: limit(selected.map(excerpt).join('\n'), 15000),
        selector: first ? selector(first) : undefined,
        rect,
        point,
      },
      '*',
    );
  };
  const overlay = (name: string) => {
    const element = document.createElement('div');
    element.setAttribute('data-studio-runtime', name);
    Object.assign(element.style, {
      position: 'fixed',
      pointerEvents: 'none',
      zIndex: '2147483647',
      border: '2px solid #389cff',
      background: '#389cff14',
      borderRadius: '3px',
      boxSizing: 'border-box',
      display: 'none',
    });
    document.body.append(element);
    return element;
  };
  const show = (
    element: HTMLDivElement,
    box: { x: number; y: number; width: number; height: number },
  ) =>
    Object.assign(element.style, {
      display: 'block',
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
  const hideOutline = () => {
    if (outline) {
      outline.style.display = 'none';
    }
  };
  const showOutline = (element: Element, box: DOMRect) => {
    if (!outline) {
      return;
    }

    const minimum = element instanceof SVGElement ? 6 : 0;
    const width = Math.max(minimum, box.width);
    const height = Math.max(minimum, box.height);
    show(outline, {
      x: box.x - (width - box.width) / 2,
      y: box.y - (height - box.height) / 2,
      width,
      height,
    });
  };
  const cursorDocument = document;
  const shadowCursorStyles = new Map<ShadowRoot, HTMLStyleElement>();
  let hoveredShadowRoots: readonly ShadowRoot[] = [];
  const cursorOverrides = new Map<
    CSSStyleDeclaration,
    {
      value: string;
      priority: string;
      element?: HTMLElement | SVGElement;
      sourceStyle?: string | null;
      appliedStyle?: string | null;
    }
  >();
  const overrideCursor = (style: CSSStyleDeclaration, element?: HTMLElement | SVGElement) => {
    const value = style.getPropertyValue('cursor');
    const priority = style.getPropertyPriority('cursor');
    if (!value || (value === forcedCursor && priority === 'important')) {
      return;
    }

    const previous = {
      value,
      priority,
      ...(element
        ? {
            element,
            sourceStyle: element.getAttribute('style'),
            appliedStyle: null as string | null,
          }
        : {}),
    };
    cursorOverrides.set(style, previous);
    style.setProperty('cursor', forcedCursor, 'important');
    if (element) {
      previous.appliedStyle = element.getAttribute('style');
    }
  };
  const syncCursorRules = (root: Document | ShadowRoot) => {
    const rules = (list: CSSRuleList) => {
      for (const rule of list) {
        const style = (rule as CSSStyleRule).style;
        if (style) {
          overrideCursor(style);
        }
        const nested = (rule as CSSGroupingRule).cssRules;
        if (nested) {
          rules(nested);
        }
      }
    };

    const sheets = [...(root.styleSheets ?? []), ...(root.adoptedStyleSheets ?? [])];
    for (const sheet of sheets) {
      rules(sheet.cssRules);
    }
  };
  const syncInlineCursor = (element: HTMLElement | SVGElement) => {
    if (element.style?.getPropertyPriority('cursor') === 'important') {
      overrideCursor(element.style, element);
    }
  };
  const cursorObserver = new MutationObserver((records) => {
    if (!forcedCursor) {
      return;
    }

    let changedRules = false;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest('[data-studio-runtime]')) {
        continue;
      }

      if (record.type === 'attributes') {
        syncInlineCursor(target as HTMLElement | SVGElement);
        continue;
      }
      changedRules ||= target?.tagName === 'STYLE';
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) {
          continue;
        }

        changedRules ||= node.tagName === 'STYLE' || !!node.querySelector('style');
        syncInlineCursor(node as HTMLElement | SVGElement);
        node.querySelectorAll<HTMLElement | SVGElement>('[style]').forEach(syncInlineCursor);
      }
    }
    if (changedRules) {
      syncCursorRules(cursorDocument);
      for (const root of shadowCursorStyles.keys()) {
        syncCursorRules(root);
      }
    }
  });
  window.addEventListener('pagehide', () => cursorObserver.disconnect());
  const restoreCursors = () => {
    cursorObserver.disconnect();
    for (const [style, original] of cursorOverrides) {
      if (
        style.getPropertyValue('cursor') !== forcedCursor ||
        style.getPropertyPriority('cursor') !== 'important'
      ) {
        continue;
      }

      if (original.element && original.element.getAttribute('style') === original.appliedStyle) {
        if (original.sourceStyle === null) {
          original.element.removeAttribute('style');
        } else {
          original.element.setAttribute('style', original.sourceStyle!);
        }
      } else {
        style.setProperty('cursor', original.value, original.priority);
      }
    }
    cursorOverrides.clear();
  };
  const writeCursorStyle = (style: HTMLStyleElement, shadow: boolean) => {
    const selector = shadow ? '*' : ':root, :root *';
    const pseudo = shadow
      ? '*::before, *::after, *::marker'
      : ':root::before, :root::after, :root *::before, :root *::after, :root *::marker';
    const cursor = `cursor: ${forcedCursor} !important;`;
    const rule = `${selector} { ${cursor} } ${pseudo} { ${cursor} }`;
    style.textContent = forcedCursor ? `${rule} @layer ${config.cursorLayer} { ${rule} }` : '';
  };
  const watchCursorRoot = (root: Document | ShadowRoot) => {
    syncCursorRules(root);
    root.querySelectorAll<HTMLElement | SVGElement>('[style]').forEach(syncInlineCursor);
    cursorObserver.observe(root instanceof Document ? root.documentElement : root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    });
  };
  const ensureShadowCursor = (root: ShadowRoot) => {
    if (!root.host.isConnected || shadowCursorStyles.has(root)) {
      return;
    }

    const style = cursorDocument.createElement('style');
    style.setAttribute('data-studio-runtime', 'annotation-cursor');
    shadowCursorStyles.set(root, style);
    writeCursorStyle(style, true);
    root.prepend(style);
    watchCursorRoot(root);
  };
  const syncShadowCursor = (event: PointerEvent) => {
    const target = event.target;
    hoveredShadowRoots =
      target instanceof Element && target.shadowRoot
        ? event.composedPath().filter((node) => node instanceof ShadowRoot)
        : [];

    if (forcedCursor) {
      hoveredShadowRoots.forEach(ensureShadowCursor);
    }
  };
  const updateCursor = () => {
    restoreCursors();
    if (navigationPan) {
      forcedCursor = 'grabbing';
    } else if (navigationSpace || externalPanMode) {
      forcedCursor = 'grab';
    } else {
      forcedCursor = enabled ? config.commentCursor : '';
    }
    if (cursorStyle) {
      writeCursorStyle(cursorStyle, false);
    }
    if (forcedCursor) {
      watchCursorRoot(cursorDocument);
    }
    for (const [root, style] of shadowCursorStyles) {
      if (forcedCursor && root.host.isConnected) {
        writeCursorStyle(style, true);
        watchCursorRoot(root);
      } else {
        style.remove();
        shadowCursorStyles.delete(root);
      }
    }
    if (forcedCursor) {
      hoveredShadowRoots.forEach(ensureShadowCursor);
    }
  };
  const clearAnnotation = () => {
    hideOutline();
    if (area) {
      area.style.display = 'none';
    }
    areaStart = null;
    pointerStart = null;
    suppressClick = false;
  };
  const setAnnotation = () => {
    updateCursor();
    clearAnnotation();
  };
  const sendEscape = () =>
    window.parent.postMessage(
      {
        type: 'studio-html-escape',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
      },
      '*',
    );
  const sendNavigation = (value: EmbedNavigationEvent) =>
    window.parent.postMessage(
      {
        type: 'studio-html-navigation',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
        ...value,
      },
      '*',
    );
  const cancelNavigation = () => {
    if (navigationPan) {
      sendNavigation({ kind: 'pan', phase: 'cancel', ...navigationPan });
    }
    navigationPan = null;
    if (navigationSpace) {
      sendNavigation({ kind: 'space', held: false });
    }
    navigationSpace = false;
    navigationClick = false;
    updateCursor();
  };
  const navigationInput = (event: KeyboardEvent) =>
    event
      .composedPath()
      .some(
        (node) =>
          node instanceof Element &&
          node.matches(
            'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],button,a[href],[role="menu"],[role="dialog"],[role="listbox"],[role="combobox"]',
          ),
      );
  const canUseShortcut = (event: KeyboardEvent) => {
    const composing = event.isComposing || event.key === 'Process';
    const hasCommandModifier = event.ctrlKey || event.metaKey || event.altKey;
    return !composing && !hasCommandModifier;
  };

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.code !== 'Space' || !canUseShortcut(event) || navigationInput(event)) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      if (!navigationSpace) {
        navigationSpace = true;
        setAnnotation();
        sendNavigation({ kind: 'space', held: true });
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (event.code !== 'Space' || !navigationSpace) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      navigationSpace = false;
      updateCursor();
      sendNavigation({ kind: 'space', held: false });
    },
    true,
  );
  window.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      navigationClick = false;
      const leftButtonPan = event.button === 0 && (navigationSpace || externalPanMode);
      if (event.button !== 1 && !leftButtonPan) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      navigationPan = {
        pointerId: event.pointerId,
        screenX: event.screenX,
        screenY: event.screenY,
      };
      navigationClick = true;
      setAnnotation();
      document.documentElement.setPointerCapture?.(event.pointerId);
      sendNavigation({ kind: 'pan', phase: 'start', ...navigationPan });
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (event: PointerEvent) => {
      if (!navigationPan || navigationPan.pointerId !== event.pointerId) {
        return;
      }

      reportPointer(event);
      event.preventDefault();
      event.stopImmediatePropagation();
      navigationPan = {
        pointerId: event.pointerId,
        screenX: event.screenX,
        screenY: event.screenY,
      };
      sendNavigation({ kind: 'pan', phase: 'move', ...navigationPan });
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (event: PointerEvent) => {
      if (!navigationPan || navigationPan.pointerId !== event.pointerId) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      const last = { pointerId: event.pointerId, screenX: event.screenX, screenY: event.screenY };
      navigationPan = null;
      updateCursor();
      sendNavigation({ kind: 'pan', phase: 'end', ...last });
      if (document.documentElement.hasPointerCapture?.(event.pointerId)) {
        document.documentElement.releasePointerCapture(event.pointerId);
      }
    },
    true,
  );
  window.addEventListener('pointercancel', cancelNavigation, true);
  window.addEventListener(
    'lostpointercapture',
    () => {
      if (navigationPan) {
        cancelNavigation();
      }
    },
    true,
  );
  window.addEventListener(
    'blur',
    (event) => {
      if (event.target === window) {
        cancelNavigation();
      }
    },
    true,
  );
  window.addEventListener('pagehide', cancelNavigation);
  window.addEventListener(
    'mousedown',
    (event) => {
      if (event.button === 1 || navigationPan) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  window.addEventListener(
    'auxclick',
    (event) => {
      if (event.button === 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  window.addEventListener(
    'click',
    (event) => {
      if (navigationClick) {
        navigationClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  window.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      sendNavigation({
        kind: 'zoom',
        x: Math.max(0, Math.min(1, event.clientX / innerWidth)),
        y: Math.max(0, Math.min(1, event.clientY / innerHeight)),
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
      });
    },
    { capture: true, passive: false },
  );
  let pointerTimer: number | undefined;
  let pointerActive = false;
  let pointerPosition = { x: 0, y: 0 };
  const sendPointer = (point: EmbedPoint | null) =>
    window.parent.postMessage(
      {
        type: 'studio-html-pointer',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
        point,
      },
      '*',
    );
  const clearPointer = () => {
    hoveredShadowRoots = [];
    if (pointerTimer !== undefined) {
      window.clearTimeout(pointerTimer);
      pointerTimer = undefined;
    }
    if (pointerActive) {
      sendPointer(null);
    }
    pointerActive = false;
  };
  const reportPointer = (event: PointerEvent) => {
    const outsideWidth = event.clientX < 0 || event.clientX > window.innerWidth;
    const outsideHeight = event.clientY < 0 || event.clientY > window.innerHeight;
    if (outsideWidth || outsideHeight) {
      clearPointer();
      return;
    }
    pointerPosition = {
      x: event.clientX / window.innerWidth,
      y: event.clientY / window.innerHeight,
    };
    pointerActive = true;
    if (pointerTimer === undefined) {
      pointerTimer = window.setTimeout(() => {
        pointerTimer = undefined;
        sendPointer(pointerPosition);
      }, 16);
    }
  };
  window.addEventListener(
    'pointerout',
    (event) => {
      if (!event.relatedTarget) {
        clearPointer();
        clearAnnotation();
      }
    },
    true,
  );
  window.addEventListener('pointercancel', clearPointer, true);
  window.addEventListener(
    'blur',
    (event) => {
      if (event.target === window) {
        clearPointer();
        clearAnnotation();
      }
    },
    true,
  );
  window.addEventListener('pagehide', () => {
    clearPointer();
    clearAnnotation();
  });
  window.addEventListener('scroll', hideOutline, { capture: true, passive: true });
  window.addEventListener(
    'keydown',
    (event) => {
      const freshDigit = /^[1-9]$/.test(event.key) && !event.repeat && !event.shiftKey;
      if (!enabled || !freshDigit || !canUseShortcut(event)) {
        return;
      }
      if (
        event
          .composedPath()
          .some(
            (node) =>
              node instanceof Element &&
              node.matches(
                'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="menu"],[role="dialog"],[role="listbox"],[role="combobox"]',
              ),
          )
      ) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      window.parent.postMessage(
        {
          type: 'studio-html-tool-shortcut',
          channel: config.channel,
          regionId: config.regionId,
          sourceRevision: config.sourceRevision,
          key: event.key,
        },
        '*',
      );
    },
    true,
  );
  const consumeEscape = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || (!enabled && !event.repeat)) {
        return;
      }

      consumeEscape(event);
      if (!event.repeat && !event.isComposing) {
        if (areaStart) {
          setAnnotation();
        } else if (enabled) {
          sendEscape();
        }
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (event) => {
      if (event.key === 'Escape') {
        consumeEscape(event);
      }
    },
    true,
  );
  const scrollBounds = () => ({
    maxX: Math.min(
      1e7,
      Math.max(
        0,
        Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) -
          window.innerWidth,
      ),
    ),
    maxY: Math.min(
      1e7,
      Math.max(
        0,
        Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0) -
          window.innerHeight,
      ),
    ),
  });
  const reportScroll = () => {
    if (!config.preserveScroll) {
      return;
    }

    const bounds = scrollBounds();
    window.parent.postMessage(
      {
        type: 'studio-html-scroll',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
        x: Math.max(0, Math.min(bounds.maxX, window.scrollX)),
        y: Math.max(0, Math.min(bounds.maxY, window.scrollY)),
        ...bounds,
      },
      '*',
    );
  };
  let scrollTarget: { x: number; y: number } | null = null;
  const restoreScroll = () => {
    if (!config.preserveScroll || !scrollTarget) {
      return;
    }

    const bounds = scrollBounds();
    window.scrollTo(Math.min(scrollTarget.x, bounds.maxX), Math.min(scrollTarget.y, bounds.maxY));
  };
  const isScrollOffset = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e7;
  const receiveScrollRestore = ({ x, y }: Record<string, unknown>) => {
    if (!isScrollOffset(x) || !isScrollOffset(y)) {
      return;
    }

    scrollTarget = { x, y };
    restoreScroll();
  };

  const locationSelector = '[data-studio-id]';
  const hiddenLocation =
    'script,style,template,noscript,[data-studio-runtime],[hidden],[aria-hidden="true"]';
  const clippedOverflow = new Set(['auto', 'scroll', 'hidden', 'clip']);
  let locationSequence = 0;
  let locationIds = new Set<string>();
  let revealLocation: string | undefined;
  let locationFrame = 0;
  let lastLocations = '';
  const observedLocations = new Set<Element>();
  const locationObserver =
    typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleLocations) : undefined;
  const locationMutations = new MutationObserver((records) => {
    if (
      records.some(({ target }) => {
        const element = target instanceof Element ? target : target.parentElement;
        return !element?.closest('[data-studio-runtime]');
      })
    ) {
      scheduleLocations();
    }
  });

  function locationPoint(element: Element) {
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || getComputedStyle(element).visibility === 'hidden') {
      return null;
    }

    const x = Math.min(rect.right, Math.max(rect.left, window.innerWidth - 1));
    const y = rect.top + Math.min(6, rect.height / 2);
    const outsideFrameX = x < 0 || x > window.innerWidth;
    const outsideFrameY = y < 0 || y > window.innerHeight;
    if (outsideFrameX || outsideFrameY) {
      return null;
    }

    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(parent);
      if (clippedOverflow.has(overflowX) || clippedOverflow.has(overflowY)) {
        const { left, right, top, bottom } = parent.getBoundingClientRect();
        const outsideX = clippedOverflow.has(overflowX) && (x < left || x > right);
        const outsideY = clippedOverflow.has(overflowY) && (y < top || y > bottom);
        if (outsideX || outsideY) {
          return null;
        }
      }
    }

    return { x: x / window.innerWidth, y: y / window.innerHeight };
  }

  function reportLocations() {
    locationFrame = 0;
    const nodes = new Map<string, Element | undefined>();
    for (const element of document.querySelectorAll(locationSelector)) {
      const id = element.getAttribute('data-studio-id');
      if (id && locationIds.has(id) && !element.closest(hiddenLocation)) {
        nodes.set(id, nodes.has(id) ? undefined : element);
      }
    }
    const reveal = revealLocation && nodes.get(revealLocation);
    if (reveal) {
      revealLocation = undefined;
      reveal.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
    const points = [...nodes].flatMap(([id, element]) => {
      if (!element) {
        return [];
      }

      if (!observedLocations.has(element)) {
        observedLocations.add(element);
        locationObserver?.observe(element);
      }

      return [{ id, point: locationPoint(element) }];
    });
    const signature = JSON.stringify(points);
    if (signature !== lastLocations) {
      lastLocations = signature;
      window.parent.postMessage(
        {
          type: 'studio-html-annotation-locations',
          channel: config.channel,
          regionId: config.regionId,
          sourceRevision: config.sourceRevision,
          sequence: locationSequence,
          points,
        },
        '*',
      );
    }
  }

  function scheduleLocations() {
    if (!locationFrame && locationIds.size) {
      locationFrame = requestAnimationFrame(reportLocations);
    }
  }

  function receiveLocationRequest({ sequence, nodeIds, reveal }: Record<string, unknown>) {
    const newSequence =
      typeof sequence === 'number' && Number.isSafeInteger(sequence) && sequence > locationSequence;
    const validIds =
      Array.isArray(nodeIds) &&
      nodeIds.length <= 256 &&
      nodeIds.every((id) => typeof id === 'string' && id.length <= 192);

    if (!newSequence || !validIds) {
      return;
    }

    locationSequence = sequence;
    locationIds = new Set(nodeIds);
    revealLocation = typeof reveal === 'string' && locationIds.has(reveal) ? reveal : undefined;
    lastLocations = '';
    locationObserver?.disconnect();
    observedLocations.clear();
    locationMutations.disconnect();
    if (locationIds.size) {
      locationObserver?.observe(document.documentElement);
      if (document.body) {
        locationObserver?.observe(document.body);
      }
      locationMutations.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      scheduleLocations();
    }
  }

  window.addEventListener('scroll', scheduleLocations, { capture: true, passive: true });
  window.addEventListener('resize', scheduleLocations);
  window.addEventListener('load', scheduleLocations, true);
  window.addEventListener('message', (event: MessageEvent) => {
    const { data } = event;
    if (event.source !== window.parent || !data || data.channel !== config.channel) {
      return;
    }
    if (data.regionId !== config.regionId) {
      return;
    }

    switch (data.type) {
      case 'studio-html-track-annotations':
        if (data.sourceRevision === config.sourceRevision) {
          receiveLocationRequest(data);
        }
        return;
      case 'studio-html-scroll-restore':
        if (data.sourceRevision === config.sourceRevision) {
          receiveScrollRestore(data);
        }
        return;
      case 'studio-html-state-update':
        if (Number.isInteger(data.version)) {
          receiveState(data.state ?? null, data.version, data.saveId);
        }
        return;
      case 'studio-html-state-error':
        if (Number.isInteger(data.version)) {
          receiveState(data.state ?? null, data.version);
        }
        showStateError(
          typeof data.message === 'string' ? data.message : '嵌入状态未能保存。',
          data.saveId,
        );

        return;
      case 'studio-html-state-reset':
        if (Number.isInteger(data.version)) {
          submittedStates.clear();
          acknowledgedSequence = saveSequence;
          receiveState(data.state ?? null, data.version);
        }
        return;
      case 'studio-html-mode':
        if (data.sourceRevision === config.sourceRevision) {
          enabled = data.enabled === true;
          config.writable = data.writable === true;
          config.preserveScroll = data.preserveScroll === true;
          externalPanMode = data.panMode === true;
          setAnnotation();
          window.parent.postMessage(
            {
              type: 'studio-html-mode-applied',
              channel: config.channel,
              regionId: config.regionId,
              sourceRevision: config.sourceRevision,
              annotationSequence: data.annotationSequence,
              enabled,
            },
            '*',
          );
        }
    }
  });

  window.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      if (enabled) {
        event.stopImmediatePropagation();
      }
    },
    true,
  );
  window.addEventListener(
    'click',
    (event) => {
      const target = toElement(event.target);
      if (target?.closest('a,area')) {
        event.preventDefault();
      }
      if (!enabled) {
        return;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      const element = semantic(target);
      if (!element || element.closest('[data-studio-runtime]')) {
        return;
      }

      const bounds = element.getBoundingClientRect();
      showOutline(element, bounds);
      send([element], visibleText(element), rectOf(bounds), { x: event.clientX, y: event.clientY });
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (event: PointerEvent) => {
      syncShadowCursor(event);
      reportPointer(event);
      if (!enabled) {
        return;
      }

      event.stopImmediatePropagation();
      if (navigationSpace || externalPanMode) {
        return;
      }

      if (areaStart && area) {
        show(area, {
          x: Math.min(areaStart.x, event.clientX),
          y: Math.min(areaStart.y, event.clientY),
          width: Math.abs(event.clientX - areaStart.x),
          height: Math.abs(event.clientY - areaStart.y),
        });
      } else if (!pointerStart) {
        const element = semantic(toElement(event.target));
        if (element) {
          showOutline(element, element.getBoundingClientRect());
        } else {
          hideOutline();
        }
      }
    },
    true,
  );
  window.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      if (!enabled) {
        return;
      }

      event.stopImmediatePropagation();
      suppressClick = false;
      if (event.button !== 0) {
        event.preventDefault();
        return;
      }
      pointerStart = { x: event.clientX, y: event.clientY };
      hideOutline();
      if (event.shiftKey) {
        event.preventDefault();
        window.getSelection()?.removeAllRanges();
        areaStart = pointerStart;
      }
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (event: PointerEvent) => {
      if (!enabled) {
        return;
      }

      event.stopImmediatePropagation();
      pointerStart = null;
      if (areaStart) {
        event.preventDefault();
        suppressClick = true;
        const box = {
          x: Math.min(areaStart.x, event.clientX),
          y: Math.min(areaStart.y, event.clientY),
          w: Math.abs(event.clientX - areaStart.x),
          h: Math.abs(event.clientY - areaStart.y),
        };
        areaStart = null;
        if (area) {
          area.style.display = 'none';
        }
        if (box.w < 4 || box.h < 4) {
          return;
        }

        const targets = [...document.querySelectorAll('[data-studio-id]')].filter((element) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.left <= box.x + box.w &&
            rect.right >= box.x &&
            rect.top <= box.y + box.h &&
            rect.bottom >= box.y
          );
        });
        const deepest = targets.filter(
          (element) => !targets.some((other) => other !== element && element.contains(other)),
        );
        send(
          deepest,
          deepest.map(visibleText).join('\n'),
          { x: box.x + scrollX, y: box.y + scrollY, w: box.w, h: box.h },
          { x: event.clientX, y: event.clientY },
        );

        return;
      }
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) {
        return;
      }

      const quote = selection.toString();
      if (!quote.trim()) {
        return;
      }

      const range = selection.getRangeAt(0);
      const element = semantic(toElement(range.commonAncestorContainer));
      if (element) {
        suppressClick = true;
        send([element], quote, rectOf(range.getBoundingClientRect()), {
          x: event.clientX,
          y: event.clientY,
        });
      }
    },
    true,
  );
  window.addEventListener(
    'pointercancel',
    (event) => {
      if (enabled) {
        event.stopImmediatePropagation();
        setAnnotation();
      }
    },
    true,
  );
  const blockedEditorEvents = new Set([
    'dblclick',
    'auxclick',
    'contextmenu',
    'dragstart',
    'beforeinput',
    'input',
    'change',
  ]);
  const suppressEditorEvent = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key === 'Escape') {
      return;
    }
    if (!enabled) {
      return;
    }

    event.stopImmediatePropagation();
    const name = event.type;
    const selectingArea = name === 'mousedown' && areaStart;
    const keyboardEvent = name === 'keydown' || name === 'keyup';
    const editingInput =
      keyboardEvent && toElement(event.target)?.closest('input,textarea,select,[contenteditable]');

    if (blockedEditorEvents.has(name) || selectingArea || editingInput) {
      event.preventDefault();
    }
  };

  for (const name of [
    'mousedown',
    'mouseup',
    'mousemove',
    'dblclick',
    'auxclick',
    'contextmenu',
    'dragstart',
    'beforeinput',
    'input',
    'change',
    'keydown',
    'keyup',
    'focus',
    'blur',
    'focusin',
    'focusout',
  ]) {
    window.addEventListener(name, suppressEditorEvent, true);
  }
  window.addEventListener('scroll', reportScroll, { passive: true });
  window.addEventListener('load', () => {
    restoreScroll();
    scrollTarget = null;
  });
  const setup = () => {
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') {
        return;
      }

      if (!event.defaultPrevented && !event.isComposing) {
        sendEscape();
      }
      consumeEscape(event);
    });
    cursorStyle = document.createElement('style');
    cursorStyle.setAttribute('data-studio-runtime', 'annotation-cursor');
    document.head.append(cursorStyle);
    outline = overlay('outline');
    area = overlay('area');
    setAnnotation();
    window.parent.postMessage(
      {
        type: 'studio-html-ready',
        channel: config.channel,
        regionId: config.regionId,
        sourceRevision: config.sourceRevision,
      },
      '*',
    );
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup, { once: true });
  } else {
    setup();
  }
}
