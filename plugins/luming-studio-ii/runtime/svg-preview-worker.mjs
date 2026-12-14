import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);

// src/bootstrap/svg-preview-worker.ts
import { parentPort } from "node:worker_threads";

// src/infrastructure/platform/index.ts
import { DatabaseSync } from "node:sqlite";

// src/infrastructure/platform/managed-service-protocol.ts
var identityRoute = "/studio-private/runtime";
var panelRoute = identityRoute + "/panel";
var handoffRoute = identityRoute + "/handoff";

// src/infrastructure/platform/mcp-files.ts
import { constants } from "node:fs";
import { platform } from "node:os";
var assetFileLimit = 20 * 1024 * 1024;
var windows = platform() === "win32";
var readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

// src/infrastructure/platform/png-renderer/index.ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// ../../../../node_modules/.pnpm/@resvg+resvg-wasm@2.6.2/node_modules/@resvg/resvg-wasm/index.mjs
var wasm;
var heap = new Array(128).fill(void 0);
heap.push(void 0, null, true, false);
var heap_next = heap.length;
function addHeapObject(obj) {
  if (heap_next === heap.length)
    heap.push(heap.length + 1);
  const idx = heap_next;
  heap_next = heap[idx];
  heap[idx] = obj;
  return idx;
}
function getObject(idx) {
  return heap[idx];
}
function dropObject(idx) {
  if (idx < 132)
    return;
  heap[idx] = heap_next;
  heap_next = idx;
}
function takeObject(idx) {
  const ret = getObject(idx);
  dropObject(idx);
  return ret;
}
var WASM_VECTOR_LEN = 0;
var cachedUint8Memory0 = null;
function getUint8Memory0() {
  if (cachedUint8Memory0 === null || cachedUint8Memory0.byteLength === 0) {
    cachedUint8Memory0 = new Uint8Array(wasm.memory.buffer);
  }
  return cachedUint8Memory0;
}
var cachedTextEncoder = typeof TextEncoder !== "undefined" ? new TextEncoder("utf-8") : { encode: () => {
  throw Error("TextEncoder not available");
} };
var encodeString = typeof cachedTextEncoder.encodeInto === "function" ? function(arg, view) {
  return cachedTextEncoder.encodeInto(arg, view);
} : function(arg, view) {
  const buf = cachedTextEncoder.encode(arg);
  view.set(buf);
  return {
    read: arg.length,
    written: buf.length
  };
};
function passStringToWasm0(arg, malloc, realloc) {
  if (realloc === void 0) {
    const buf = cachedTextEncoder.encode(arg);
    const ptr2 = malloc(buf.length, 1) >>> 0;
    getUint8Memory0().subarray(ptr2, ptr2 + buf.length).set(buf);
    WASM_VECTOR_LEN = buf.length;
    return ptr2;
  }
  let len = arg.length;
  let ptr = malloc(len, 1) >>> 0;
  const mem = getUint8Memory0();
  let offset = 0;
  for (; offset < len; offset++) {
    const code = arg.charCodeAt(offset);
    if (code > 127)
      break;
    mem[ptr + offset] = code;
  }
  if (offset !== len) {
    if (offset !== 0) {
      arg = arg.slice(offset);
    }
    ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
    const view = getUint8Memory0().subarray(ptr + offset, ptr + len);
    const ret = encodeString(arg, view);
    offset += ret.written;
    ptr = realloc(ptr, len, offset, 1) >>> 0;
  }
  WASM_VECTOR_LEN = offset;
  return ptr;
}
function isLikeNone(x) {
  return x === void 0 || x === null;
}
var cachedInt32Memory0 = null;
function getInt32Memory0() {
  if (cachedInt32Memory0 === null || cachedInt32Memory0.byteLength === 0) {
    cachedInt32Memory0 = new Int32Array(wasm.memory.buffer);
  }
  return cachedInt32Memory0;
}
var cachedTextDecoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { ignoreBOM: true, fatal: true }) : { decode: () => {
  throw Error("TextDecoder not available");
} };
if (typeof TextDecoder !== "undefined") {
  cachedTextDecoder.decode();
}
function getStringFromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return cachedTextDecoder.decode(getUint8Memory0().subarray(ptr, ptr + len));
}
function _assertClass(instance, klass) {
  if (!(instance instanceof klass)) {
    throw new Error(`expected instance of ${klass.name}`);
  }
  return instance.ptr;
}
function handleError(f, args) {
  try {
    return f.apply(this, args);
  } catch (e) {
    wasm.__wbindgen_exn_store(addHeapObject(e));
  }
}
var BBoxFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_bbox_free(ptr >>> 0));
var BBox = class _BBox {
  static __wrap(ptr) {
    ptr = ptr >>> 0;
    const obj = Object.create(_BBox.prototype);
    obj.__wbg_ptr = ptr;
    BBoxFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    BBoxFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_bbox_free(ptr);
  }
  /**
  * @returns {number}
  */
  get x() {
    const ret = wasm.__wbg_get_bbox_x(this.__wbg_ptr);
    return ret;
  }
  /**
  * @param {number} arg0
  */
  set x(arg0) {
    wasm.__wbg_set_bbox_x(this.__wbg_ptr, arg0);
  }
  /**
  * @returns {number}
  */
  get y() {
    const ret = wasm.__wbg_get_bbox_y(this.__wbg_ptr);
    return ret;
  }
  /**
  * @param {number} arg0
  */
  set y(arg0) {
    wasm.__wbg_set_bbox_y(this.__wbg_ptr, arg0);
  }
  /**
  * @returns {number}
  */
  get width() {
    const ret = wasm.__wbg_get_bbox_width(this.__wbg_ptr);
    return ret;
  }
  /**
  * @param {number} arg0
  */
  set width(arg0) {
    wasm.__wbg_set_bbox_width(this.__wbg_ptr, arg0);
  }
  /**
  * @returns {number}
  */
  get height() {
    const ret = wasm.__wbg_get_bbox_height(this.__wbg_ptr);
    return ret;
  }
  /**
  * @param {number} arg0
  */
  set height(arg0) {
    wasm.__wbg_set_bbox_height(this.__wbg_ptr, arg0);
  }
};
var RenderedImageFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_renderedimage_free(ptr >>> 0));
var RenderedImage = class _RenderedImage {
  static __wrap(ptr) {
    ptr = ptr >>> 0;
    const obj = Object.create(_RenderedImage.prototype);
    obj.__wbg_ptr = ptr;
    RenderedImageFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    RenderedImageFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_renderedimage_free(ptr);
  }
  /**
  * Get the PNG width
  * @returns {number}
  */
  get width() {
    const ret = wasm.renderedimage_width(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
  * Get the PNG height
  * @returns {number}
  */
  get height() {
    const ret = wasm.renderedimage_height(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
  * Write the image data to Uint8Array
  * @returns {Uint8Array}
  */
  asPng() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.renderedimage_asPng(retptr, this.__wbg_ptr);
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      var r2 = getInt32Memory0()[retptr / 4 + 2];
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
  * Get the RGBA pixels of the image
  * @returns {Uint8Array}
  */
  get pixels() {
    const ret = wasm.renderedimage_pixels(this.__wbg_ptr);
    return takeObject(ret);
  }
};
var ResvgFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_resvg_free(ptr >>> 0));
var Resvg = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    ResvgFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_resvg_free(ptr);
  }
  /**
  * @param {Uint8Array | string} svg
  * @param {string | undefined} [options]
  * @param {Array<any> | undefined} [custom_font_buffers]
  */
  constructor(svg, options, custom_font_buffers) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      var ptr0 = isLikeNone(options) ? 0 : passStringToWasm0(options, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
      var len0 = WASM_VECTOR_LEN;
      wasm.resvg_new(retptr, addHeapObject(svg), ptr0, len0, isLikeNone(custom_font_buffers) ? 0 : addHeapObject(custom_font_buffers));
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      var r2 = getInt32Memory0()[retptr / 4 + 2];
      if (r2) {
        throw takeObject(r1);
      }
      this.__wbg_ptr = r0 >>> 0;
      return this;
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
  * Get the SVG width
  * @returns {number}
  */
  get width() {
    const ret = wasm.resvg_width(this.__wbg_ptr);
    return ret;
  }
  /**
  * Get the SVG height
  * @returns {number}
  */
  get height() {
    const ret = wasm.resvg_height(this.__wbg_ptr);
    return ret;
  }
  /**
  * Renders an SVG in Wasm
  * @returns {RenderedImage}
  */
  render() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.resvg_render(retptr, this.__wbg_ptr);
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      var r2 = getInt32Memory0()[retptr / 4 + 2];
      if (r2) {
        throw takeObject(r1);
      }
      return RenderedImage.__wrap(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
  * Output usvg-simplified SVG string
  * @returns {string}
  */
  toString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.resvg_toString(retptr, this.__wbg_ptr);
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      deferred1_0 = r0;
      deferred1_1 = r1;
      return getStringFromWasm0(r0, r1);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
  }
  /**
  * Calculate a maximum bounding box of all visible elements in this SVG.
  *
  * Note: path bounding box are approx values.
  * @returns {BBox | undefined}
  */
  innerBBox() {
    const ret = wasm.resvg_innerBBox(this.__wbg_ptr);
    return ret === 0 ? void 0 : BBox.__wrap(ret);
  }
  /**
  * Calculate a maximum bounding box of all visible elements in this SVG.
  * This will first apply transform.
  * Similar to `SVGGraphicsElement.getBBox()` DOM API.
  * @returns {BBox | undefined}
  */
  getBBox() {
    const ret = wasm.resvg_getBBox(this.__wbg_ptr);
    return ret === 0 ? void 0 : BBox.__wrap(ret);
  }
  /**
  * Use a given `BBox` to crop the svg. Currently this method simply changes
  * the viewbox/size of the svg and do not move the elements for simplicity
  * @param {BBox} bbox
  */
  cropByBBox(bbox) {
    _assertClass(bbox, BBox);
    wasm.resvg_cropByBBox(this.__wbg_ptr, bbox.__wbg_ptr);
  }
  /**
  * @returns {Array<any>}
  */
  imagesToResolve() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.resvg_imagesToResolve(retptr, this.__wbg_ptr);
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      var r2 = getInt32Memory0()[retptr / 4 + 2];
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
  * @param {string} href
  * @param {Uint8Array} buffer
  */
  resolveImage(href, buffer) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passStringToWasm0(href, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
      const len0 = WASM_VECTOR_LEN;
      wasm.resvg_resolveImage(retptr, this.__wbg_ptr, ptr0, len0, addHeapObject(buffer));
      var r0 = getInt32Memory0()[retptr / 4 + 0];
      var r1 = getInt32Memory0()[retptr / 4 + 1];
      if (r1) {
        throw takeObject(r0);
      }
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
};
async function __wbg_load(module, imports) {
  if (typeof Response === "function" && module instanceof Response) {
    if (typeof WebAssembly.instantiateStreaming === "function") {
      try {
        return await WebAssembly.instantiateStreaming(module, imports);
      } catch (e) {
        if (module.headers.get("Content-Type") != "application/wasm") {
          console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);
        } else {
          throw e;
        }
      }
    }
    const bytes = await module.arrayBuffer();
    return await WebAssembly.instantiate(bytes, imports);
  } else {
    const instance = await WebAssembly.instantiate(module, imports);
    if (instance instanceof WebAssembly.Instance) {
      return { instance, module };
    } else {
      return instance;
    }
  }
}
function __wbg_get_imports() {
  const imports = {};
  imports.wbg = {};
  imports.wbg.__wbg_new_28c511d9baebfa89 = function(arg0, arg1) {
    const ret = new Error(getStringFromWasm0(arg0, arg1));
    return addHeapObject(ret);
  };
  imports.wbg.__wbindgen_memory = function() {
    const ret = wasm.memory;
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_buffer_12d079cc21e14bdb = function(arg0) {
    const ret = getObject(arg0).buffer;
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_newwithbyteoffsetandlength_aa4a17c33a06e5cb = function(arg0, arg1, arg2) {
    const ret = new Uint8Array(getObject(arg0), arg1 >>> 0, arg2 >>> 0);
    return addHeapObject(ret);
  };
  imports.wbg.__wbindgen_object_drop_ref = function(arg0) {
    takeObject(arg0);
  };
  imports.wbg.__wbg_new_63b92bc8671ed464 = function(arg0) {
    const ret = new Uint8Array(getObject(arg0));
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_values_839f3396d5aac002 = function(arg0) {
    const ret = getObject(arg0).values();
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_next_196c84450b364254 = function() {
    return handleError(function(arg0) {
      const ret = getObject(arg0).next();
      return addHeapObject(ret);
    }, arguments);
  };
  imports.wbg.__wbg_done_298b57d23c0fc80c = function(arg0) {
    const ret = getObject(arg0).done;
    return ret;
  };
  imports.wbg.__wbg_value_d93c65011f51a456 = function(arg0) {
    const ret = getObject(arg0).value;
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_instanceof_Uint8Array_2b3bbecd033d19f6 = function(arg0) {
    let result;
    try {
      result = getObject(arg0) instanceof Uint8Array;
    } catch (_) {
      result = false;
    }
    const ret = result;
    return ret;
  };
  imports.wbg.__wbindgen_string_get = function(arg0, arg1) {
    const obj = getObject(arg1);
    const ret = typeof obj === "string" ? obj : void 0;
    var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    var len1 = WASM_VECTOR_LEN;
    getInt32Memory0()[arg0 / 4 + 1] = len1;
    getInt32Memory0()[arg0 / 4 + 0] = ptr1;
  };
  imports.wbg.__wbg_new_16b304a2cfa7ff4a = function() {
    const ret = new Array();
    return addHeapObject(ret);
  };
  imports.wbg.__wbindgen_string_new = function(arg0, arg1) {
    const ret = getStringFromWasm0(arg0, arg1);
    return addHeapObject(ret);
  };
  imports.wbg.__wbg_push_a5b05aedc7234f9f = function(arg0, arg1) {
    const ret = getObject(arg0).push(getObject(arg1));
    return ret;
  };
  imports.wbg.__wbg_length_c20a40f15020d68a = function(arg0) {
    const ret = getObject(arg0).length;
    return ret;
  };
  imports.wbg.__wbg_set_a47bac70306a19a7 = function(arg0, arg1, arg2) {
    getObject(arg0).set(getObject(arg1), arg2 >>> 0);
  };
  imports.wbg.__wbindgen_throw = function(arg0, arg1) {
    throw new Error(getStringFromWasm0(arg0, arg1));
  };
  return imports;
}
function __wbg_init_memory(imports, maybe_memory) {
}
function __wbg_finalize_init(instance, module) {
  wasm = instance.exports;
  __wbg_init.__wbindgen_wasm_module = module;
  cachedInt32Memory0 = null;
  cachedUint8Memory0 = null;
  return wasm;
}
async function __wbg_init(input) {
  if (wasm !== void 0)
    return wasm;
  if (typeof input === "undefined") {
    input = new URL("index_bg.wasm", void 0);
  }
  const imports = __wbg_get_imports();
  if (typeof input === "string" || typeof Request === "function" && input instanceof Request || typeof URL === "function" && input instanceof URL) {
    input = fetch(input);
  }
  __wbg_init_memory(imports);
  const { instance, module } = await __wbg_load(await input, imports);
  return __wbg_finalize_init(instance, module);
}
var dist_default = __wbg_init;
var initialized = false;
var initWasm = async (module_or_path) => {
  if (initialized) {
    throw new Error("Already initialized. The `initWasm()` function can be used only once.");
  }
  await dist_default(await module_or_path);
  initialized = true;
};
var Resvg2 = class extends Resvg {
  /**
   * @param {Uint8Array | string} svg
   * @param {ResvgRenderOptions | undefined} options
   */
  constructor(svg, options) {
    if (!initialized)
      throw new Error("Wasm has not been initialized. Call `initWasm()` function.");
    const font = options?.font;
    if (!!font && isCustomFontsOptions(font)) {
      const serializableOptions = {
        ...options,
        font: {
          ...font,
          fontBuffers: void 0
        }
      };
      super(svg, JSON.stringify(serializableOptions), font.fontBuffers);
    } else {
      super(svg, JSON.stringify(options));
    }
  }
};
function isCustomFontsOptions(value) {
  return Object.prototype.hasOwnProperty.call(value, "fontBuffers");
}

// src/infrastructure/platform/png-renderer/index.ts
var maxSide = 16384;
var maxPixels = 32e6;
var maxStaticMarkup = 32 * 1024 * 1024;
var renderer;
var fonts;
function fileMissing(error) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
async function readOptional(path2) {
  try {
    return await readFile(path2);
  } catch (error) {
    if (!fileMissing(error)) {
      throw error;
    }
    return void 0;
  }
}
async function initialize() {
  const bundled = await readOptional(new URL("./resvg.wasm", import.meta.url));
  const source = bundled ?? await readFile(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm")));
  await initWasm(source);
}
function fontConfiguration() {
  if (process.platform === "win32") {
    const directory = join(process.env.WINDIR ?? "C:\\Windows", "Fonts");
    const paths2 = ["msyh.ttc", "segoeui.ttf", "consola.ttf"].map((name) => join(directory, name));
    return { paths: paths2, defaultFontFamily: "Microsoft YaHei" };
  }
  if (process.platform === "darwin") {
    const paths2 = [
      "/System/Library/Fonts/PingFang.ttc",
      "/System/Library/Fonts/Supplemental/Arial.ttf"
    ];
    return {
      paths: paths2,
      defaultFontFamily: "PingFang SC",
      fallback: { path: "/System/Library/Fonts/Hiragino Sans GB.ttc", family: "Hiragino Sans GB" }
    };
  }
  const paths = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
  ];
  return { paths, defaultFontFamily: "DejaVu Sans" };
}
async function readFonts() {
  const { paths, defaultFontFamily, fallback } = fontConfiguration();
  const [primary, ...additional] = await Promise.all(paths.map(readOptional));
  const replacement = !primary && fallback ? await readOptional(fallback.path) : void 0;
  return {
    defaultFontFamily: replacement && fallback ? fallback.family : defaultFontFamily,
    fontBuffers: [primary ?? replacement, ...additional].flatMap((bytes) => bytes ? [bytes] : [])
  };
}
function validImageSize(width, height) {
  const validWidth = width > 0 && width <= maxSide;
  const validHeight = height > 0 && height <= maxSide;
  return validWidth && validHeight && width * height <= maxPixels;
}
function canvasSize(svg) {
  const dimensions2 = /^<svg [^>]*\bwidth="([^"]+)" height="([^"]+)"/u.exec(svg);
  const width = Number(dimensions2?.[1]);
  const height = Number(dimensions2?.[2]);
  return validImageSize(Math.ceil(width), Math.ceil(height)) ? { width, height } : void 0;
}
async function openSvg(svg, requireFont, edge) {
  const size = canvasSize(svg);
  if (!size) {
    return void 0;
  }
  renderer ??= initialize();
  fonts ??= readFonts();
  const [{ fontBuffers, defaultFontFamily }] = await Promise.all([fonts, renderer]);
  if (requireFont && fontBuffers.length === 0 && /<text\b/u.test(svg)) {
    throw new Error("PNG export requires a readable system font for its text.");
  }
  const needsFonts = edge === void 0 || /<(?:text|tspan|textPath|use|image)\b/u.test(svg);
  return new Resvg2(svg, {
    font: { fontBuffers: needsFonts ? fontBuffers : [], defaultFontFamily },
    fitTo: edge === void 0 ? void 0 : { mode: size.width >= size.height ? "width" : "height", value: edge }
  });
}
function renderPngBytes(resvg) {
  try {
    if (!validImageSize(resvg.width, resvg.height)) {
      return void 0;
    }
    const image = resvg.render();
    try {
      return Uint8Array.from(image.asPng());
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}
async function renderSvgPreviewPng(svg, edge) {
  const resvg = await openSvg(svg, true, edge);
  return resvg && renderPngBytes(resvg);
}

// src/infrastructure/platform/svg-preview/index.ts
import { platform as platform2, release } from "node:os";

// src/infrastructure/platform/svg-preview/files.ts
var maximumPngBytes = 512 * 1024;
var maximumCacheBytes = 256 * 1024 * 1024;

// src/infrastructure/platform/svg-preview/index.ts
var namespace = JSON.stringify(["svg-preview-1", platform2(), release()]);

// src/modules/whiteboard/domain/export-types.ts
var maxExportFileBytes = 32 * 1024 * 1024;
var maxBoardBackupBytes = 128 * 1024 * 1024;
var maxBoardBackupAssetBytes = 20 * 1024 * 1024;

// src/modules/whiteboard/domain/section.ts
var radiansPerDegree = Math.PI / 180;

// ../../packages/whiteboard-shared/src/stickers.ts
var yellow = "#f5c75e";
var orange = "#e99662";
var red = "#e87970";
var blue = "#8eb5dc";
var green = "#b3c894";
var pink = "#e9a9c7";
var purple = "#bab0da";
function path(d, fill = "none") {
  return { kind: "path", d, fill };
}
function circle(cx, cy, r, fill) {
  return { kind: "circle", cx, cy, r, fill };
}
function rect(x, y, width, height, fill, rx = 1) {
  return { kind: "rect", x, y, width, height, rx, fill };
}
function sticker(id, label, keywords, ...graphics) {
  return { id, label, keywords, graphics };
}
var definitions = [
  sticker(
    "smile",
    "\u7B11\u8138",
    "smile happy \u5F00\u5FC3 \u8868\u60C5",
    circle(12, 12, 9, yellow),
    path("M7 10q1-3 3 0m4 0q1-3 3 0M7 13h10q-1 6-5 6t-5-6Z", "#fff1be")
  ),
  sticker("plus", "\u52A0\u53F7", "plus add \u6DFB\u52A0 \u6B63\u5411", path("M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z", green)),
  sticker(
    "thumbs-up",
    "\u8D5E\u540C",
    "thumbs up agree good like \u8D5E \u70B9\u8D5E",
    path("M8 10c3-1 4-4 5-7 3 0 3 3 1 6h5q3 0 2 3l-2 8H8ZM3 10h5v10H3Z", yellow),
    path("M16 12h5m-6 4h5")
  ),
  sticker(
    "thumbs-down",
    "\u4E0D\u8D5E\u540C",
    "thumbs down disagree \u4E0D\u540C\u610F \u53CD\u5BF9",
    path("M8 14c3 1 4 4 5 7 3 0 3-3 1-6h5q3 0 2-3l-2-8H8ZM3 4h5v10H3Z", yellow),
    path("M16 12h5m-6-4h5")
  ),
  sticker(
    "heart",
    "\u7231\u5FC3",
    "heart love \u559C\u6B22 \u5173\u5FC3",
    path("M12 21C8 18 3 14 3 9 3 3 9 2 12 7c3-5 9-4 9 2 0 5-5 9-9 12Z", red)
  ),
  sticker(
    "wave",
    "\u6325\u624B",
    "wave hand hello \u4F60\u597D \u62DB\u547C",
    path(
      "m7 20-3-8q0-2 2-1l2 3-2-8q0-2 2-1l2 7V4q1-2 2 0v8l2-7q2-1 2 1l-1 7 2-4q2-1 2 1l-2 8q-3 5-10 2Z",
      yellow
    ),
    path("M3 5 5 3m14 1 2 2M2 8H1")
  ),
  sticker(
    "clap",
    "\u9F13\u638C",
    "clap applause hands \u652F\u6301 \u62CD\u624B",
    path("M4 20V9q1-2 2 0v5-8q1-2 2 0v7-9q1-2 2 0v9-7q1-2 2 0v9l2-3q2-1 2 1l-3 7Z", yellow),
    path("m14 20 4-7V7q2-2 2 0v13ZM5 2 4 1m10 2 1-2m6 3 1-1", "#f7d98b")
  ),
  sticker(
    "handshake",
    "\u63E1\u624B",
    "handshake agree partnership \u5408\u4F5C \u5171\u8BC6",
    path("m2 9 5-5 5 2 5-2 5 5-4 7-5 4-8-5Z", yellow),
    path("m8 9 4-3 4 3q0 3-3 2l-2-1-3 3m1 4 2-2m1 4 2-2m1 0 2-2")
  ),
  sticker(
    "heart-hand",
    "\u7528\u5FC3\u652F\u6301",
    "care heart support \u5173\u6000 \u611F\u8C22",
    path("M11 12C7 10 5 8 5 5q2-4 6 0 4-4 6 0 1 3-6 7Z", red),
    path("M3 15h4l4 2h6q2-1 1-3l3-1q2 4-3 7H6l-3 1Z", pink)
  ),
  sticker(
    "bulb",
    "\u60F3\u6CD5",
    "lightbulb idea insight \u7075\u611F \u70B9\u5B50",
    path("M8 16c0-3-4-4-3-8 1-7 13-7 14 0 1 4-3 5-3 8ZM8 17h8v4H8Z", "#f8dda0"),
    path("m10 15-1-6 3 2 3-2-1 6M9 19h6")
  ),
  sticker(
    "question",
    "\u95EE\u9898",
    "question help why \u7591\u95EE \u5E2E\u52A9",
    circle(12, 12, 9, purple),
    path("M9 8q0-4 4-3 5 2 0 6-2 1-1 4m0 3h.1")
  ),
  sticker(
    "alert",
    "\u63D0\u9192",
    "alert warning caution \u6CE8\u610F \u98CE\u9669 \u8B66\u544A",
    path("M12 3 22 21H2Z", yellow),
    path("M12 8v6"),
    circle(12, 17.5, 0.65, "#273443")
  ),
  sticker(
    "check",
    "\u5B8C\u6210",
    "check done yes success \u6210\u529F \u901A\u8FC7 \u5BF9\u52FE",
    rect(4, 4, 16, 16, green, 2),
    path("m7 11 4 4L22 5")
  ),
  sticker(
    "cross",
    "\u53D6\u6D88",
    "cross no cancel stop \u62D2\u7EDD \u9519\u8BEF \u5173\u95ED",
    circle(12, 12, 9, red),
    path("m8 8 8 8m0-8-8 8")
  ),
  sticker(
    "flag",
    "\u65D7\u5E1C",
    "flag milestone mark \u91CC\u7A0B\u7891 \u6807\u8BB0",
    path("M5 21V3m1 1h15l-4 6 4 5H6Z", red),
    circle(5, 3, 1.5, "#f7eee7")
  ),
  sticker(
    "bolt",
    "\u95EA\u7535",
    "bolt lightning zap fast \u5FEB\u901F \u80FD\u91CF",
    path("m14 2-11 12h7l-1 8L22 9h-8Z", yellow)
  ),
  sticker(
    "pin",
    "\u5730\u70B9",
    "pin location map \u5B9A\u4F4D \u4F4D\u7F6E",
    path("M12 22C8 16 4 13 4 9a8 8 0 0 1 16 0c0 4-4 7-8 13Z", red),
    circle(12, 9, 3, "#f4aa9f")
  ),
  sticker(
    "search",
    "\u53D1\u73B0",
    "search find discover \u641C\u7D22 \u67E5\u627E \u653E\u5927\u955C",
    circle(9, 9, 6.5, blue),
    path("m14 13 8 7-3 3-7-8Z", "#b9d5ec")
  ),
  sticker(
    "key",
    "\u94A5\u5319",
    "key access important \u5173\u952E \u6743\u9650",
    path("M14 11a6 6 0 1 0-5 4v6h4v-3h3v-3h-3Z", yellow),
    circle(8, 8, 2.5, "#f8e1aa")
  ),
  sticker(
    "party",
    "\u5E86\u795D",
    "party celebrate confetti \u5F69\u5E26 \u795D\u8D3A",
    path("M4 21 7 7l10 10Z", pink),
    path("m11 5 2-3m4 7 4-1m-7 5 5-6m1 9 3 2M7 3l1 1"),
    circle(18, 3, 1, yellow),
    circle(22, 12, 1, blue)
  ),
  sticker(
    "trophy",
    "\u5956\u676F",
    "trophy win award \u51A0\u519B \u5956\u52B1",
    path("M7 3h10v9q-1 5-5 5t-5-5Zm3 14h4v3h-4ZM7 21h10M7 5H3q0 8 5 7M17 5h4q0 8-5 7", yellow)
  ),
  sticker(
    "crown",
    "\u7687\u51A0",
    "crown royal best \u7B2C\u4E00 \u4F18\u79C0",
    path("M5 20 3 7l6 5 3-9 3 9 6-5-2 13Z", yellow),
    circle(3, 6, 1.4, "#f8e1aa"),
    circle(12, 3, 1.4, "#f8e1aa"),
    circle(21, 6, 1.4, "#f8e1aa")
  ),
  sticker(
    "gift",
    "\u793C\u7269",
    "gift present thanks \u8D60\u793C \u60CA\u559C",
    rect(4, 10, 16, 11, red),
    rect(3, 7, 18, 4, "#f2a79b"),
    path("M12 7v14M12 7C3 8 4 1 8 3l4 4Zm0 0c9 1 8-6 4-4Z", "#f1b1bd")
  ),
  sticker(
    "clock",
    "\u65F6\u949F",
    "clock time deadline \u65F6\u95F4 \u622A\u6B62",
    circle(12, 12, 9, blue),
    path("M12 6v7h5")
  ),
  sticker(
    "calendar",
    "\u65E5\u5386",
    "calendar date plan \u65E5\u671F \u8BA1\u5212",
    rect(3, 5, 18, 16, red, 2),
    path("M3 10h18M8 3v5m8-5v5M8 10v11m8-11v11M3 15h18")
  ),
  sticker(
    "hourglass",
    "\u6C99\u6F0F",
    "hourglass wait patience \u7B49\u5F85 \u5012\u8BA1\u65F6",
    path("M5 3h14c0 6-2 6-5 9 3 3 5 3 5 9H5c0-6 2-6 5-9-3-3-5-3-5-9Z", "#f9e8ba"),
    path("M6 6h12l-6 5Zm0 13 6-6 6 6Z", yellow),
    path("M4 2h16M4 22h16")
  ),
  sticker(
    "messages",
    "\u8BA8\u8BBA",
    "messages chat discuss \u5BF9\u8BDD \u6C9F\u901A",
    path("M14 17H7l-4 3v-7a7 7 0 1 1 11 4Z", blue),
    path("M14 10q8-2 8 5v7l-4-2q-7 1-8-5Z", "#aecbe5")
  ),
  sticker(
    "megaphone",
    "\u516C\u544A",
    "megaphone announce broadcast \u5BA3\u5E03 \u901A\u77E5",
    path("m3 10 13-6v16L3 14Zm3 5 2 6h4l-2-7Z", orange),
    path("M18 8q4 4 0 8m2-10q6 6 0 12")
  ),
  sticker(
    "pencil",
    "\u94C5\u7B14",
    "pencil edit write \u7F16\u8F91 \u4E66\u5199",
    path("m4 15 11-12q2-2 5 1t1 4L9 20l-7 2Z", yellow),
    path("m14 4 6 6M4 15l5 5m-6 1 2-5"),
    path("m3 22 5-1 4 1 3-2 4 1 3-2")
  ),
  sticker(
    "chart",
    "\u589E\u957F\u56FE\u8868",
    "chart growth graph mountain \u6570\u636E \u8FDB\u5C55",
    path("M3 21V4h3v14h15v3Z", purple),
    path("m7 15 4-5 4 2 6-8v14H7Z", green),
    path("m16 4 5-1 1 5")
  ),
  sticker(
    "trending-up",
    "\u5411\u4E0A\u8D8B\u52BF",
    "trending up progress improve \u63D0\u5347 \u8D8B\u52BF",
    path("M3 21V13h5v-4h5V5h6V2l4 5-4 5V9h-3v5h-5v4H7v3Z", purple)
  ),
  sticker(
    "send",
    "\u7EB8\u98DE\u673A",
    "send paper plane launch \u53D1\u9001 \u51FA\u53D1",
    path("M2 8 22 2l-6 20-5-8Z", blue),
    path("m3 8 8 6L22 2M11 14l-1 7 6-5")
  ),
  sticker(
    "sun",
    "\u592A\u9633",
    "sun bright day \u9633\u5149 \u660E\u4EAE",
    path("m12 1 2 5 4-3-1 5 5 1-4 4 4 3-5 1 1 5-5-3-3 4-1-5-5 1 3-5-4-3 5-1-1-5 5 3Z", "#f7dc8a"),
    circle(12, 12, 4.5, yellow)
  ),
  sticker(
    "sprout",
    "\u840C\u82BD",
    "sprout plant grow \u65B0\u82BD \u6210\u957F",
    path("M12 22V11M12 13C1 13 1 3 6 5c6 0 6 8 6 8Zm0-2C12 0 23 1 22 6c-1 6-10 5-10 5Z", green),
    path("M5 22h14")
  ),
  sticker(
    "flower",
    "\u82B1\u6735",
    "flower bloom beauty \u9C9C\u82B1 \u7EFD\u653E",
    path("M12 22V9m0 8q-9 0-9-6 7-1 9 6Zm0 3q9-1 9-7-7-1-9 7Z", green),
    path("M12 3q4-4 5 1 5-1 3 4 2 4-4 4-3 4-5-1-6 0-4-4-3-4 1-5Z", pink),
    circle(13, 6.5, 2, "#f6d58a")
  ),
  sticker(
    "coffee",
    "\u5496\u5561",
    "coffee break cup \u4F11\u606F \u5496\u5561\u676F",
    path("M4 8h13v9q-1 4-6 4t-7-4Zm13 1h3q4 5-3 7Z", "#c8a589"),
    path("M2 22h18M7 5q-2-2 0-4m5 4q-2-2 0-4")
  ),
  sticker(
    "piggy-bank",
    "\u50A8\u84C4\u7F50",
    "piggy bank save money \u5B58\u94B1 \u9884\u7B97",
    path("M6 7q-2-5 3-3l2 2q9-2 9 5l3 1v5l-4 1v4h-4v-3H9v3H5v-5Q0 15 3 10L1 8q3-2 5-1Z", pink),
    path("M10 8h5"),
    circle(18, 11, 0.6, "#273443")
  ),
  sticker(
    "arrow-right",
    "\u5411\u53F3",
    "arrow right next forward \u4E0B\u4E00\u6B65 \u524D\u8FDB",
    path("M3 9h11V3l8 9-8 9v-6H3Z", blue)
  ),
  sticker("arrow-up", "\u5411\u4E0A", "arrow up top \u4E0A\u5347 \u9876\u90E8", path("M9 22V11H3l9-9 9 9h-6v11Z", green)),
  sticker(
    "repeat",
    "\u5FAA\u73AF",
    "repeat loop cycle \u8FED\u4EE3 \u5FAA\u73AF",
    path("M5 9q1-7 10-5l2-2v6h-6l2-2q-5-1-6 4ZM19 15q-1 7-10 5l-2 2v-6h6l-2 2q5 1 6-4Z", green)
  ),
  sticker(
    "target",
    "\u76EE\u6807",
    "target aim focus \u4E13\u6CE8 \u9776\u5FC3",
    circle(12, 12, 9, red),
    circle(12, 12, 6, "#f9e8db"),
    circle(12, 12, 3, red),
    path("m12 12 9-9m-5 0h5v5")
  ),
  sticker(
    "rocket",
    "\u706B\u7BAD",
    "rocket launch release \u53D1\u5E03 \u542F\u52A8",
    path("M9 16 5 19l-1-7 4-3m7 6 0 5-6 1 3-4", orange),
    path("M7 15Q7 3 21 2q1 13-11 15Z", blue),
    circle(15, 8, 2.5, "#dcebf5"),
    path("m7 17-4 4 5-1", yellow)
  )
];
var byId = new Map(definitions.map((definition) => [definition.id, definition]));
var stickerCatalog = definitions.map(
  ({ id, label, keywords }) => ({
    id,
    label,
    keywords
  })
);

// ../../packages/contracts/src/svg-image.ts
var maximumElements = 4096;
var maximumAttributes = 256;
var maximumDepth = 128;
var maximumSide = 16384;
var maximumPixels = 32e6;
var namespace2 = "http://www.w3.org/2000/svg";
var xlinkNamespace = "http://www.w3.org/1999/xlink";
var xmlDeclaration = /^\s*<\?xml\s+version\s*=\s*(['"])1\.0\1(?:\s+encoding\s*=\s*(['"])UTF-8\2)?(?:\s+standalone\s*=\s*(['"])(?:yes|no)\3)?\s*\?>/iu;
var localReference = /^#[A-Za-z_][\w.:-]*$/u;
var localPaint = /url\(\s*(?:"#[A-Za-z_][\w.:-]*"|'#[A-Za-z_][\w.:-]*'|#[A-Za-z_][\w.:-]*)\s*\)/giu;
var unsafeReference = /[\\@&]|\b(?:https?|file|data|javascript|blob|ftp):|\/\/|\burl\s*\(/iu;
var textEntity = /&(?:amp|lt|gt|quot|apos|#(\d{1,7})|#x([\da-fA-F]{1,6}));/gu;
var invalidXmlCharacters = new RegExp("(?:(?![\\t\\n\\r])\\p{Cc}|[\\ufffe\\uffff])", "u");
var xmlWhitespace = /[\t\n\r ]*/uy;
var absoluteDimension = /^(\d+(?:\.\d+)?|\.\d+)(?:px)?$/u;
var svgElements = /* @__PURE__ */ new Set([
  "svg",
  "g",
  "defs",
  "path",
  "rect",
  "line",
  "polyline",
  "polygon",
  "circle",
  "ellipse",
  "text",
  "tspan",
  "textPath",
  "title",
  "desc",
  "style",
  "symbol",
  "use",
  "marker",
  "mask",
  "clipPath",
  "pattern",
  "linearGradient",
  "radialGradient",
  "stop",
  "filter",
  "feGaussianBlur",
  "feColorMatrix",
  "feOffset",
  "feMerge",
  "feMergeNode",
  "feBlend",
  "feComposite",
  "feFlood",
  "feDropShadow"
]);
function safeReferences(value) {
  return !unsafeReference.test(value.replace(localPaint, ""));
}
function safeAttribute(name, value) {
  if (name === "xmlns") {
    return value === namespace2;
  }
  if (name === "xmlns:xlink") {
    return value === xlinkNamespace;
  }
  if (name === "xml:space") {
    return value === "default" || value === "preserve";
  }
  if (name === "href" || name === "xlink:href") {
    return localReference.test(value);
  }
  const asksForResource = /^(?:on|src|background|xmlns|xml)/iu.test(name) || name.includes(":");
  return !asksForResource && safeReferences(value);
}
function readAttributes(tail) {
  const attributes = /* @__PURE__ */ new Map();
  const assignment = /[\t\n\r ]+([A-Za-z_][\w:-]*)[\t\n\r ]*=[\t\n\r ]*(?:"([^"]*)"|'([^']*)')/uy;
  let offset = 0;
  while (offset < tail.length) {
    assignment.lastIndex = offset;
    const match = assignment.exec(tail);
    if (!match) {
      xmlWhitespace.lastIndex = offset;
      return xmlWhitespace.test(tail) && xmlWhitespace.lastIndex === tail.length ? attributes : void 0;
    }
    const name = match[1];
    const value = match[2] ?? match[3];
    if (name === void 0 || value === void 0) {
      return void 0;
    }
    if (attributes.has(name) || attributes.size >= maximumAttributes) {
      return void 0;
    }
    if (!safeAttribute(name, value)) {
      return void 0;
    }
    attributes.set(name, value);
    offset = assignment.lastIndex;
  }
  return attributes;
}
function safeText(text, parent) {
  if (parent === "style") {
    const css = text.trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/u, "$1");
    return !css.includes("<") && !css.includes("]]>") && safeReferences(css);
  }
  if (!parent) {
    return /^[\t\n\r ]*$/u.test(text);
  }
  if (text.includes("<") || text.includes("]]>")) {
    return false;
  }
  return !text.replace(textEntity, (_entity, decimal, hex) => {
    if (decimal === void 0 && hex === void 0) {
      return "";
    }
    const point = decimal === void 0 ? Number.parseInt(hex ?? "", 16) : Number(decimal);
    const whitespace = point === 9 || point === 10 || point === 13;
    const basic = point >= 32 && point <= 55295 || point >= 57344 && point <= 65533;
    const supplementary = point >= 65536 && point <= 1114111;
    return whitespace || basic || supplementary ? "" : "&";
  }).includes("&");
}
function readSvgRoot(source) {
  const stack = [];
  const token = /<(\/?)([A-Za-z][\w:-]*)([^<>]*)>/gu;
  let offset = 0;
  let elements2 = 0;
  let root;
  for (const match of source.matchAll(token)) {
    const [markup, closing, name, tail] = match;
    if (!name || tail === void 0 || !svgElements.has(name)) {
      return void 0;
    }
    if (!safeText(source.slice(offset, match.index), stack.at(-1))) {
      return void 0;
    }
    offset = match.index + markup.length;
    if (closing) {
      if (!/^[\t\n\r ]*$/u.test(tail) || stack.pop() !== name) {
        return void 0;
      }
      continue;
    }
    const empty = tail.endsWith("/");
    const parameters = readAttributes(empty ? tail.slice(0, -1) : tail);
    elements2 += 1;
    if (!parameters || elements2 > maximumElements || stack.length >= maximumDepth) {
      return void 0;
    }
    if (stack.length === 0) {
      if (root || name !== "svg") {
        return void 0;
      }
      root = { attributes: parameters, end: offset, empty };
    }
    if (!empty) {
      stack.push(name);
    }
  }
  return stack.length === 0 && safeText(source.slice(offset), void 0) ? root : void 0;
}
function dimensions(attributes) {
  const viewBox = attributes.get("viewBox")?.trim().split(/[\s,]+/u).map(Number);
  const viewWidth = viewBox?.length === 4 ? viewBox[2] : void 0;
  const viewHeight = viewBox?.length === 4 ? viewBox[3] : void 0;
  const rawWidth = attributes.get("width")?.trim().match(absoluteDimension)?.[1];
  const rawHeight = attributes.get("height")?.trim().match(absoluteDimension)?.[1];
  const width = Math.ceil(rawWidth === void 0 ? viewWidth ?? 300 : Number(rawWidth));
  const height = Math.ceil(rawHeight === void 0 ? viewHeight ?? 150 : Number(rawHeight));
  const validWidth = width > 0 && width <= maximumSide;
  const validHeight = height > 0 && height <= maximumSide;
  return validWidth && validHeight && width * height <= maximumPixels ? { width, height } : void 0;
}
function readSafeSvgImage(bytes) {
  let decoded;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    return void 0;
  }
  const source = decoded.replace(xmlDeclaration, "").replace(/<!--[\s\S]*?-->/gu, "");
  if (invalidXmlCharacters.test(source)) {
    return void 0;
  }
  const root = readSvgRoot(source);
  const size = root ? dimensions(root.attributes) : void 0;
  if (!root || !size) {
    return void 0;
  }
  const extra = [...root.attributes].filter(([name]) => !["width", "height", "xmlns"].includes(name)).map(([name, value]) => {
    const quote = value.includes('"') ? "'" : '"';
    return ` ${name}=${quote}${value}${quote}`;
  }).join("");
  const xlink = !root.attributes.has("xmlns:xlink") && source.includes("xlink:href") ? ` xmlns:xlink="${xlinkNamespace}"` : "";
  const start = `<svg xmlns="${namespace2}" width="${size.width}" height="${size.height}"${xlink}${extra}`;
  const markup = start + (root.empty ? "/>" : ">") + source.slice(root.end);
  const validDimensions2 = ["width", "height"].every((name) => {
    const value = root.attributes.get(name)?.trim();
    return value === void 0 || absoluteDimension.test(value);
  });
  const canKeepOriginalDimensions = root.attributes.has("xmlns") && !xlink && validDimensions2;
  return {
    markup,
    size,
    originalDimensionsMarkup: canKeepOriginalDimensions ? source.trim() : void 0
  };
}

// src/modules/whiteboard/domain/svg-image.ts
function readSafeSvgImage2(bytes) {
  return readSafeSvgImage(bytes);
}

// src/modules/whiteboard/domain/export-svg-content.ts
var svgEncoder = new TextEncoder();

// src/modules/whiteboard/domain/export-html-content.ts
var boardTableCss = ".board-export-table{box-sizing:border-box;width:100%;height:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;font:17px/1.4 system-ui,sans-serif;background:#f5f5f5;color:#2d3142;border:1px solid #cdd0d5;border-radius:5px}.board-export-table :is(th,td){padding:11px 13px;text-align:start;white-space:pre-wrap;overflow-wrap:anywhere;border-inline-end:1px solid #e1e2e5;border-block-end:1px solid #e1e2e5}.board-export-table :is(th,td):last-child{border-inline-end:0}.board-export-table tr:last-child :is(th,td){border-block-end:0}.board-export-table th{background:var(--board-export-table-head,#eff0f1)}";

// src/modules/whiteboard/domain/export-html.ts
var head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; frame-src 'none'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<style>
body{margin:0;background:#f5f5f5;color:#2d3142;font:16px/1.5 system-ui,sans-serif}
main{position:relative;overflow:hidden;margin:auto}.world{position:absolute;inset:0}
svg,video{display:block;border:0}
.native-card{box-sizing:border-box;overflow:auto;background:#fff;border:1px solid #bfc0c0;border-radius:4px;padding:.7em 1em}
.board-table-frame{overflow:auto}.board-document table{width:100%;border-collapse:collapse}.board-document :is(th,td){border:1px solid #bfc0c0;padding:6px 10px}.board-document th{background:#ececec}
.native-link{display:flex;flex-direction:column;justify-content:center;gap:4px;text-decoration:none;overflow-wrap:anywhere}.native-link strong{text-decoration:underline}.native-link small{color:#4f5d75}
.board-rich-text{box-sizing:border-box;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.board-rich-line{min-height:1.45em}.board-shape-label{display:flex;align-items:center;width:100%;height:100%;pointer-events:none}.board-shape-label>div{width:100%}.board-shape-label a{pointer-events:auto}
h1{margin:.05em 0 .5em;font-size:1.1em}h2,h3{margin:.8em 0 .35em}p,pre,figure,blockquote{margin:.5em 0;overflow-wrap:anywhere}pre{white-space:pre-wrap}
a{color:#2e5aa8}img{max-width:100%;height:auto}figcaption{font-size:.85em}video{background:#111;object-fit:contain}
.board-tasks,.task-list{list-style:none;padding:0;margin:0}.board-tasks li{padding:.3em 0;border-top:1px solid #e6e6e6}li input{vertical-align:middle;margin-right:.5em}
@media print{main{margin:0}}
${boardTableCss}</style>`;

// src/modules/whiteboard/domain/backup-elements.ts
var maxLegacyVersion = BigInt(Number.MAX_SAFE_INTEGER);

// src/modules/whiteboard/domain/movement.ts
var maxStoredVersion = (1n << 63n) - 1n;

// src/modules/whiteboard/domain/geometry-style.ts
var encoder = new TextEncoder();

// src/modules/whiteboard/domain/object-content-edits.ts
var maximumContentBytes = 1024 * 1024;
var encoder2 = new TextEncoder();

// src/modules/whiteboard/domain/link-content.ts
var controlCharacter = new RegExp("\\p{Cc}", "u");

// src/modules/whiteboard/domain/object-content-edits-table.ts
var controlCharacter2 = new RegExp("\\p{Cc}", "u");

// src/modules/whiteboard/domain/svg-content.ts
var encoder3 = new TextEncoder();

// src/modules/whiteboard/domain/geometry-edit-payloads.ts
var maxTextLength = 64 * 1024;
var defaultTableRows = [
  ["\u540D\u79F0", "\u8BF4\u660E", "\u72B6\u6001"],
  ["\u9879\u76EE A", "\u53CC\u51FB\u7F16\u8F91\u8868\u683C", "\u8FDB\u884C\u4E2D"],
  ["\u9879\u76EE B", "\u5F85\u8865\u5145", "\u5F85\u5904\u7406"]
];
var defaultTableColumnCount = defaultTableRows[0].length;

// src/modules/whiteboard/domain/object-content-edits-todo.ts
var encoder4 = new TextEncoder();

// src/modules/whiteboard/domain/object-content-edits-media.ts
var maxStickerFallbackLength = 64 * 1024;

// ../../packages/contracts/src/raster-image.ts
var maximumPixels2 = 32 * 1024 * 1024;

// src/modules/whiteboard/domain/gif-image.ts
var maximumFramePixels = 256 * 1024 * 1024;

// src/modules/whiteboard/domain/image-edits.ts
var unsafeName = new RegExp("[/\\\\]|\\p{Cc}|^[A-Za-z]:", "u");
var maximumBoardImageBytes = 20 * 1024 * 1024;

// src/modules/whiteboard/domain/video-elements.ts
var maximumElements2 = 65536;
function videoElements(read) {
  function* elements2(view, start, end) {
    let offset = start;
    for (let count = 0; count < maximumElements2 && offset < end; count += 1) {
      const element = read(view, offset, end);
      if (!element) {
        return;
      }
      yield element;
      offset = element.end;
    }
  }
  function child3(view, parent, id) {
    for (const part of elements2(view, parent.data, parent.end)) {
      if (part.id === id) {
        return part;
      }
    }
  }
  return { elements: elements2, child: child3 };
}

// src/modules/whiteboard/domain/video-iso.ts
var basicHeaderSize = 8;
var extendedHeaderSize = 16;
var { elements: boxes, child } = videoElements(readBox);
function tag(view, offset) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}
function readBox(view, offset, bound) {
  if (bound - offset < basicHeaderSize) {
    return void 0;
  }
  const declared = view.getUint32(offset);
  const header = declared === 1 ? extendedHeaderSize : basicHeaderSize;
  if (bound - offset < header) {
    return void 0;
  }
  const size = declared === 1 ? Number(view.getBigUint64(offset + basicHeaderSize)) : declared;
  const end = size === 0 ? bound : offset + size;
  if (end < offset + header || end > bound) {
    return void 0;
  }
  return { id: tag(view, offset + 4), data: offset + header, end };
}

// src/modules/whiteboard/domain/video-webm.ts
var { elements, child: child2 } = videoElements(readElement);
var decoder = new TextDecoder();
function vint(bytes, offset, maximumWidth, isSize) {
  const first = bytes[offset];
  if (!first) {
    return void 0;
  }
  let mask = 128;
  let width = 1;
  while (!(first & mask)) {
    mask >>= 1;
    width += 1;
  }
  const end = offset + width;
  if (width > maximumWidth || end > bytes.length) {
    return void 0;
  }
  let value = isSize ? first & mask - 1 : first;
  let allOnes = isSize && value === mask - 1;
  for (let index = offset + 1; index < end; index += 1) {
    const byte = bytes[index];
    value = value * 256 + byte;
    allOnes &&= byte === 255;
  }
  return { value, end, allOnes };
}
function readElement(bytes, offset, bound) {
  const id = vint(bytes, offset, 4, false);
  const size = id && vint(bytes, id.end, 8, true);
  if (!id || !size || size.end > bound) {
    return void 0;
  }
  const end = size.allOnes ? bound : size.end + size.value;
  if (end > bound) {
    return void 0;
  }
  return { id: id.value, data: size.end, end };
}

// src/modules/whiteboard/domain/video-edits.ts
var maximumVideoBytes = 20 * 1024 * 1024;

// src/modules/whiteboard/domain/board-edits.ts
var boardWritePayloadLimit = 32n * 1024n * 1024n;

// src/modules/whiteboard/application/export-assets.ts
var maxAssetBytes = 20 * 1024 * 1024;
var encodingChunkBytes = 24 * 1024;

// src/modules/whiteboard/application/svg-previews.ts
var svgPreviewEdges = [256, 640, 1024];
var maximumBytes = 512 * 1024;

// src/modules/whiteboard/application/export-backup.ts
var maxStoredPayload = 64n * 1024n * 1024n;

// src/modules/whiteboard/application/edit-content.ts
var maxSourceVersion = (1n << 63n) - 1n;

// src/modules/whiteboard/application/board-suggestion-plans.ts
var proposalLifetimeMillis = 30n * 60000n;
var maximumProposalBytes = 256 * 1024;

// src/modules/whiteboard/application/board-restore.ts
var maxRestorePayloadBytes = 32n * 1024n * 1024n;

// src/modules/whiteboard/application/index.ts
function readWhiteboardSvgImage(source) {
  return readSafeSvgImage2(new TextEncoder().encode(source));
}
var maxPayloadPageBytes = 512 * 1024;

// src/bootstrap/svg-preview-worker.ts
async function render(source) {
  const svg = readWhiteboardSvgImage(source);
  if (!svg) {
    return [];
  }
  const images = [];
  for (const edge of svgPreviewEdges) {
    const png = await renderSvgPreviewPng(svg.markup, edge);
    if (png) {
      images.push({ edge, png });
    }
  }
  return images;
}
var channel = parentPort;
if (!channel) {
  throw new Error("The SVG preview renderer requires a worker channel.");
}
channel.on("message", (source) => {
  render(source).then((images) => channel.postMessage({ images })).catch(
    (error) => channel.postMessage({ error: error instanceof Error ? error.name : "UnknownError" })
  );
});
