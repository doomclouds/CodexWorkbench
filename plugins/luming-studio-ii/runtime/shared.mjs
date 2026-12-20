import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/infrastructure/platform/guest-web-assets.ts
import { lstat, readFile, realpath } from "node:fs/promises";
import { extname, join } from "node:path";
var assetTypes = /* @__PURE__ */ new Map([
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".wasm", "application/wasm"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"]
]);
var assetPath = /^\/assets\/([\w.-]+)$/u;
var entryName = "index.html";
async function readRegularFile(path) {
  try {
    if ((await lstat(path)).isFile()) {
      return await readFile(path);
    }
  } catch (error2) {
    if (!(error2 instanceof Error && "code" in error2 && error2.code === "ENOENT")) {
      throw error2;
    }
  }
}
function isBundledAsset(name) {
  const filename = assetPath.exec("/" + name)?.[1];
  return filename !== void 0 && assetTypes.has(extname(filename));
}
function isGuestWebFile(name) {
  return name === entryName || isBundledAsset(name);
}
function guestWebReader(read) {
  return async (pathname) => {
    if (pathname === "/") {
      const bytes2 = await read(entryName);
      return bytes2 && {
        contentType: "text/html; charset=utf-8",
        bytes: Buffer.from(
          bytes2.toString("utf8").replace(/<html(?=[\s>])/iu, '<html data-studio-guest-entry="true"')
        )
      };
    }
    const filename = assetPath.exec(pathname)?.[1];
    const contentType = filename && assetTypes.get(extname(filename));
    if (!filename || !contentType) {
      return void 0;
    }
    const bytes = await read("assets/" + filename);
    return bytes && { contentType, bytes };
  };
}
async function loadGuestWebAssets(directory) {
  const root = await realpath(directory);
  if (!(await lstat(join(root, entryName))).isFile()) {
    throw new Error("The Studio Web entry must be a regular file.");
  }
  if (!(await lstat(join(root, "assets"))).isDirectory()) {
    throw new Error("The Studio Web asset directory must be a regular directory.");
  }
  return guestWebReader((name) => readRegularFile(join(root, name)));
}
function snapshotGuestWebAssets(files) {
  if (!files.has(entryName)) {
    throw new Error("The managed Studio Web entry must be a regular file.");
  }
  return guestWebReader((name) => Promise.resolve(files.get(name)));
}

// src/infrastructure/platform/managed-service-protocol.ts
import { createHash, hash } from "node:crypto";
import { lstat as lstat2, readFile as readFile2, readdir } from "node:fs/promises";
import { join as join2, relative, sep } from "node:path";
var identityRoute = "/studio-private/runtime";
var panelRoute = identityRoute + "/panel";
var handoffRoute = identityRoute + "/handoff";
var instanceHeader = "x-studio-runtime-instance";
var panelHeader = "x-studio-panel-id";
var expiresHeader = "x-studio-panel-expires";
var runtimeProtocol = 1;
var instanceVariable = "LUMING_STUDIO_II_SERVICE_INSTANCE";
var versionVariable = "LUMING_STUDIO_II_SERVICE_VERSION";
var guestActivityMillis = 3e4;
var instancePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
var buildPattern = /^[0-9a-f]{64}$/u;
var versionPattern = /^[0-9A-Za-z.+-]{1,96}$/u;
var buildReadBatchSize = 32;
function validInstanceId(value) {
  return typeof value === "string" && instancePattern.test(value);
}
function validReleaseVersion(value) {
  return typeof value === "string" && versionPattern.test(value);
}
function readIdentity(value) {
  if (!value || typeof value !== "object") {
    return void 0;
  }
  const { protocol, instanceId, build, version: version2, actorId, pid } = value;
  if (protocol !== runtimeProtocol || !validInstanceId(instanceId)) {
    return void 0;
  }
  const validBuild = typeof build === "string" && buildPattern.test(build);
  const validProcess = typeof pid === "number" && Number.isSafeInteger(pid) && pid > 0;
  const validRelease = typeof actorId === "string" && validReleaseVersion(version2);
  if (!validBuild || !validProcess || !validRelease) {
    return void 0;
  }
  return { protocol, instanceId, build, version: version2, actorId, pid };
}
function sameServiceIdentity(left, right) {
  return left.protocol === right.protocol && left.instanceId === right.instanceId && left.build === right.build && left.version === right.version && left.actorId === right.actorId && left.pid === right.pid;
}
async function readServiceBuild(directory, retainWeb = false) {
  const webDirectory = join2(directory, "web");
  if (!(await lstat2(webDirectory)).isDirectory()) {
    throw new Error("The managed Studio Web root must be a regular directory.");
  }
  const web = await readdir(webDirectory, { recursive: true, withFileTypes: true });
  if (web.some((entry) => entry.isSymbolicLink())) {
    throw new Error("The managed Studio Web build must contain regular files.");
  }
  const files = [
    "app.html",
    "backend.mjs",
    "resvg.wasm",
    "server.mjs",
    "shared.mjs",
    "svg-preview-worker.mjs",
    "workbook-export-worker.mjs",
    ...web.filter((entry) => entry.isFile()).map((entry) => relative(directory, join2(entry.parentPath, entry.name)).split(sep).join("/"))
  ].sort();
  const build = createHash("sha256");
  const html = readFile2(join2(directory, "app.html"));
  const webSnapshot = /* @__PURE__ */ new Map();
  async function readDigest(path) {
    const content = await (path === "app.html" ? html : readFile2(join2(directory, path)));
    if (retainWeb && path.startsWith("web/")) {
      const name = path.slice("web/".length);
      if (isGuestWebFile(name)) {
        webSnapshot.set(name, content);
      }
    }
    return { path, digest: hash("sha256", content, "buffer") };
  }
  for (let offset = 0; offset < files.length; offset += buildReadBatchSize) {
    const batch = files.slice(offset, offset + buildReadBatchSize);
    const results = await Promise.allSettled(batch.map(readDigest));
    for (const result of results) {
      if (result.status === "rejected") {
        throw result.reason;
      }
      build.update(result.value.path).update("\0").update(result.value.digest);
    }
  }
  return {
    build: build.digest("hex"),
    html: await html,
    guestAssets: retainWeb ? snapshotGuestWebAssets(webSnapshot) : void 0
  };
}

// src/infrastructure/platform/service-lifecycle.ts
function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store"
  });
  response.end(JSON.stringify(value));
}
function createServiceLifecycle({
  identity,
  authorizeOwner,
  requestShutdown,
  now
}) {
  const panels = /* @__PURE__ */ new Map();
  let draining = false;
  let activeRequests = 0;
  let lastGuestActivity = -Infinity;
  function stopAcceptingRequests() {
    draining = true;
  }
  function handlePanel(request, response) {
    const id = request.headers[panelHeader];
    if (!validInstanceId(id)) {
      response.writeHead(400).end();
      return;
    }
    if (request.method === "DELETE") {
      panels.delete(id);
      response.writeHead(204).end();
      return;
    }
    if (request.method !== "POST") {
      response.writeHead(405).end();
      return;
    }
    if (draining) {
      response.writeHead(503).end();
      return;
    }
    const expires = Number(request.headers[expiresHeader]);
    if (!Number.isSafeInteger(expires) || expires <= now()) {
      response.writeHead(400).end();
      return;
    }
    panels.set(id, expires);
    response.writeHead(204).end();
  }
  function handleHandoff(response) {
    if (draining) {
      response.writeHead(202).end();
      return;
    }
    const current = now();
    for (const [id, expires] of panels) {
      if (expires <= current) {
        panels.delete(id);
      }
    }
    const recentGuest = current - lastGuestActivity < guestActivityMillis;
    if (panels.size || activeRequests || recentGuest) {
      sendJson(response, 409, { panels: panels.size, requests: activeRequests, recentGuest });
      return;
    }
    stopAcceptingRequests();
    response.writeHead(202).end();
    requestShutdown();
  }
  function handleManagement(request, response) {
    const path = request.url;
    if (path !== identityRoute && path !== panelRoute && path !== handoffRoute) {
      return false;
    }
    if (!authorizeOwner(request) || request.headers[instanceHeader] !== identity.instanceId) {
      response.writeHead(401).end();
    } else if (path === panelRoute) {
      handlePanel(request, response);
    } else if (path === identityRoute && request.method === "GET") {
      sendJson(response, 200, identity);
    } else if (path === handoffRoute && request.method === "POST") {
      handleHandoff(response);
    } else {
      response.writeHead(405).end();
    }
    return true;
  }
  async function handle(request, response, guest, run) {
    if (!guest) {
      if (handleManagement(request, response)) {
        return;
      }
      if (request.headers[instanceHeader] !== identity.instanceId) {
        response.writeHead(401).end();
        return;
      }
    }
    if (draining) {
      response.writeHead(503).end();
      return;
    }
    activeRequests += 1;
    const closed = new Promise((resolve2) => {
      response.once("close", resolve2);
    });
    try {
      await run();
    } finally {
      await closed;
      activeRequests -= 1;
      if (guest && response.writableFinished && response.statusCode < 300) {
        lastGuestActivity = now();
      }
    }
  }
  return { handle, stopAcceptingRequests };
}

// src/infrastructure/platform/mcp-spool.ts
import { openAsBlob } from "node:fs";
import { mkdtemp, open, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as join3 } from "node:path";
function isMissing(error2) {
  return error2 instanceof Error && "code" in error2 && error2.code === "ENOENT";
}
async function removeOwnedFile(path, remove) {
  try {
    await remove(path);
  } catch (error2) {
    if (!isMissing(error2)) {
      throw error2;
    }
  }
}
async function createMcpSpool() {
  const folder = await mkdtemp(join3(tmpdir(), "luming-ii-transfer-"));
  const path = join3(folder, "content");
  const file = await open(path, "wx+", 384).catch(async (error2) => {
    try {
      await removeOwnedFile(folder, rmdir);
    } catch (cleanupError) {
      throw new AggregateError([error2, cleanupError], "Could not open Studio transfer file.", {
        cause: cleanupError
      });
    }
    throw error2;
  });
  let size = 0;
  let disposal;
  async function dispose() {
    try {
      await file.close();
    } finally {
      await removeOwnedFile(path, unlink);
      await removeOwnedFile(folder, rmdir);
    }
  }
  return {
    async append(bytes) {
      let offset = 0;
      while (offset < bytes.byteLength) {
        const { bytesWritten } = await file.write(bytes, offset, bytes.byteLength - offset, size);
        if (!bytesWritten) {
          throw new Error("Could not write Studio transfer file.");
        }
        offset += bytesWritten;
        size += bytesWritten;
      }
    },
    async read(start, length) {
      const target = new Uint8Array(length);
      let offset = 0;
      while (offset < length) {
        const { bytesRead } = await file.read(target, offset, length - offset, start + offset);
        if (!bytesRead) {
          throw new Error("Studio transfer file ended earlier than expected.");
        }
        offset += bytesRead;
      }
      return target;
    },
    body: () => openAsBlob(path),
    dispose: () => disposal ??= dispose()
  };
}

// src/infrastructure/platform/mcp-files.ts
import { constants } from "node:fs";
import { lstat as lstat3, mkdir, mkdtemp as mkdtemp2, open as open2, realpath as realpath2, writeFile } from "node:fs/promises";
import { platform } from "node:os";
import { basename, dirname, extname as extname2, isAbsolute, join as join4, resolve } from "node:path";
var assetFileLimit = 20 * 1024 * 1024;
var windows = platform() === "win32";
var readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
var reservedName = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³]|CONIN\$|CONOUT\$)(?:[ .]|$)/iu;
function samePath(left, right) {
  return windows ? left.toLowerCase() === right.toLowerCase() : left === right;
}
function isLocalAbsolutePath(path) {
  return isAbsolute(path) && !path.startsWith("\\\\") && !path.startsWith("//") && (!windows || /^[a-z]:[/\\]/iu.test(path) && !path.slice(2).includes(":"));
}
function sameFileVersion(left, right) {
  return left.dev === right.dev && left.ino === right.ino && left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs;
}
async function readLocalFile(path, maximumBytes, signal) {
  signal.throwIfAborted();
  if (!isLocalAbsolutePath(path)) {
    throw new TypeError("\u8BF7\u63D0\u4F9B\u672C\u673A\u6587\u4EF6\u7684\u7EDD\u5BF9\u8DEF\u5F84\u3002");
  }
  const before = await lstat3(path);
  const canonical = await realpath2(path);
  if (before.isSymbolicLink() || !samePath(canonical, resolve(path))) {
    throw new TypeError("\u8BF7\u9009\u62E9\u6587\u4EF6\u7684\u771F\u5B9E\u8DEF\u5F84\uFF0C\u4E0D\u80FD\u901A\u8FC7\u7B26\u53F7\u94FE\u63A5\u5BFC\u5165\u3002");
  }
  if (!before.isFile()) {
    throw new TypeError("\u8BF7\u9009\u62E9\u672C\u673A\u5E38\u89C4\u6587\u4EF6\u3002");
  }
  if (before.size < 1 || before.size > maximumBytes) {
    throw new TypeError("\u6587\u4EF6\u5927\u5C0F\u4E0D\u7B26\u5408\u5F53\u524D\u5BFC\u5165\u8981\u6C42\u3002");
  }
  signal.throwIfAborted();
  const file = await open2(canonical, readFlags);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || !sameFileVersion(stat, before)) {
      throw new Error("\u6587\u4EF6\u5728\u8BFB\u53D6\u524D\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u5165\u3002");
    }
    const bytes = new Uint8Array(stat.size + 1);
    let position = 0;
    while (position < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await file.read(bytes, position, bytes.length - position, position);
      if (!bytesRead) {
        break;
      }
      position += bytesRead;
    }
    signal.throwIfAborted();
    const after = await file.stat();
    if (position !== stat.size || !sameFileVersion(after, stat)) {
      throw new Error("\u6587\u4EF6\u5728\u8BFB\u53D6\u65F6\u53D1\u751F\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u5BFC\u5165\u3002");
    }
    return bytes.subarray(0, position);
  } finally {
    await file.close();
  }
}
function createMcpFileAccess(dataRoot, archiveFileLimit) {
  return {
    readArchiveFile(path, signal) {
      if (extname2(path).toLowerCase() !== ".zip") {
        throw new TypeError("\u8BF7\u9009\u62E9 Studio ZIP \u5F52\u6863\u3002");
      }
      return readLocalFile(path, archiveFileLimit, signal);
    },
    readAssetFile(path, signal) {
      return readLocalFile(path, assetFileLimit, signal);
    },
    async writeExportFile(name, bytes, signal) {
      signal.throwIfAborted();
      const validBasename = Boolean(name.trim()) && basename(name) === name;
      const unsafeName = /[\p{Cc}<>:"/\\|?*]|[. ]$/u.test(name) || reservedName.test(name);
      if (!validBasename || unsafeName) {
        throw new TypeError("\u5BFC\u51FA\u6587\u4EF6\u540D\u79F0\u65E0\u6548\u3002");
      }
      const root = await realpath2(dataRoot);
      const folder = join4(root, "exports");
      await mkdir(folder, { recursive: true, mode: 448 });
      const exportsRoot = await realpath2(folder);
      if (!samePath(exportsRoot, folder)) {
        throw new Error("\u5BFC\u51FA\u76EE\u5F55\u4E0D\u5728 Studio \u6570\u636E\u6839\u5185\u3002");
      }
      signal.throwIfAborted();
      const directory = await mkdtemp2(join4(exportsRoot, "board-"));
      const actualDirectory = await realpath2(directory);
      if (!samePath(actualDirectory, directory) || !samePath(dirname(actualDirectory), exportsRoot)) {
        throw new Error("\u5BFC\u51FA\u76EE\u5F55\u4E0D\u5728 Studio \u6570\u636E\u6839\u5185\u3002");
      }
      const path = join4(actualDirectory, name);
      await writeFile(path, bytes, { mode: 384, flag: "wx", signal });
      return path;
    }
  };
}

// src/infrastructure/platform/index.ts
import { DatabaseSync } from "node:sqlite";

// src/infrastructure/platform/png-renderer/index.ts
import { readFile as readFile3 } from "node:fs/promises";
import { join as join5 } from "node:path";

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
var svgSourceImage = /href="data:image\/svg\+xml;charset=utf-8,([^"]+)"/gu;
var renderer;
var fonts;
function fileMissing(error2) {
  return error2 instanceof Error && "code" in error2 && error2.code === "ENOENT";
}
async function readOptional(path) {
  try {
    return await readFile3(path);
  } catch (error2) {
    if (!fileMissing(error2)) {
      throw error2;
    }
    return void 0;
  }
}
async function initialize() {
  const bundled = await readOptional(new URL("./resvg.wasm", import.meta.url));
  const source = bundled ?? await readFile3(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm")));
  await initWasm(source);
}
function fontConfiguration() {
  if (process.platform === "win32") {
    const directory = join5(process.env.WINDIR ?? "C:\\Windows", "Fonts");
    const paths2 = ["msyh.ttc", "segoeui.ttf", "consola.ttf"].map((name) => join5(directory, name));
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
async function outlineEmbeddedSvgText(svg) {
  const replacements = /* @__PURE__ */ new Map();
  let size = svg.length;
  for (const [, encoded] of svg.matchAll(svgSourceImage)) {
    if (!encoded) {
      continue;
    }
    let replacement = replacements.get(encoded);
    if (replacement === void 0) {
      const source = decodeURIComponent(encoded);
      if (!/<text\b/u.test(source)) {
        continue;
      }
      const renderer2 = await openSvg(source, true);
      if (!renderer2) {
        return void 0;
      }
      try {
        replacement = encodeURIComponent(renderer2.toString());
        replacements.set(encoded, replacement);
      } finally {
        renderer2.free();
      }
    }
    size += replacement.length - encoded.length;
    if (size > maxStaticMarkup) {
      return void 0;
    }
  }
  return replacements.size ? svg.replaceAll(
    svgSourceImage,
    (_marker, encoded) => 'href="data:image/svg+xml;charset=utf-8,' + (replacements.get(encoded) ?? encoded) + '"'
  ) : svg;
}
async function renderSvgPng(svg) {
  const renderable = await outlineEmbeddedSvgText(svg);
  const resvg = renderable ? await openSvg(renderable, true) : void 0;
  if (!resvg) {
    return void 0;
  }
  return renderPngBytes(resvg);
}
async function renderSvgPreviewPng(svg, edge) {
  const resvg = await openSvg(svg, true, edge);
  return resvg && renderPngBytes(resvg);
}
async function validateSvgUpload(svg) {
  try {
    const resvg = await openSvg(svg, false);
    if (!resvg) {
      return false;
    }
    try {
      return validImageSize(resvg.width, resvg.height);
    } finally {
      resvg.free();
    }
  } catch (error2) {
    if (!(error2 instanceof Error && error2.message.startsWith("SVG data parsing failed"))) {
      throw error2;
    }
    return false;
  }
}

// src/infrastructure/platform/svg-preview/index.ts
import { platform as platform2, release } from "node:os";

// src/infrastructure/platform/svg-preview/files.ts
import { createHash as createHash2, randomUUID } from "node:crypto";
import { lstat as lstat4, mkdir as mkdir2, readdir as readdir2, readFile as readFile4, rename, rm, writeFile as writeFile2 } from "node:fs/promises";
import { join as join6 } from "node:path";
var maximumPngBytes = 512 * 1024;
var maximumCacheBytes = 256 * 1024 * 1024;
var maximumFiles = 4096;
var pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
var namePattern = /^[a-f0-9]{64}\.png$/u;
function absent(error2) {
  return error2 instanceof Error && "code" in error2 && error2.code === "ENOENT";
}
function isPng(png, edge) {
  if (png.byteLength < 24 || png.byteLength > maximumPngBytes) {
    return false;
  }
  if (!pngSignature.every((byte, index) => png[index] === byte)) {
    return false;
  }
  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  return width > 0 && height > 0 && Math.max(width, height) <= edge + 1;
}
function svgPreviewFileName(namespace3, boardId, objectId, payloadVersion, edge) {
  const identity = JSON.stringify([namespace3, boardId, objectId, String(payloadVersion), edge]);
  return createHash2("sha256").update(identity).digest("hex") + ".png";
}
function createSvgPreviewFiles(directory) {
  const files = /* @__PURE__ */ new Map();
  let initialized2;
  let bytes = 0;
  function remember(name, size) {
    bytes += size - (files.get(name) ?? 0);
    files.delete(name);
    files.set(name, size);
  }
  async function initialize2() {
    await mkdir2(directory, { recursive: true, mode: 448 });
    const entries = await readdir2(directory, { withFileTypes: true });
    const ordered = [];
    for (const { name } of entries.filter((entry) => entry.isFile())) {
      const path = join6(directory, name);
      if (name.endsWith(".partial")) {
        await rm(path, { force: true });
      } else if (namePattern.test(name)) {
        const { size, mtimeMs } = await lstat4(path);
        ordered.push({ name, size, modified: mtimeMs });
      }
    }
    for (const { name, size } of ordered.sort((a, b) => a.modified - b.modified)) {
      remember(name, size);
    }
    await trim();
  }
  async function trim() {
    for (const [name, size] of files) {
      if (files.size <= maximumFiles && bytes <= maximumCacheBytes) {
        break;
      }
      await rm(join6(directory, name), { force: true });
      files.delete(name);
      bytes -= size;
    }
  }
  async function read(name, edge) {
    const path = join6(directory, name);
    try {
      const stat = await lstat4(path);
      if (!stat.isFile() || stat.size > maximumPngBytes) {
        return void 0;
      }
      const png = await readFile4(path);
      if (!isPng(png, edge)) {
        return void 0;
      }
      if (files.has(name)) {
        remember(name, png.byteLength);
      }
      return png;
    } catch (error2) {
      if (!absent(error2)) {
        throw error2;
      }
      return void 0;
    }
  }
  async function write(name, edge, png, current) {
    if (!isPng(png, edge)) {
      return false;
    }
    initialized2 ??= initialize2();
    await initialized2;
    const temporary = join6(directory, randomUUID() + ".partial");
    try {
      await writeFile2(temporary, png, { flag: "wx", mode: 384 });
      if (!current()) {
        return false;
      }
      await rename(temporary, join6(directory, name));
      remember(name, png.byteLength);
      await trim();
      return true;
    } finally {
      await rm(temporary, { force: true });
    }
  }
  return { read, write };
}

// src/infrastructure/platform/svg-preview/renderer.ts
import { Worker } from "node:worker_threads";
var workerIdleMs = 15e3;
function createSvgPreviewRenderer(url, onError) {
  let worker;
  let idle;
  let retiring;
  let finish;
  let disabled = false;
  function settle2(images) {
    const complete = finish;
    finish = void 0;
    complete?.(images);
  }
  function launch() {
    const instance = new Worker(url);
    worker = instance;
    instance.on("message", (reply) => {
      if (worker !== instance || disabled) {
        return;
      }
      idle = setTimeout(() => {
        idle = void 0;
        worker = void 0;
        retiring = instance.terminate().catch(onError);
      }, workerIdleMs).unref();
      if ("error" in reply) {
        settle2([]);
        onError(new Error("SVG preview rendering failed (" + reply.error + ")."));
      } else {
        settle2(reply.images);
      }
    });
    instance.once("error", (error2) => {
      if (worker !== instance) {
        return;
      }
      disabled = true;
      settle2([]);
      onError(error2);
    });
    instance.once("exit", (code) => {
      if (worker !== instance) {
        return;
      }
      clearTimeout(idle);
      worker = void 0;
      settle2([]);
      if (code !== 0 && !disabled) {
        disabled = true;
        onError(new Error("The SVG preview renderer exited."));
      }
    });
    return instance;
  }
  function render(source) {
    if (disabled || finish) {
      return Promise.resolve([]);
    }
    return new Promise((resolve2) => {
      try {
        clearTimeout(idle);
        const active = worker ?? launch();
        finish = resolve2;
        active.postMessage(source);
      } catch (error2) {
        disabled = true;
        finish = void 0;
        resolve2([]);
        onError(error2);
      }
    });
  }
  async function close() {
    disabled = true;
    clearTimeout(idle);
    settle2([]);
    await worker?.terminate();
    await retiring;
  }
  return { render, close };
}

// src/infrastructure/platform/svg-preview/index.ts
var maximumPending = 512;
var maximumCompleted = 1024;
var namespace = JSON.stringify(["svg-preview-1", platform2(), release()]);
function fileName(job, edge) {
  return svgPreviewFileName(namespace, job.boardId, job.objectId, job.payloadVersion, edge);
}
function createSvgPreviewCache(options) {
  const files = createSvgPreviewFiles(options.directory);
  const renderer2 = createSvgPreviewRenderer(options.worker, options.onError);
  const pending = /* @__PURE__ */ new Map();
  const boards = /* @__PURE__ */ new Set();
  const completed = /* @__PURE__ */ new Set();
  let active;
  let draining;
  let closed = false;
  let previous;
  function forgetOldest(set, limit) {
    if (set.size > limit) {
      const first = set.values().next().value;
      if (first !== void 0) {
        set.delete(first);
      }
    }
  }
  function remember(job) {
    const key = fileName(job, 0);
    if (key === active || completed.has(key)) {
      return;
    }
    if (pending.size < maximumPending) {
      pending.set(key, job);
    }
  }
  function addBoardEntries(boardId) {
    try {
      for (const target of options.list(boardId)) {
        remember({ boardId, ...target });
      }
    } catch (error2) {
      options.onError(error2);
    }
  }
  function next() {
    if (pending.size === 0) {
      const boardId = boards.values().next().value;
      if (boardId !== void 0) {
        boards.delete(boardId);
        addBoardEntries(boardId);
      }
    }
    const entry = pending.entries().next().value;
    if (entry) {
      pending.delete(entry[0]);
    }
    return entry;
  }
  async function generate(job) {
    const existing = await Promise.all(
      options.edges.map((edge) => files.read(fileName(job, edge), edge))
    );
    if (closed || existing.every(Boolean)) {
      return true;
    }
    const source = options.source(job);
    if (!source) {
      return false;
    }
    const images = previous?.source === source ? previous.images : await renderer2.render(source);
    const current = () => !closed && options.current(job);
    let count = 0;
    for (const { edge, png } of images) {
      if (options.edges.includes(edge)) {
        const stored = await files.write(fileName(job, edge), edge, png, current);
        count += Number(stored);
      }
    }
    const complete = count === options.edges.length;
    previous = complete ? { source, images } : void 0;
    return complete;
  }
  async function drain() {
    while (!closed && (pending.size > 0 || boards.size > 0)) {
      const entry = next();
      if (!entry) {
        continue;
      }
      const [key, job] = entry;
      active = key;
      try {
        if (!await generate(job)) {
          completed.add(key);
          forgetOldest(completed, maximumCompleted);
        }
      } catch (error2) {
        options.onError(error2);
      } finally {
        active = void 0;
      }
    }
  }
  function schedule() {
    if (draining || closed) {
      return;
    }
    draining = new Promise((resolve2) => {
      setImmediate(resolve2);
    }).then(drain).catch(options.onError).finally(() => {
      previous = void 0;
      draining = void 0;
      if (pending.size || boards.size) {
        schedule();
      }
    });
  }
  return {
    async read(boardId, target) {
      try {
        return await files.read(fileName({ ...target, boardId }, target.edge), target.edge);
      } catch (error2) {
        options.onError(error2);
        return void 0;
      }
    },
    enqueue(boardId, objectId, payloadVersion) {
      remember({ boardId, objectId, payloadVersion });
      schedule();
    },
    enqueueBoard(boardId) {
      boards.add(boardId);
      forgetOldest(boards, maximumPending);
      schedule();
    },
    async close() {
      closed = true;
      pending.clear();
      boards.clear();
      await renderer2.close();
      await draining;
    }
  };
}

// src/infrastructure/platform/index.ts
function readOperation(database, query) {
  return (...args) => database.read((connection) => query(connection, ...args));
}
function commitChange(database, onChanged, write) {
  const { result, changed } = database.write(write);
  if (changed) {
    onChanged?.();
  }
  return result;
}
function rollback(connection, error2) {
  if (!connection.isTransaction) {
    throw error2;
  }
  try {
    connection.exec("ROLLBACK");
  } catch (rollbackError) {
    throw new AggregateError(
      [error2, rollbackError],
      "Failed to roll back the SQLite transaction.",
      {
        cause: rollbackError
      }
    );
  }
  throw error2;
}
function transaction(connection, begin, work) {
  connection.exec(begin);
  try {
    const result = work(connection);
    connection.exec("COMMIT");
    return result;
  } catch (error2) {
    return rollback(connection, error2);
  }
}
function naturalNameKey(value) {
  if (typeof value !== "string") {
    return null;
  }
  return value.toLowerCase().replace(/\d+/gu, (part) => {
    const digits = part.replace(/^0+/u, "");
    return String(digits.length).padStart(3, "0") + digits;
  });
}
function openSqliteDatabase(filename) {
  const connection = new DatabaseSync(filename, { enableForeignKeyConstraints: true });
  connection.function(
    "studio_unicode_lower",
    { deterministic: true, directOnly: true },
    (value) => typeof value === "string" ? value.toLocaleLowerCase() : null
  );
  connection.function(
    "studio_natural_name",
    { deterministic: true, directOnly: true },
    naturalNameKey
  );
  return {
    read: (work) => transaction(connection, "BEGIN", work),
    write: (work) => transaction(connection, "BEGIN IMMEDIATE", work),
    close: () => connection.close()
  };
}

// src/modules/archives/domain/index.ts
function isArchiveIdentifier(value) {
  return /^[A-Za-z0-9_-]{1,128}$/u.test(value);
}

// src/modules/archives/application/index.ts
var MAX_ARCHIVE_IMPORT_BYTES = 128 * 1024 * 1024;
var MAX_BOARD_ASSET_IMPORT_BYTES = 20 * 1024 * 1024;
var ArchiveRequestError = class extends Error {
};
var BoardAssetAccessError = class extends Error {
};
function requireCommandId(value) {
  if (!isArchiveIdentifier(value)) {
    throw new ArchiveRequestError("Invalid archive command identifier.");
  }
  return value;
}
function requireAssetId(value) {
  if (!isArchiveIdentifier(value)) {
    throw new ArchiveRequestError("Invalid board or asset identifier.");
  }
}
function requireOwnerResult(result) {
  if (result === void 0) {
    throw new BoardAssetAccessError("Board assets require an active board owner.");
  }
  return result;
}
function createArchiveImportApplication(port, dependencies) {
  return {
    importCurrent(actorId, commandId, chunks) {
      return port.importCurrent({
        actorId,
        commandId: requireCommandId(commandId),
        boardId: dependencies.newBoardId(),
        updatedAtMillis: dependencies.now(),
        chunks
      });
    },
    getReceipt(actorId, commandId) {
      return port.getReceipt(actorId, requireCommandId(commandId));
    },
    getAsset(actorId, boardId, assetId, allowTrashedOwner = false, range) {
      if (!isArchiveIdentifier(boardId) || !isArchiveIdentifier(assetId)) {
        throw new ArchiveRequestError("Invalid imported asset identifier.");
      }
      return port.getAsset(actorId, boardId, assetId, allowTrashedOwner, range);
    },
    listBoardAssets(actorId, boardId, cursor = "", limit = 50) {
      requireAssetId(boardId);
      if (cursor !== "") {
        requireAssetId(cursor);
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new ArchiveRequestError("Board asset page size must be between 1 and 100.");
      }
      return requireOwnerResult(port.listBoardAssets(actorId, boardId, cursor, limit));
    },
    async importBoardAsset(actorId, boardId, commandId, content) {
      requireAssetId(boardId);
      requireCommandId(commandId);
      if (!port.isActiveBoardOwner(actorId, boardId)) {
        throw new BoardAssetAccessError("Board assets require an active board owner.");
      }
      if (content.byteLength > MAX_BOARD_ASSET_IMPORT_BYTES) {
        return { kind: "rejected", reason: "tooLarge" };
      }
      const assetId = "managed-" + dependencies.digest(JSON.stringify([boardId, actorId, commandId]));
      const asset = await dependencies.prepareAsset(boardId, assetId, content);
      if (!asset) {
        return { kind: "rejected", reason: "invalidMedia" };
      }
      return requireOwnerResult(
        port.importBoardAsset(actorId, boardId, assetId, dependencies.digest(content), asset)
      );
    },
    deleteBoardAsset(actorId, boardId, assetId) {
      requireAssetId(boardId);
      requireAssetId(assetId);
      return requireOwnerResult(port.deleteBoardAsset(actorId, boardId, assetId));
    }
  };
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/util.js
var util_exports = {};
__export(util_exports, {
  BIGINT_FORMAT_RANGES: () => BIGINT_FORMAT_RANGES,
  CONSTANT_CATCH: () => CONSTANT_CATCH,
  Class: () => Class,
  NUMBER_FORMAT_RANGES: () => NUMBER_FORMAT_RANGES,
  aborted: () => aborted,
  allowsEval: () => allowsEval,
  assert: () => assert,
  assertEqual: () => assertEqual,
  assertIs: () => assertIs,
  assertNever: () => assertNever,
  assertNotEqual: () => assertNotEqual,
  assignProp: () => assignProp,
  attachSchema: () => attachSchema,
  base64ToUint8Array: () => base64ToUint8Array,
  base64urlToUint8Array: () => base64urlToUint8Array,
  cached: () => cached,
  captureStackTrace: () => captureStackTrace,
  cleanEnum: () => cleanEnum,
  cleanRegex: () => cleanRegex,
  clone: () => clone,
  cloneDef: () => cloneDef,
  codePointLength: () => codePointLength,
  constantCatch: () => constantCatch,
  createTransparentProxy: () => createTransparentProxy,
  defineLazy: () => defineLazy,
  defineLazyInternal: () => defineLazyInternal,
  derived: () => derived,
  esc: () => esc,
  escapeRegex: () => escapeRegex,
  explicitlyAborted: () => explicitlyAborted,
  extend: () => extend,
  finalizeIssue: () => finalizeIssue,
  floatSafeRemainder: () => floatSafeRemainder,
  getElementAtPath: () => getElementAtPath,
  getEnumValues: () => getEnumValues,
  getLengthableOrigin: () => getLengthableOrigin,
  getParsedType: () => getParsedType,
  getSizableOrigin: () => getSizableOrigin,
  hexToUint8Array: () => hexToUint8Array,
  hide: () => hide,
  installLazyProp: () => installLazyProp,
  isObject: () => isObject,
  isPlainObject: () => isPlainObject,
  issue: () => issue,
  joinValues: () => joinValues,
  jsonStringifyReplacer: () => jsonStringifyReplacer,
  members: () => members,
  merge: () => merge,
  mergeDefs: () => mergeDefs,
  normalizeParams: () => normalizeParams,
  nullish: () => nullish,
  numKeys: () => numKeys,
  objectClone: () => objectClone,
  omit: () => omit,
  optionalKeys: () => optionalKeys,
  own: () => own,
  parsedType: () => parsedType,
  partial: () => partial,
  pick: () => pick,
  prefixIssues: () => prefixIssues,
  primitiveTypes: () => primitiveTypes,
  promiseAllObject: () => promiseAllObject,
  propertyKeyTypes: () => propertyKeyTypes,
  randomString: () => randomString,
  rawShape: () => rawShape,
  required: () => required,
  safeExtend: () => safeExtend,
  shallowClone: () => shallowClone,
  sizeCaps: () => sizeCaps,
  slugify: () => slugify,
  stringifyPrimitive: () => stringifyPrimitive,
  toZod: () => toZod,
  uint8ArrayToBase64: () => uint8ArrayToBase64,
  uint8ArrayToBase64url: () => uint8ArrayToBase64url,
  uint8ArrayToHex: () => uint8ArrayToHex,
  unwrapMessage: () => unwrapMessage
});
function assertEqual(val) {
  return val;
}
function assertNotEqual(val) {
  return val;
}
function toZod() {
  return (schema) => schema;
}
function assertIs(_arg) {
}
function assertNever(_x) {
  throw new Error("Unexpected value in exhaustive check");
}
function assert(_) {
}
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array2, separator = "|") {
  return array2.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}
var Cached = class {
  constructor(getter) {
    this._getter = getter;
    this._value = void 0;
  }
  get value() {
    const getter = this._getter;
    if (getter !== void 0) {
      this._value = getter();
      this._getter = void 0;
    }
    return this._value;
  }
};
function cached(getter) {
  return new Cached(getter);
}
function nullish(input) {
  return input === null || input === void 0;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
var EVALUATING = /* @__PURE__ */ Symbol("evaluating");
function defineLazy(object2, key, getter) {
  let value = void 0;
  Object.defineProperty(object2, key, {
    get() {
      if (value === EVALUATING) {
        return void 0;
      }
      if (value === void 0) {
        value = EVALUATING;
        value = getter();
      }
      return value;
    },
    set(v) {
      Object.defineProperty(object2, key, {
        value: v
        // configurable: true,
      });
    },
    configurable: true
  });
}
function objectClone(obj) {
  return Object.create(Object.getPrototypeOf(obj), Object.getOwnPropertyDescriptors(obj));
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function cloneDef(schema) {
  return mergeDefs(schema._zod.def);
}
function getElementAtPath(obj, path) {
  if (!path)
    return obj;
  return path.reduce((acc, key) => acc?.[key], obj);
}
function promiseAllObject(promisesObj) {
  const keys = Object.keys(promisesObj);
  const promises = keys.map((key) => promisesObj[key]);
  return Promise.all(promises).then((results) => {
    const resolvedObj = {};
    for (let i = 0; i < keys.length; i++) {
      resolvedObj[keys[i]] = results[i];
    }
    return resolvedObj;
  });
}
function randomString(length = 10) {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let str = "";
  for (let i = 0; i < length; i++) {
    str += chars[Math.floor(Math.random() * chars.length)];
  }
  return str;
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {
};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === void 0)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
function numKeys(data) {
  let keyCount = 0;
  for (const key in data) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      keyCount++;
    }
  }
  return keyCount;
}
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return "undefined";
    case "string":
      return "string";
    case "number":
      return Number.isNaN(data) ? "nan" : "number";
    case "boolean":
      return "boolean";
    case "function":
      return "function";
    case "bigint":
      return "bigint";
    case "symbol":
      return "symbol";
    case "object":
      if (Array.isArray(data)) {
        return "array";
      }
      if (data === null) {
        return "null";
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return "promise";
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return "map";
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return "set";
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return "date";
      }
      if (typeof File !== "undefined" && data instanceof File) {
        return "file";
      }
      return "object";
    default:
      throw new Error(`Unknown data type: ${t}`);
  }
};
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
var primitiveTypes = /* @__PURE__ */ new Set([
  "string",
  "number",
  "bigint",
  "boolean",
  "symbol",
  "undefined"
]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== void 0) {
    if (params?.error !== void 0)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function createTransparentProxy(getter) {
  let target;
  return new Proxy({}, {
    get(_, prop, receiver) {
      target ?? (target = getter());
      return Reflect.get(target, prop, receiver);
    },
    set(_, prop, value, receiver) {
      target ?? (target = getter());
      return Reflect.set(target, prop, value, receiver);
    },
    has(_, prop) {
      target ?? (target = getter());
      return Reflect.has(target, prop);
    },
    deleteProperty(_, prop) {
      target ?? (target = getter());
      return Reflect.deleteProperty(target, prop);
    },
    ownKeys(_) {
      target ?? (target = getter());
      return Reflect.ownKeys(target);
    },
    getOwnPropertyDescriptor(_, prop) {
      target ?? (target = getter());
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    defineProperty(_, prop, descriptor) {
      target ?? (target = getter());
      return Reflect.defineProperty(target, prop, descriptor);
    }
  });
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== void 0 && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-34028234663852886e22, 34028234663852886e22],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== void 0) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class2, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class2 && ((value, key) => selected && !selected.has(key) ? value : new Class2({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class2, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : void 0;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => (
    // overwrite with non-optional
    selected && !selected.has(key) ? value : new Class2({ type: "nonoptional", innerType: value })
  ));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex; i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a3;
    (_a3 = iss).path ?? (_a3.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a3;
  for (let i = start; i < issues.length; i++) {
    (_a3 = issues[i]).schema ?? (_a3.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config2) {
  var _a3;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a3 = iss).schema ?? (_a3.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : void 0;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config2.customError?.(iss)) ?? unwrapMessage(config2.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
function getSizableOrigin(input) {
  if (input instanceof Set)
    return "set";
  if (input instanceof Map)
    return "map";
  if (input instanceof File)
    return "file";
  return "unknown";
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
  const units = str.length;
  if (!highSurrogate.test(str))
    return units;
  let count = units;
  for (let i = 0; i < units - 1; i++) {
    if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
      count--;
      i++;
    }
  }
  return count;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}
function cleanEnum(obj) {
  return Object.entries(obj).filter(([k, _]) => {
    return Number.isNaN(Number.parseInt(k, 10));
  }).map((el) => el[1]);
}
function base64ToUint8Array(base642) {
  const binaryString = atob(base642);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}
function uint8ArrayToBase64(bytes) {
  let binaryString = "";
  for (let i = 0; i < bytes.length; i++) {
    binaryString += String.fromCharCode(bytes[i]);
  }
  return btoa(binaryString);
}
function base64urlToUint8Array(base64url2) {
  const base642 = base64url2.replace(/-/g, "+").replace(/_/g, "/");
  const padding = "=".repeat((4 - base642.length % 4) % 4);
  return base64ToUint8Array(base642 + padding);
}
function uint8ArrayToBase64url(bytes) {
  return uint8ArrayToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}
function hexToUint8Array(hex) {
  const cleanHex = hex.replace(/^0x/, "");
  if (cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
}
function uint8ArrayToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
var Class = class {
  constructor(..._args) {
  }
};
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
// @__NO_SIDE_EFFECTS__
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? void 0 : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return void 0;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = void 0;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err) {
        delete this[key];
        broke = broke || outer;
        throw err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: void 0 };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/core.js
var _a;
var _zodDesc = { value: void 0, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition();
      }
      try {
        return new Definition();
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition();
}
// @__NO_SIDE_EFFECTS__
function $constructor(name, initializer3, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = /* @__PURE__ */ new Set();
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized2 = protoMembers && /* @__PURE__ */ new WeakSet();
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = void 0;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer3(inst, def);
    if (initialized2) {
      const own2 = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own2;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own2;
      if (!initialized2.has(target)) {
        initialized2.add(target);
        members(target, protoMembers);
      }
    }
    const proto2 = _.prototype;
    for (const k in proto2) {
      if (!Object.prototype.hasOwnProperty.call(proto2, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto2[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;
  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = void 0;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
var $ZodAsyncError = class extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
};
var $ZodEncodeError = class extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
};
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: void 0, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = void 0;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, void 0, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error2.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error2, mapper = (issue2) => issue2.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error3, path = []) => {
    for (const issue2 of error3.issues) {
      if (issue2.code === "invalid_union" && issue2.errors.length) {
        issue2.errors.map((issues) => processError({ issues }, [...path, ...issue2.path]));
      } else if (issue2.code === "invalid_key") {
        processError({ issues: issue2.issues }, [...path, ...issue2.path]);
      } else if (issue2.code === "invalid_element") {
        processError({ issues: issue2.issues }, [...path, ...issue2.path]);
      } else {
        const fullpath = [...path, ...issue2.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue2));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue2));
              i++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node2 = curr[el];
            if (terminal) {
              node2._errors.push(mapper(issue2));
            }
            curr = node2;
            i++;
          }
        }
      }
    }
  };
  processError(error2);
  return fieldErrors;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError();
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var parse = /* @__PURE__ */ _parse($ZodRealError);
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var parseAsync = /* @__PURE__ */ _parseAsync($ZodRealError);
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var safeParse = /* @__PURE__ */ _safeParse($ZodRealError);
function failure(Err, issues, ctx) {
  let error2;
  return {
    success: false,
    get error() {
      if (!error2) {
        error2 = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = void 0;
        ctx = void 0;
      }
      return error2;
    },
    set error(e) {
      error2 = e;
      issues = void 0;
      ctx = void 0;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var safeParseAsync = /* @__PURE__ */ _safeParseAsync($ZodRealError);
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = ((schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== void 0) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === void 0)
      return false;
  }
  return validateFallback(schema, value, _ctx);
});
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError();
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse3 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse3(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse3 = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse3(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync3 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync3(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync3 = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync3(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version2) => {
  if (!version2)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version2}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var integer = /^-?\d+$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a3;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a3 = inst._zod).onattach ?? (_a3.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== void 0;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? (
      // `value % 0n` throws, and nothing is a multiple of zero — the number branch already fails this way via NaN
      def.value !== BigInt(0) && payload.value % def.value === BigInt(0)
    ) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units > def.maximum ? codePointLength(input) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a3;
  $ZodCheck.init(inst, def);
  (_a3 = inst._zod.def).when ?? (_a3.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a3, _b;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a3 = inst._zod).check ?? (_a3.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {
    });
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/doc.js
var Doc = class {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  // the compiler catches a child's throw and keeps writing into this doc, so the indent has to unwind with it
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split("\n").filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join("\n")}
};`);
    return factory(...Object.values(this.closed));
  }
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a3;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks2, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks2) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError();
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return checkResult.then((checkResult2) => inst._zod.parse(checkResult2, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary2) => {
            return handleCanaryResult(canary2, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError();
        return result.then((result2) => runChecks(result2, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  // Wrappers extend this by installing a richer factory over it; reading it eagerly would defeat the laziness.
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {
      }
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_2) {
      }
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === void 0)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);
      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== void 0 && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === void 0 ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base642 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base642.padEnd(Math.ceil(base642.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : void 0 : void 0;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {
      }
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = /* @__PURE__ */ new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse3 = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse3(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i = 0; i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result2) => handleArrayResult(result2, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  const isPresent = key in input;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== void 0 && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === void 0) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: void 0,
        path: [key]
      });
    }
    return;
  }
  if (result.value === void 0) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = void 0;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    // string-only: handleCatchall matches it against `for...in`, which never yields a symbol
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      // Describes the shape of the input, not the validity of the parsed value, so it never aborts. The parse still fails; the schema's own checks just get to run first, and an enclosing intersection can reconcile the key against a sibling operand.
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, /* @__PURE__ */ new Set());
        }
        for (const v of field.values)
          propValues[key].add(v);
        if (field.optin !== void 0)
          propValues[key].add(void 0);
      }
    }
    return propValues;
  });
  const isObject3 = isObject;
  const catchall = def.catchall;
  let value;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject3(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r2) => handlePropertyResult(r2, payload, key, input, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo2 = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo: memo2, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = /* @__PURE__ */ Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo2 ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== void 0;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject3 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject3(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== void 0) ? "optional" : void 0);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : void 0);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return void 0;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results2) => {
      return handleUnionResults(results2, payload, inst, ctx);
    });
  };
});
function discriminatorMap(def) {
  const map = /* @__PURE__ */ new Map();
  for (const option of def.options) {
    const values = option._zod.propValues?.[def.discriminator];
    if (!values || values.size === 0)
      throw new Error(`Invalid discriminated union option at index "${def.options.indexOf(option)}"`);
    for (const value of values) {
      if (map.has(value)) {
        if (value !== void 0)
          throw new Error(`Duplicate discriminator value "${String(value)}"`);
        map.set(value, null);
      } else {
        map.set(value, option);
      }
    }
  }
  return map;
}
var $ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("$ZodDiscriminatedUnion", (inst, def) => {
  def.inclusive = false;
  $ZodUnion.init(inst, def);
  const _super = inst._zod.parse;
  defineLazyInternal(inst, "propValues", (zod) => {
    const propValues = {};
    let undefinedCount = 0;
    for (const option of zod.def.options) {
      const pv = option._zod.propValues;
      if (!pv || Object.keys(pv).length === 0)
        throw new Error(`Invalid discriminated union option at index "${zod.def.options.indexOf(option)}"`);
      if (pv[zod.def.discriminator]?.has(void 0))
        undefinedCount++;
      for (const [k, v] of Object.entries(pv)) {
        if (!Object.prototype.hasOwnProperty.call(propValues, k)) {
          assignProp(propValues, k, /* @__PURE__ */ new Set());
        }
        for (const val of v) {
          propValues[k].add(val);
        }
      }
    }
    if (!zod.def.unionFallback && undefinedCount > 1)
      propValues[zod.def.discriminator]?.delete(void 0);
    return propValues;
  });
  def.options.forEach((option, i) => {
    const propShape = rawShape(option._zod.def);
    if (propShape && !Object.prototype.hasOwnProperty.call(propShape, def.discriminator)) {
      throw new Error(`Invalid discriminated union option at index "${i}"`);
    }
  });
  const disc = cached(() => discriminatorMap(def));
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isObject(input)) {
      payload.issues.push({
        code: "invalid_type",
        expected: "object",
        input,
        inst
      });
      return payload;
    }
    const value = input?.[def.discriminator];
    const opt = disc.value.get(value);
    if (opt && (value !== void 0 || ctx.direction !== "backward")) {
      return opt._zod.run(payload, ctx);
    }
    if (def.unionFallback || ctx.direction === "backward") {
      return _super(payload, ctx);
    }
    payload.issues.push({
      code: "invalid_union",
      errors: [],
      note: "No matching discriminator",
      discriminator: def.discriminator,
      options: Array.from(disc.value.keys()).filter((value2) => disc.value.get(value2) !== null),
      input,
      path: [def.discriminator],
      inst
    });
    return payload;
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left2, right2]) => {
        return handleIntersectionResults(payload, left2, right2);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = /* @__PURE__ */ new Map();
  let unrecIssue;
  const keyIssues = /* @__PURE__ */ new Map();
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodTuple = /* @__PURE__ */ $constructor("$ZodTuple", (inst, def) => {
  $ZodType.init(inst, def);
  const items2 = def.items;
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        input,
        inst,
        expected: "tuple",
        code: "invalid_type"
      });
      return payload;
    }
    payload.value = memo2 ? memo2.alloc(inst, payload, [], ctx) : [];
    const proms = [];
    const optinStart = getTupleOptStart(items2, "optin");
    const optoutStart = getTupleOptStart(items2, "optout");
    if (!def.rest) {
      if (input.length < optinStart) {
        payload.issues.push({
          code: "too_small",
          minimum: optinStart,
          inclusive: true,
          input,
          inst,
          origin: "array"
        });
        return payload;
      }
      if (input.length > items2.length) {
        payload.issues.push({
          code: "too_big",
          maximum: items2.length,
          inclusive: true,
          input,
          inst,
          origin: "array"
        });
      }
    }
    const itemResults = new Array(items2.length);
    const abortEarly = def.rest ? ctx?.abortEarly : void 0;
    let itemAborted = false;
    for (let i = 0; i < items2.length; i++) {
      const r = items2[i]._zod.run({ value: input[i], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((rr) => {
          itemResults[i] = rr;
        }));
      } else {
        itemResults[i] = r;
        if (abortEarly && !itemAborted && r.issues.length)
          itemAborted = aborted(r);
      }
    }
    if (def.rest && !itemAborted) {
      let i = items2.length - 1;
      const rest = input.slice(items2.length);
      let seen = payload.issues.length;
      for (const el of rest) {
        if (abortEarly && payload.issues.length !== seen) {
          if (aborted(payload, seen))
            break;
          seen = payload.issues.length;
        }
        i++;
        const result = def.rest._zod.run({ value: el, issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((r) => handleTupleResult(r, payload, i)));
        } else {
          handleTupleResult(result, payload, i);
        }
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => handleTupleResults(itemResults, payload, items2, input, optoutStart));
    }
    return handleTupleResults(itemResults, payload, items2, input, optoutStart);
  };
});
function getTupleOptStart(items2, key) {
  for (let i = items2.length - 1; i >= 0; i--) {
    const omittable = key === "optin" ? items2[i]._zod.optin !== void 0 : items2[i]._zod.optout === "optional";
    if (!omittable)
      return i + 1;
  }
  return 0;
}
function handleTupleResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
function handleTupleResults(itemResults, final, items2, input, optoutStart) {
  for (let i = 0; i < items2.length; i++) {
    const r = itemResults[i];
    const isPresent = i < input.length;
    if (!isPresent && i >= optoutStart && items2[i]._zod.optin === "optional") {
      final.value.length = i;
      break;
    }
    if (r.issues.length) {
      if (!isPresent && i >= optoutStart) {
        final.value.length = i;
        break;
      }
      final.issues.push(...prefixIssues(i, r.issues));
    }
    final.value[i] = r.value;
  }
  for (let i = final.value.length - 1; i >= input.length; i--) {
    if (items2[i]._zod.optout === "optional" && final.value[i] === void 0) {
      final.value.length = i;
    } else {
      break;
    }
  }
  return final;
}
var $ZodRecord = /* @__PURE__ */ $constructor("$ZodRecord", (inst, def) => {
  $ZodType.init(inst, def);
  const memo2 = globalConfig.memoizer;
  memo2?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!isPlainObject(input)) {
      payload.issues.push({
        expected: "record",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    const proms = [];
    const values = def.keyType._zod.values;
    if (values && !def.partial) {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      const recordKeys = /* @__PURE__ */ new Set();
      for (const key of values) {
        if (typeof key === "string" || typeof key === "number" || typeof key === "symbol") {
          recordKeys.add(typeof key === "number" ? key.toString() : key);
          if (key === "__proto__")
            continue;
          const keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
          if (keyResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (keyResult.issues.length) {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
            continue;
          }
          const outKey = keyResult.value;
          if (outKey === "__proto__")
            continue;
          const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
          if (result instanceof Promise) {
            proms.push(result.then((result2) => {
              if (result2.issues.length) {
                payload.issues.push(...prefixIssues(key, result2.issues));
              }
              payload.value[outKey] = result2.value;
            }));
          } else {
            if (result.issues.length) {
              payload.issues.push(...prefixIssues(key, result.issues));
            }
            payload.value[outKey] = result.value;
          }
        }
      }
      let unrecognized;
      for (const key in input) {
        if (!recordKeys.has(key)) {
          if (def.mode === "loose") {
            if (key === "__proto__")
              continue;
            payload.value[key] = input[key];
          } else {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          }
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    } else {
      payload.value = memo2 ? memo2.alloc(inst, payload, {}, ctx) : {};
      let unrecognized;
      for (const key of Reflect.ownKeys(input)) {
        if (key === "__proto__")
          continue;
        if (!Object.prototype.propertyIsEnumerable.call(input, key))
          continue;
        let keyResult = def.keyType._zod.run({ value: key, issues: [] }, ctx);
        if (keyResult instanceof Promise) {
          throw new Error("Async schemas not supported in object keys currently");
        }
        const checkNumericKey = typeof key === "string" && number.test(key) && keyResult.issues.length;
        if (checkNumericKey) {
          const retryResult = def.keyType._zod.run({ value: Number(key), issues: [] }, ctx);
          if (retryResult instanceof Promise) {
            throw new Error("Async schemas not supported in object keys currently");
          }
          if (retryResult.issues.length === 0) {
            keyResult = retryResult;
          }
        }
        if (keyResult.issues.length) {
          if (def.mode === "loose") {
            payload.value[key] = input[key];
          } else if (values) {
            unrecognized = unrecognized ?? [];
            unrecognized.push(key);
          } else {
            payload.issues.push({
              code: "invalid_key",
              origin: "record",
              issues: keyResult.issues.map((iss) => finalizeIssue(iss, ctx, config())),
              input: key,
              path: [key],
              inst
            });
          }
          continue;
        }
        const outKey = keyResult.value;
        if (outKey === "__proto__")
          continue;
        const result = def.valueType._zod.run({ value: input[key], issues: [] }, ctx);
        if (result instanceof Promise) {
          proms.push(result.then((result2) => {
            if (result2.issues.length) {
              payload.issues.push(...prefixIssues(key, result2.issues));
            }
            payload.value[outKey] = result2.value;
          }));
        } else {
          if (result.issues.length) {
            payload.issues.push(...prefixIssues(key, result.issues));
          }
          payload.value[outKey] = result.value;
        }
      }
      if (unrecognized && unrecognized.length > 0) {
        payload.issues.push({
          code: "unrecognized_keys",
          input,
          inst,
          keys: unrecognized,
          continue: true
        });
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
});
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  const values = new Set(def.values);
  inst._zod.values = values;
  defineLazyInternal(inst, "pattern", (zod) => {
    const vals = zod.def.values;
    return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError();
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? void 0 : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? /* @__PURE__ */ new Set([...values, void 0]) : void 0;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === void 0) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result2) => handleOptionalResult(payload, result2));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : void 0;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? /* @__PURE__ */ new Set([...zod.def.innerType._zod.values, null]) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleDefaultResult(result2, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === void 0) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === void 0) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== void 0)) : void 0;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleNonOptionalResult(result2, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === void 0) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result2) => handleCatchResult(payload, result2, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right2) => handlePipeResult(right2, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left2) => handlePipeResult(left2, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodPreprocess = /* @__PURE__ */ $constructor("$ZodPreprocess", (inst, def) => {
  $ZodPipe.init(inst, def);
});
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodLazy = /* @__PURE__ */ $constructor("$ZodLazy", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazy(inst._zod, "innerType", () => {
    const d = def;
    if (!d._cachedInner)
      d._cachedInner = def.getter();
    return d._cachedInner;
  });
  defineLazyInternal(inst, "pattern", (zod) => zod.innerType?._zod?.pattern);
  defineLazyInternal(inst, "propValues", (zod) => zod.innerType?._zod?.propValues);
  defineLazyInternal(inst, "optin", (zod) => zod.innerType?._zod?.optin ?? void 0);
  defineLazyInternal(inst, "optout", (zod) => zod.innerType?._zod?.optout ?? void 0);
  inst._zod.parse = (payload, ctx) => {
    const inner = inst._zod.innerType;
    return inner._zod.run(payload, ctx);
  };
});
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r2) => handleRefineResult(r2, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      // incorporates params.error into issue reporting
      path: [...inst._zod.def.path ?? []],
      // incorporates params.error into issue reporting
      continue: !inst._zod.def.abort
      // params: inst._zod.def.params,
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/memoizer.js
var $ZodCyclicError = class extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
};
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap();
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve2) {
  const cached2 = recursive.get(inst);
  if (cached2 !== void 0)
    return cached2 ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve2);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve2) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge2 = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge2(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    // `$ZodLazy` caches its inner on the def, so a resolved edge is followed exactly
    case "lazy": {
      const inner = def._cachedInner ?? (resolve2 ? inst._zod.innerType : void 0);
      merge2(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    // a leaf by choice: `parts` are regex fragments, not data positions
    case "template_literal":
    // leaves
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      kind;
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = /* @__PURE__ */ new WeakMap();
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open3 = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = void 0;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open3.push(entry);
    return empty;
  },
  guard(inst) {
    var _a3;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError();
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a3;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a3 = inst._zod).deferred ?? (_a3.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === void 0) {
          const walked = isRecursive(inst, /* @__PURE__ */ new Set(), false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input = payload.value;
        if (!isRef(input))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: /* @__PURE__ */ new WeakMap(), backEdges: void 0 };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = /* @__PURE__ */ new WeakSet());
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open3.length;
        const result = base(payload, ctx);
        handoff = void 0;
        const entry = open3.length > depth ? open3.pop() : void 0;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== void 0 && isRef(value) && backEdges.has(value);
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    // Compatibility: "nan" -> "NaN" for display
    nan: "NaN"
    // All other type names omitted - they fall back to raw values via ?? operator
  };
  function getTypeName(type, input) {
    if (type === "number" && typeof input === "number" && !Number.isFinite(input)) {
      return String(input);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue2) => {
    switch (issue2.code) {
      case "invalid_type": {
        const expected = getTypeName(issue2.expected);
        const receivedType = parsedType(issue2.input);
        const received = getTypeName(receivedType, issue2.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue2.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue2.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue2.values, "|")}`;
      case "too_big": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? "<=" : "<";
        const sizing = getSizing(issue2.origin);
        if (sizing)
          return `Too big: expected ${issue2.origin ?? "value"} to have ${adj}${issue2.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue2.origin ?? "value"} to be ${adj}${issue2.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue2.exact ? "exactly " : issue2.inclusive ? ">=" : ">";
        const sizing = getSizing(issue2.origin);
        if (sizing) {
          return `Too small: expected ${issue2.origin} to have ${adj}${issue2.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue2.origin} to be ${adj}${issue2.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue2;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue2.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue2.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue2.keys.length > 1 ? "s" : ""}: ${joinValues(issue2.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue2.origin}`;
      case "invalid_union":
        if (issue2.options && Array.isArray(issue2.options) && issue2.options.length > 0) {
          const opts = issue2.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue2.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue2.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/registries.js
var _a2;
var $ZodRegistry = class {
  constructor() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
  }
  add(schema, ..._meta) {
    const meta2 = _meta[0];
    this._map.set(schema, meta2);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.set(meta2.id, schema);
    }
    return this;
  }
  clear() {
    this._map = /* @__PURE__ */ new WeakMap();
    this._idmap = /* @__PURE__ */ new Map();
    return this;
  }
  remove(schema) {
    const meta2 = this._map.get(schema);
    if (meta2 && typeof meta2 === "object" && "id" in meta2) {
      this._idmap.delete(meta2.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : void 0;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
};
function registry() {
  return new $ZodRegistry();
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
// @__NO_SIDE_EFFECTS__
function _string(Class2, params) {
  return new Class2(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _email(Class2, params) {
  return new Class2({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _guid(Class2, params) {
  return new Class2({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uuidv7(Class2, params) {
  return new Class2({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _url(Class2, params) {
  return new Class2({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _emoji2(Class2, params) {
  return new Class2({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _nanoid(Class2, params) {
  return new Class2({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cuid2(Class2, params) {
  return new Class2({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ulid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _xid(Class2, params) {
  return new Class2({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ksuid(Class2, params) {
  return new Class2({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _ipv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv4(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _cidrv6(Class2, params) {
  return new Class2({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _base64url(Class2, params) {
  return new Class2({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _e164(Class2, params) {
  return new Class2({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _jwt(Class2, params) {
  return new Class2({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDateTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDate(Class2, params) {
  return new Class2({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoTime(Class2, params) {
  return new Class2({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _isoDuration(Class2, params) {
  return new Class2({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _number(Class2, params) {
  return new Class2(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
// @__NO_SIDE_EFFECTS__
function _int(Class2, params) {
  return new Class2({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _boolean(Class2, params) {
  return new Class2({
    type: "boolean",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _null2(Class2, params) {
  return new Class2({
    type: "null",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _unknown(Class2) {
  return new Class2({
    type: "unknown"
  });
}
// @__NO_SIDE_EFFECTS__
function _never(Class2, params) {
  return new Class2({
    type: "never",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
// @__NO_SIDE_EFFECTS__
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
// @__NO_SIDE_EFFECTS__
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
// @__NO_SIDE_EFFECTS__
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
// @__NO_SIDE_EFFECTS__
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
// @__NO_SIDE_EFFECTS__
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
// @__NO_SIDE_EFFECTS__
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
// @__NO_SIDE_EFFECTS__
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
// @__NO_SIDE_EFFECTS__
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
// @__NO_SIDE_EFFECTS__
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
// @__NO_SIDE_EFFECTS__
function _normalize(form) {
  return /* @__PURE__ */ _overwrite((input) => input.normalize(form));
}
// @__NO_SIDE_EFFECTS__
function _trim() {
  return /* @__PURE__ */ _overwrite((input) => input.trim());
}
// @__NO_SIDE_EFFECTS__
function _toLowerCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toLowerCase());
}
// @__NO_SIDE_EFFECTS__
function _toUpperCase() {
  return /* @__PURE__ */ _overwrite((input) => input.toUpperCase());
}
// @__NO_SIDE_EFFECTS__
function _slugify() {
  return /* @__PURE__ */ _overwrite((input) => slugify(input));
}
// @__NO_SIDE_EFFECTS__
function _array(Class2, element, params) {
  return new Class2({
    type: "array",
    element,
    // get element() {
    //   return element;
    // },
    ...normalizeParams(params)
  });
}
// @__NO_SIDE_EFFECTS__
function _custom(Class2, fn, _params) {
  const norm = normalizeParams(_params);
  norm.abort ?? (norm.abort = true);
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...norm
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _refine(Class2, fn, _params) {
  const schema = new Class2({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
// @__NO_SIDE_EFFECTS__
function _superRefine(fn, params) {
  const ch = /* @__PURE__ */ _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
// @__NO_SIDE_EFFECTS__
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {
    }),
    io: params?.io ?? "output",
    counter: 0,
    seen: /* @__PURE__ */ new Map(),
    sharedDefsExtractedFor: void 0,
    sharedEmitDoneFor: void 0,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? void 0
  };
}
function handleUnrepresentable(schema, ctx, json2, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === void 0 || result === "throw")
    throw new Error(message);
  Object.assign(json2, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a3;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: void 0, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = void 0;
  ctx.sharedEmitDoneFor = void 0;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta2 = ctx.metadataRegistry.get(schema);
  if (meta2)
    assignProps(result.schema, meta2);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a3 = result.schema).default ?? (_a3.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id2) => id2);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema2 = seen.schema;
    for (const key in schema2) {
      delete schema2[key];
    }
    schema2.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error(`Cycle detected: #/${seen.cycle?.join("/")}/<root>

Set the \`cycles\` parameter to \`"ref"\` to resolve cyclical schemas with defs.`);
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== void 0)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = /* @__PURE__ */ new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === void 0 || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members2) {
  const objects = [];
  for (const member of members2) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required2 = /* @__PURE__ */ new Set();
  for (const object2 of objects) {
    for (const key in object2.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === void 0)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object2.required ?? [])
      required2.add(key);
  }
  const folded = { type: "object", properties };
  if (required2.size)
    folded.required = [...required2];
  if (objects.every((object2) => object2.additionalProperties === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object2 of objects) {
      const constraint = undeclaredConstraint(object2);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded.additionalProperties = { allOf: constraints };
  }
  return folded;
}
function foldIntersection(json2) {
  const allOf = json2.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json2)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded = null;
  if (!unions.length) {
    folded = foldObjects(allOf);
  } else {
    const union2 = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union2[k]));
    if (Object.keys(union2).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union2);
    const branches = union2[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded = { [keyword]: branches };
  }
  if (!folded)
    return;
  delete json2.allOf;
  assignProps(json2, folded);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema2 = seen.def ?? seen.schema;
    const _cached = { ...schema2 };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema2.allOf = schema2.allOf ?? [];
        schema2.allOf.push(refSchema);
      } else {
        assignProps(schema2, refSchema);
      }
      assignProps(schema2, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema2[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema2) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema2[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema2.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema2) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema2[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema2[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema2,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = /* @__PURE__ */ new Map();
      for (const seen of ctx.seen.values()) {
        for (const json2 of [seen.schema, seen.def]) {
          const allOf = json2?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json2);
          else
            carriers.set(allOf, [json2]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json2 of carriers.get(allOf) ?? [])
          foldIntersection(json2);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {
  } else {
  }
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== void 0 && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {
  } else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: /* @__PURE__ */ new Set() };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === void 0 || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === void 0 || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = /* @__PURE__ */ new Set());
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch of list)
    contributors[ch._zod.def.check]?.(agg, ch._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== void 0)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== void 0)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== void 0)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== void 0)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== void 0)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== void 0) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
  // do not set
};
var exactPatterns = /* @__PURE__ */ new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json2 = _json;
  json2.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json2.minLength = minimum;
  if (typeof maximum === "number")
    json2.maxLength = maximum;
  if (format) {
    json2.format = formatMap[format] ?? format;
    if (json2.format === "")
      delete json2.format;
    if (format === "time" || laxFormat) {
      delete json2.format;
    }
  }
  if (contentEncoding)
    json2.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json2.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json2.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json2 = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json2.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json2.minimum = exclusiveMinimum;
      json2.exclusiveMinimum = true;
    } else {
      json2.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json2.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json2.maximum = exclusiveMaximum;
      json2.exclusiveMaximum = true;
    } else {
      json2.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json2.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = /* @__PURE__ */ new Set();
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json2, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== void 0)
      json2.multipleOf = first;
    if (rest.length)
      json2.allOf = [...json2.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json2, _params) => {
  json2.type = "boolean";
};
var bigintProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "BigInt cannot be represented in JSON Schema");
};
var symbolProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Symbols cannot be represented in JSON Schema");
};
var nullProcessor = (_schema, ctx, json2, _params) => {
  if (ctx.target === "openapi-3.0") {
    json2.type = "string";
    json2.nullable = true;
    json2.enum = [null];
  } else {
    json2.type = "null";
  }
};
var undefinedProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Undefined cannot be represented in JSON Schema");
};
var voidProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Void cannot be represented in JSON Schema");
};
var neverProcessor = (_schema, _ctx, json2, _params) => {
  json2.not = {};
};
var anyProcessor = (_schema, _ctx, _json, _params) => {
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {
};
var dateProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Date cannot be represented in JSON Schema");
};
var enumProcessor = (schema, _ctx, json2, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json2.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json2.type = "number";
  if (values.every((v) => typeof v === "string"))
    json2.type = "string";
  json2.enum = values;
};
var literalProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  if (def.values.length === 0) {
    json2.not = {};
    return;
  }
  const vals = [];
  for (const val of def.values) {
    if (val === void 0) {
      if (handleUnrepresentable(schema, ctx, json2, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json2, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      vals.push(Number(val));
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {
  } else if (vals.length === 1) {
    const val = vals[0];
    json2.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json2.enum = [val];
    } else {
      json2.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json2.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json2.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json2.type = "boolean";
    if (vals.every((v) => v === null))
      json2.type = "null";
    json2.enum = vals;
  }
};
var nanProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "NaN cannot be represented in JSON Schema");
};
var templateLiteralProcessor = (schema, _ctx, json2, _params) => {
  const _json = json2;
  const pattern = schema._zod.pattern;
  if (!pattern)
    throw new Error("Pattern not found in template literal");
  _json.type = "string";
  _json.pattern = pattern.source;
};
var fileProcessor = (schema, _ctx, json2, _params) => {
  const _json = json2;
  _json.type = "string";
  _json.format = "binary";
  _json.contentEncoding = "binary";
  const { minimum, maximum, mime } = aggregateChecks(schema);
  if (minimum !== void 0)
    _json.minLength = minimum;
  if (maximum !== void 0)
    _json.maxLength = maximum;
  if (!mime)
    return;
  if (mime.length === 0)
    _json.not = {};
  else if (mime.length === 1)
    _json.contentMediaType = mime[0];
  else
    _json.anyOf = mime.map((m) => ({ contentMediaType: m }));
};
var successProcessor = (_schema, _ctx, json2, _params) => {
  json2.type = "boolean";
};
var customProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Custom types cannot be represented in JSON Schema");
};
var functionProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Function types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Transforms cannot be represented in JSON Schema");
};
var mapProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Map cannot be represented in JSON Schema");
};
var setProcessor = (schema, ctx, json2, params) => {
  handleUnrepresentable(schema, ctx, json2, params, "Set cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json2 = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json2.minItems = minimum;
  if (typeof maximum === "number")
    json2.maxItems = maximum;
  json2.type = "array";
  json2.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json2 = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json2, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json2.type = "object";
  json2.properties = {};
  for (const key in shape) {
    assignProp(json2.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field) === void 0 : field._zod.optout === void 0) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json2.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json2.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json2.additionalProperties = false;
  } else if (def.catchall) {
    json2.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json2.oneOf = options;
  } else {
    json2.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => "allOf" in val && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json2.allOf = allOf;
  ctx.intersections.push(allOf);
};
var tupleProcessor = (schema, ctx, _json, params) => {
  const json2 = _json;
  const def = schema._zod.def;
  json2.type = "array";
  const prefixPath = ctx.target === "draft-2020-12" ? "prefixItems" : "items";
  const restPath = ctx.target === "draft-2020-12" ? "items" : ctx.target === "openapi-3.0" ? "items" : "additionalItems";
  const prefixItems = def.items.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, prefixPath, i]
  }));
  const rest = def.rest ? processSchema(def.rest, ctx, {
    ...params,
    path: [...params.path, restPath, ...ctx.target === "openapi-3.0" ? [def.items.length] : []]
  }) : null;
  let minItems = def.items.length;
  while (minItems > 0) {
    const item = def.items[minItems - 1];
    const optional2 = ctx.io === "input" ? inputOptin(item) !== void 0 : item._zod.optout === "optional";
    if (!optional2)
      break;
    minItems--;
  }
  const maxItems = def.items.length;
  const isClosed = !def.rest;
  if (ctx.target === "draft-2020-12") {
    json2.prefixItems = prefixItems;
    if (isClosed) {
      json2.items = false;
    } else if (rest) {
      json2.items = rest;
    }
    if (minItems > 0)
      json2.minItems = minItems;
    if (isClosed)
      json2.maxItems = maxItems;
  } else if (ctx.target === "openapi-3.0") {
    json2.items = {
      anyOf: prefixItems
    };
    if (rest) {
      json2.items.anyOf.push(rest);
    }
    if (minItems > 0)
      json2.minItems = minItems;
    if (isClosed)
      json2.maxItems = maxItems;
  } else {
    json2.items = prefixItems;
    if (isClosed) {
      json2.additionalItems = false;
    } else if (rest) {
      json2.additionalItems = rest;
    }
    if (minItems > 0)
      json2.minItems = minItems;
    if (isClosed)
      json2.maxItems = maxItems;
  }
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json2.minItems = minimum;
  if (typeof maximum === "number")
    json2.maxItems = maximum;
};
function stringifyKeyNames(bySchema, json2, visited) {
  if (json2.$ref) {
    if (visited.has(json2))
      return json2;
    visited.add(json2);
    const def = bySchema.get(json2)?.def;
    if (!def)
      return json2;
    const inlined = stringifyKeyNames(bySchema, def, visited);
    return inlined === def ? json2 : inlined;
  }
  for (const keyword of ["anyOf", "oneOf"]) {
    const branches = json2[keyword];
    if (!Array.isArray(branches))
      continue;
    const mapped = branches.map((branch) => stringifyKeyNames(bySchema, branch, visited));
    if (mapped.some((branch, i) => branch !== branches[i]))
      json2 = { ...json2, [keyword]: mapped };
  }
  const types = Array.isArray(json2.type) ? json2.type : [json2.type];
  const numericType = !types.includes("string") && types.some((t) => t === "number" || t === "integer");
  const values = json2.enum ?? (json2.const !== void 0 ? [json2.const] : void 0);
  if (!numericType && !values?.some((v) => typeof v === "number"))
    return json2;
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf, format, id, ...rest } = json2;
  if (rest.enum)
    rest.enum = rest.enum.map((v) => typeof v === "number" ? String(v) : v);
  else if (typeof rest.const === "number")
    rest.const = String(rest.const);
  if (!numericType)
    return rest;
  rest.type = "string";
  if (!values)
    rest.pattern = (types.includes("number") ? number : integer).source;
  return rest;
}
var pendingRecords = /* @__PURE__ */ new WeakMap();
function rewriteKeyNames(ctx) {
  const bySchema = /* @__PURE__ */ new Map();
  for (const entry of ctx.seen.values()) {
    if (entry.def && !bySchema.has(entry.schema))
      bySchema.set(entry.schema, entry);
  }
  const rewrites = /* @__PURE__ */ new Map();
  for (const record2 of pendingRecords.get(ctx) ?? []) {
    const seen = ctx.seen.get(record2);
    const names = (seen?.def ?? seen?.schema)?.propertyNames;
    if (!names || names === true || rewrites.has(names))
      continue;
    const rewritten = stringifyKeyNames(bySchema, names, /* @__PURE__ */ new Set());
    if (rewritten !== names)
      rewrites.set(names, rewritten);
  }
  if (!rewrites.size)
    return;
  for (const entry of ctx.seen.values()) {
    for (const carrier of [entry.schema, entry.def]) {
      const rewritten = carrier && rewrites.get(carrier.propertyNames);
      if (rewritten)
        carrier.propertyNames = rewritten;
    }
  }
}
var recordProcessor = (schema, ctx, _json, params) => {
  const json2 = _json;
  const def = schema._zod.def;
  json2.type = "object";
  const keyType = def.keyType;
  const patterns = aggregateChecks(keyType).patterns;
  if (def.mode === "loose" && patterns && patterns.size > 0) {
    const valueSchema = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "patternProperties", "*"]
    });
    json2.patternProperties = {};
    for (const pattern of patterns) {
      assignProp(json2.patternProperties, exactPattern(pattern).source, valueSchema);
    }
  } else {
    if (ctx.target === "draft-07" || ctx.target === "draft-2020-12") {
      json2.propertyNames = processSchema(def.keyType, ctx, {
        ...params,
        path: [...params.path, "propertyNames"]
      });
      let pending = pendingRecords.get(ctx);
      if (!pending) {
        pending = [];
        pendingRecords.set(ctx, pending);
        ctx.deferred.push(() => rewriteKeyNames(ctx));
      }
      pending.push(schema);
    }
    json2.additionalProperties = processSchema(def.valueType, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
  const keyValues = keyType._zod.values;
  const omittableOnInput = ctx.io === "input" && inputOptin(def.valueType) !== void 0;
  if (keyValues && !def.partial && !omittableOnInput) {
    const validKeyValues = [...keyValues].filter((v) => typeof v === "string" || typeof v === "number");
    if (validKeyValues.length > 0) {
      json2.required = validKeyValues.map(String);
    }
  }
};
var nullableProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json2.nullable = true;
  } else {
    json2.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = /* @__PURE__ */ Symbol();
function serializeDefaultValue(value, schema, ctx, json2, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json2, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json2, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json2.default = value;
};
var prefaultProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json2, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json2._prefault = value;
};
var catchProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(void 0);
  } catch {
    handleUnrepresentable(schema, ctx, json2, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json2.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json2, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json2.readOnly = true;
};
var promiseProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var lazyProcessor = (schema, ctx, _json, params) => {
  const innerType = schema._zod.innerType;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var allProcessors = {
  string: stringProcessor,
  number: numberProcessor,
  boolean: booleanProcessor,
  bigint: bigintProcessor,
  symbol: symbolProcessor,
  null: nullProcessor,
  undefined: undefinedProcessor,
  void: voidProcessor,
  never: neverProcessor,
  any: anyProcessor,
  unknown: unknownProcessor,
  date: dateProcessor,
  enum: enumProcessor,
  literal: literalProcessor,
  nan: nanProcessor,
  template_literal: templateLiteralProcessor,
  file: fileProcessor,
  success: successProcessor,
  custom: customProcessor,
  function: functionProcessor,
  transform: transformProcessor,
  map: mapProcessor,
  set: setProcessor,
  array: arrayProcessor,
  object: objectProcessor,
  union: unionProcessor,
  intersection: intersectionProcessor,
  tuple: tupleProcessor,
  record: recordProcessor,
  nullable: nullableProcessor,
  nonoptional: nonoptionalProcessor,
  default: defaultProcessor,
  prefault: prefaultProcessor,
  catch: catchProcessor,
  pipe: pipeProcessor,
  readonly: readonlyProcessor,
  promise: promiseProcessor,
  optional: optionalProcessor,
  lazy: lazyProcessor
};
function toJSONSchema(input, params) {
  if ("_idmap" in input) {
    const registry2 = input;
    const ctx2 = initializeContext({ ...params, processors: allProcessors });
    const defs = {};
    for (const entry of registry2._idmap.entries()) {
      const [_, schema] = entry;
      processSchema(schema, ctx2);
    }
    const schemas = {};
    const external = {
      registry: registry2,
      uri: params?.uri,
      defs
    };
    ctx2.external = external;
    for (const entry of registry2._idmap.entries()) {
      const [key, schema] = entry;
      extractDefs(ctx2, schema);
      assignProp(schemas, key, finalize(ctx2, schema));
    }
    if (Object.keys(defs).length > 0) {
      const defsSegment = ctx2.target === "draft-2020-12" ? "$defs" : "definitions";
      schemas.__shared = {
        [defsSegment]: defs
      };
    }
    return { schemas };
  }
  const ctx = initializeContext({ ...params, processors: allProcessors });
  processSchema(input, ctx);
  extractDefs(ctx, input);
  return finalize(ctx, input);
}

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue2) => {
    self.issues.push(issue2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues2) => {
    self.issues.push(...issues2);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodError = /* @__PURE__ */ $constructor("ZodError", initializer2);
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, void 0, {
  Parent: Error
});

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/parse.js
var parse2 = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync2 = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse2 = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync2 = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../node_modules/.pnpm/zod@4.6.7/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(util_exports.mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta2) {
    reg.add(this, meta2);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(void 0).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  // Overrides core's `~standard` to add `jsonSchema`. Must stay a prototype entry: redefining it per instance demotes instances to dictionary mode.
  get "~standard"() {
    return util_exports.hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    util_exports.own(this, "~standard", value);
  },
  parse: function _parse2(data, params) {
    return parse2(this, data, params, { callee: _parse2 });
  },
  parseAsync: async function _parseAsync2(data, params) {
    return await parseAsync2(this, data, params, { callee: _parseAsync2 });
  },
  safeParse(data, params) {
    return safeParse2(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync2(this, data, params);
  },
  // `spa` is an alias: same function object as `safeParseAsync`, as before.
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    util_exports.own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode2(data, params) {
    return encode(this, data, params, { callee: _encode2 });
  },
  decode: function _decode2(data, params) {
    return decode(this, data, params, { callee: _decode2 });
  },
  encodeAsync: async function _encodeAsync2(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync2 });
  },
  decodeAsync: async function _decodeAsync2(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync2 });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  // Reads through to the registry on every access, so it must not cache.
  get description() {
    return globalRegistry.get(this)?.description;
  },
  // No setter: `schema._def = x` throws, as it did when `_def` was a non-writable own property.
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor(
  "_ZodString",
  (inst, def) => {
    $ZodString.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json2, params) => stringProcessor(inst, ctx, json2, params);
  },
  /* @__PURE__ */ util_exports.derived({
    format: (inst) => aggregateChecks(inst).format ?? null,
    minLength: (inst) => aggregateChecks(inst).minimum ?? null,
    maxLength: (inst) => aggregateChecks(inst).maximum ?? null
  }, {
    regex(...args) {
      return this.check(_regex(...args));
    },
    includes(...args) {
      return this.check(_includes(...args));
    },
    startsWith(...args) {
      return this.check(_startsWith(...args));
    },
    endsWith(...args) {
      return this.check(_endsWith(...args));
    },
    min(...args) {
      return this.check(_minLength(...args));
    },
    max(...args) {
      return this.check(_maxLength(...args));
    },
    length(...args) {
      return this.check(_length(...args));
    },
    nonempty(...args) {
      return this.check(_minLength(1, ...args));
    },
    lowercase(params) {
      return this.check(_lowercase(params));
    },
    uppercase(params) {
      return this.check(_uppercase(params));
    },
    trim() {
      return this.check(_trim());
    },
    normalize(...args) {
      return this.check(_normalize(...args));
    },
    toLowerCase() {
      return this.check(_toLowerCase());
    },
    toUpperCase() {
      return this.check(_toUpperCase());
    },
    slugify() {
      return this.check(_slugify());
    }
  })
);
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
function uuid2(params) {
  return _uuid(ZodUUID, params);
}
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor(
  "ZodNumber",
  (inst, def) => {
    $ZodNumber.init(inst, def);
    ZodType.init(inst, def);
    inst._zod.processJSONSchema = (ctx, json2, params) => numberProcessor(inst, ctx, json2, params);
    inst.isFinite = true;
  },
  /* @__PURE__ */ util_exports.derived({
    minValue: (inst) => {
      const { minimum, exclusiveMinimum } = aggregateChecks(inst);
      return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
    },
    maxValue: (inst) => {
      const { maximum, exclusiveMaximum } = aggregateChecks(inst);
      return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
    },
    isInt: (inst) => {
      const { isInt, multipleOf } = aggregateChecks(inst);
      return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
    },
    format: (inst) => aggregateChecks(inst).format ?? null
  }, {
    gt(value, params) {
      return this.check(_gt(value, params));
    },
    gte(value, params) {
      return this.check(_gte(value, params));
    },
    min(value, params) {
      return this.check(_gte(value, params));
    },
    lt(value, params) {
      return this.check(_lt(value, params));
    },
    lte(value, params) {
      return this.check(_lte(value, params));
    },
    max(value, params) {
      return this.check(_lte(value, params));
    },
    int(params) {
      return this.check(int(params));
    },
    safe(params) {
      return this.check(int(params));
    },
    positive(params) {
      return this.check(_gt(0, params));
    },
    nonnegative(params) {
      return this.check(_gte(0, params));
    },
    negative(params) {
      return this.check(_lt(0, params));
    },
    nonpositive(params) {
      return this.check(_lte(0, params));
    },
    multipleOf(value, params) {
      return this.check(_multipleOf(value, params));
    },
    step(value, params) {
      return this.check(_multipleOf(value, params));
    },
    finite() {
      return this;
    }
  })
);
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => booleanProcessor(inst, ctx, json2, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => nullProcessor(inst, ctx, json2, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => unknownProcessor(inst, ctx, json2, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => neverProcessor(inst, ctx, json2, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => arrayProcessor(inst, ctx, json2, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => objectProcessor(inst, ctx, json2, params);
  util_exports.installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(util_exports.mergeDefs(this._zod.def, { catchall: void 0 }));
  },
  extend(incoming) {
    return util_exports.extend(this, incoming);
  },
  safeExtend(incoming) {
    return util_exports.safeExtend(this, incoming);
  },
  merge(other) {
    return util_exports.merge(this, other);
  },
  pick(mask) {
    return util_exports.pick(this, mask);
  },
  omit(mask) {
    return util_exports.omit(this, mask);
  },
  partial(...args) {
    return util_exports.partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return util_exports.partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return util_exports.required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...util_exports.normalizeParams(params)
  };
  return new ZodObject(def);
}
function strictObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: never(),
    ...util_exports.normalizeParams(params)
  });
}
function looseObject(shape, params) {
  return new ZodObject({
    type: "object",
    shape,
    catchall: unknown(),
    ...util_exports.normalizeParams(params)
  });
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => unionProcessor(inst, ctx, json2, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...util_exports.normalizeParams(params)
  });
}
var ZodDiscriminatedUnion = /* @__PURE__ */ $constructor("ZodDiscriminatedUnion", (inst, def) => {
  ZodUnion.init(inst, def);
  $ZodDiscriminatedUnion.init(inst, def);
});
function discriminatedUnion(discriminator, options, params) {
  return new ZodDiscriminatedUnion({
    type: "union",
    options,
    discriminator,
    ...util_exports.normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => intersectionProcessor(inst, ctx, json2, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodTuple = /* @__PURE__ */ $constructor("ZodTuple", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTuple.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => tupleProcessor(inst, ctx, json2, params);
}, {
  rest(rest) {
    return this.clone({
      ...this._zod.def,
      rest
    });
  },
  partial() {
    const def = this._zod.def;
    if (def.checks?.length)
      throw new Error(".partial() cannot be used on tuple schemas containing refinements");
    return this.clone({
      ...def,
      items: def.items.map((item) => new ZodOptional({ type: "optional", innerType: item }))
    });
  }
});
function tuple(items2, _paramsOrRest, _params) {
  const hasRest = _paramsOrRest instanceof $ZodType;
  const params = hasRest ? _params : _paramsOrRest;
  const rest = hasRest ? _paramsOrRest : null;
  return new ZodTuple({
    type: "tuple",
    items: items2,
    rest,
    ...util_exports.normalizeParams(params)
  });
}
var ZodRecord = /* @__PURE__ */ $constructor("ZodRecord", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodRecord.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => recordProcessor(inst, ctx, json2, params);
  inst.keyType = def.keyType;
  inst.valueType = def.valueType;
});
function record(keyType, valueType, params) {
  if (!valueType || !valueType._zod) {
    return new ZodRecord({
      type: "record",
      keyType: string2(),
      valueType: keyType,
      ...util_exports.normalizeParams(valueType)
    });
  }
  return new ZodRecord({
    type: "record",
    keyType,
    valueType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => enumProcessor(inst, ctx, json2, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...util_exports.normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...util_exports.normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => literalProcessor(inst, ctx, json2, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...util_exports.normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => transformProcessor(inst, ctx, json2, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(util_exports.issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(util_exports.issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output2) => {
        payload.value = output2;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => optionalProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => optionalProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => nullableProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => defaultProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => prefaultProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : util_exports.shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => nonoptionalProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...util_exports.normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => catchProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : util_exports.constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => pipeProcessor(inst, ctx, json2, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
    // ...util.normalizeParams(params),
  });
}
var ZodPreprocess = /* @__PURE__ */ $constructor("ZodPreprocess", (inst, def) => {
  ZodPipe.init(inst, def);
  $ZodPreprocess.init(inst, def);
});
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => readonlyProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodLazy = /* @__PURE__ */ $constructor("ZodLazy", (inst, def) => {
  $ZodLazy.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => lazyProcessor(inst, ctx, json2, params);
  inst.unwrap = () => inst._zod.def.getter();
});
function lazy(getter) {
  return new ZodLazy({
    type: "lazy",
    getter
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json2, params) => customProcessor(inst, ctx, json2, params);
});
function custom(fn, _params) {
  return _custom(ZodCustom, fn ?? (() => true), _params);
}
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
function json(params) {
  const jsonSchema = lazy(() => {
    return union([string2(params), number2(), boolean2(), _null3(), array(jsonSchema), record(string2(), jsonSchema)]);
  });
  return jsonSchema;
}
function preprocess(fn, schema) {
  return new ZodPreprocess({
    type: "pipe",
    in: transform(fn),
    out: schema
  });
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/descriptors.js
var ScalarType;
(function(ScalarType2) {
  ScalarType2[ScalarType2["DOUBLE"] = 1] = "DOUBLE";
  ScalarType2[ScalarType2["FLOAT"] = 2] = "FLOAT";
  ScalarType2[ScalarType2["INT64"] = 3] = "INT64";
  ScalarType2[ScalarType2["UINT64"] = 4] = "UINT64";
  ScalarType2[ScalarType2["INT32"] = 5] = "INT32";
  ScalarType2[ScalarType2["FIXED64"] = 6] = "FIXED64";
  ScalarType2[ScalarType2["FIXED32"] = 7] = "FIXED32";
  ScalarType2[ScalarType2["BOOL"] = 8] = "BOOL";
  ScalarType2[ScalarType2["STRING"] = 9] = "STRING";
  ScalarType2[ScalarType2["BYTES"] = 12] = "BYTES";
  ScalarType2[ScalarType2["UINT32"] = 13] = "UINT32";
  ScalarType2[ScalarType2["SFIXED32"] = 15] = "SFIXED32";
  ScalarType2[ScalarType2["SFIXED64"] = 16] = "SFIXED64";
  ScalarType2[ScalarType2["SINT32"] = 17] = "SINT32";
  ScalarType2[ScalarType2["SINT64"] = 18] = "SINT64";
})(ScalarType || (ScalarType = {}));

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wire/varint.js
function varint64read() {
  const buf = this.buf;
  let pos = this.pos;
  let lo = 0;
  let hi = 0;
  for (let shift = 0; shift < 28; shift += 7) {
    const b = buf[pos++];
    lo |= (b & 127) << shift;
    if ((b & 128) == 0) {
      this.pos = pos;
      this.assertBounds();
      this.varint64Lo = lo;
      this.varint64Hi = hi;
      return;
    }
  }
  const middleByte = buf[pos++];
  lo |= (middleByte & 15) << 28;
  hi = (middleByte & 112) >> 4;
  if ((middleByte & 128) == 0) {
    this.pos = pos;
    this.assertBounds();
    this.varint64Lo = lo;
    this.varint64Hi = hi;
    return;
  }
  for (let shift = 3; shift <= 31; shift += 7) {
    const b = buf[pos++];
    hi |= (b & 127) << shift;
    if ((b & 128) == 0) {
      this.pos = pos;
      this.assertBounds();
      this.varint64Lo = lo;
      this.varint64Hi = hi;
      return;
    }
  }
  throw new Error("invalid varint");
}
var TWO_PWR_32_DBL = 4294967296;
function int64FromString(dec) {
  const minus = dec[0] === "-";
  if (minus) {
    dec = dec.slice(1);
  }
  const base = 1e6;
  let lowBits = 0;
  let highBits = 0;
  function add1e6digit(begin, end) {
    const digit1e6 = Number(dec.slice(begin, end));
    highBits *= base;
    lowBits = lowBits * base + digit1e6;
    if (lowBits >= TWO_PWR_32_DBL) {
      highBits = highBits + (lowBits / TWO_PWR_32_DBL | 0);
      lowBits = lowBits % TWO_PWR_32_DBL;
    }
  }
  add1e6digit(-24, -18);
  add1e6digit(-18, -12);
  add1e6digit(-12, -6);
  add1e6digit(-6);
  return minus ? negate(lowBits, highBits) : newBits(lowBits, highBits);
}
function int64ToString(lo, hi) {
  let bits = newBits(lo, hi);
  const negative = bits.hi & 2147483648;
  if (negative) {
    bits = negate(bits.lo, bits.hi);
  }
  const result = uInt64ToString(bits.lo, bits.hi);
  return negative ? "-" + result : result;
}
function uInt64ToString(lo, hi) {
  ({ lo, hi } = toUnsigned(lo, hi));
  if (hi <= 2097151) {
    return String(TWO_PWR_32_DBL * hi + lo);
  }
  const low = lo & 16777215;
  const mid = (lo >>> 24 | hi << 8) & 16777215;
  const high = hi >> 16 & 65535;
  let digitA = low + mid * 6777216 + high * 6710656;
  let digitB = mid + high * 8147497;
  let digitC = high * 2;
  const base = 1e7;
  if (digitA >= base) {
    digitB += Math.floor(digitA / base);
    digitA %= base;
  }
  if (digitB >= base) {
    digitC += Math.floor(digitB / base);
    digitB %= base;
  }
  return digitC.toString() + decimalFrom1e7WithLeadingZeros(digitB) + decimalFrom1e7WithLeadingZeros(digitA);
}
function toUnsigned(lo, hi) {
  return { lo: lo >>> 0, hi: hi >>> 0 };
}
function newBits(lo, hi) {
  return { lo: lo | 0, hi: hi | 0 };
}
function negate(lowBits, highBits) {
  highBits = ~highBits;
  if (lowBits) {
    lowBits = ~lowBits + 1;
  } else {
    highBits += 1;
  }
  return newBits(lowBits, highBits);
}
var decimalFrom1e7WithLeadingZeros = (digit1e7) => {
  const partial2 = String(digit1e7);
  return "0000000".slice(partial2.length) + partial2;
};
function varint32write(value, bytes) {
  if (value >>> 0 < 128) {
    bytes.push(value);
    return;
  }
  if (value >= 0) {
    while (value > 127) {
      bytes.push(value & 127 | 128);
      value = value >>> 7;
    }
    bytes.push(value);
  } else {
    for (let i = 0; i < 9; i++) {
      bytes.push(value & 127 | 128);
      value = value >> 7;
    }
    bytes.push(1);
  }
}
function varint32read() {
  let b = this.buf[this.pos++];
  if ((b & 128) === 0) {
    this.assertBounds();
    return b;
  }
  let result = b & 127;
  b = this.buf[this.pos++];
  result |= (b & 127) << 7;
  if ((b & 128) === 0) {
    this.assertBounds();
    return result;
  }
  b = this.buf[this.pos++];
  result |= (b & 127) << 14;
  if ((b & 128) === 0) {
    this.assertBounds();
    return result;
  }
  b = this.buf[this.pos++];
  result |= (b & 127) << 21;
  if ((b & 128) === 0) {
    this.assertBounds();
    return result;
  }
  b = this.buf[this.pos++];
  result |= (b & 15) << 28;
  for (let readBytes = 5; (b & 128) !== 0 && readBytes < 10; readBytes++)
    b = this.buf[this.pos++];
  if ((b & 128) !== 0)
    throw new Error("invalid varint");
  this.assertBounds();
  return result >>> 0;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/proto-int64.js
var protoInt64 = /* @__PURE__ */ makeInt64Support();
function makeInt64Support() {
  const dv = new DataView(new ArrayBuffer(8));
  const ok = typeof BigInt === "function" && typeof dv.getBigInt64 === "function" && typeof dv.getBigUint64 === "function" && typeof dv.setBigInt64 === "function" && typeof dv.setBigUint64 === "function" && (!!globalThis.Deno || !!globalThis.Bun || typeof process != "object" || typeof process.env != "object" || process.env.BUF_BIGINT_DISABLE !== "1");
  if (ok) {
    const MIN = BigInt("-9223372036854775808");
    const MAX = BigInt("9223372036854775807");
    const UMIN = BigInt("0");
    const UMAX = BigInt("18446744073709551615");
    return {
      zero: BigInt(0),
      supported: true,
      parse(value) {
        const bi = typeof value == "bigint" ? value : BigInt(value);
        if (bi > MAX || bi < MIN) {
          throw new Error(`invalid int64: ${value}`);
        }
        return bi;
      },
      uParse(value) {
        const bi = typeof value == "bigint" ? value : BigInt(value);
        if (bi > UMAX || bi < UMIN) {
          throw new Error(`invalid uint64: ${value}`);
        }
        return bi;
      },
      enc(value) {
        dv.setBigInt64(0, this.parse(value), true);
        return {
          lo: dv.getInt32(0, true),
          hi: dv.getInt32(4, true)
        };
      },
      uEnc(value) {
        dv.setBigInt64(0, this.uParse(value), true);
        return {
          lo: dv.getInt32(0, true),
          hi: dv.getInt32(4, true)
        };
      },
      dec(lo, hi) {
        dv.setInt32(0, lo, true);
        dv.setInt32(4, hi, true);
        return dv.getBigInt64(0, true);
      },
      uDec(lo, hi) {
        dv.setInt32(0, lo, true);
        dv.setInt32(4, hi, true);
        return dv.getBigUint64(0, true);
      }
    };
  }
  return {
    zero: "0",
    supported: false,
    parse(value) {
      if (typeof value != "string") {
        value = value.toString();
      }
      assertInt64String(value);
      return value;
    },
    uParse(value) {
      if (typeof value != "string") {
        value = value.toString();
      }
      assertUInt64String(value);
      return value;
    },
    enc(value) {
      if (typeof value != "string") {
        value = value.toString();
      }
      assertInt64String(value);
      return int64FromString(value);
    },
    uEnc(value) {
      if (typeof value != "string") {
        value = value.toString();
      }
      assertUInt64String(value);
      return int64FromString(value);
    },
    dec(lo, hi) {
      return int64ToString(lo, hi);
    },
    uDec(lo, hi) {
      return uInt64ToString(lo, hi);
    }
  };
}
function assertInt64String(value) {
  if (!/^-?[0-9]+$/.test(value)) {
    throw new Error("invalid int64: " + value);
  }
}
function assertUInt64String(value) {
  if (!/^[0-9]+$/.test(value)) {
    throw new Error("invalid uint64: " + value);
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/scalar.js
function scalarZeroValue(type, longAsString) {
  switch (type) {
    case ScalarType.STRING:
      return "";
    case ScalarType.BOOL:
      return false;
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      return 0;
    case ScalarType.INT64:
    case ScalarType.UINT64:
    case ScalarType.SFIXED64:
    case ScalarType.FIXED64:
    case ScalarType.SINT64:
      return longAsString ? "0" : protoInt64.zero;
    case ScalarType.BYTES:
      return new Uint8Array(0);
    default:
      return 0;
  }
}
function isScalarZeroValue(type, value) {
  switch (type) {
    case ScalarType.BOOL:
      return value === false;
    case ScalarType.STRING:
      return value === "";
    case ScalarType.BYTES:
      return value instanceof Uint8Array && !value.byteLength;
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      return Object.is(value, 0);
    default:
      return value == 0;
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/error.js
var errorNames = [
  "FieldValueInvalidError",
  "FieldListRangeError",
  "ForeignFieldError"
];
var FieldError = class extends Error {
  constructor(fieldOrOneof, message, name = "FieldValueInvalidError") {
    super(message);
    this.name = name;
    this.field = () => fieldOrOneof;
  }
};
function isFieldError(arg) {
  return arg instanceof Error && errorNames.includes(arg.name) && "field" in arg && typeof arg.field == "function";
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/unsafe.js
var IMPLICIT = 2;
var unsafeLocal = /* @__PURE__ */ Symbol.for("reflect unsafe local");
function unsafeOneofCase(target, oneof) {
  const c = target[oneof.localName].case;
  if (c === void 0) {
    return c;
  }
  return oneof.fields.find((f) => f.localName === c);
}
function unsafeIsSet(target, field) {
  const name = field.localName;
  if (field.oneof) {
    return target[field.oneof.localName].case === name;
  }
  if (field.presence != IMPLICIT) {
    return target[name] !== void 0 && Object.prototype.hasOwnProperty.call(target, name);
  }
  switch (field.fieldKind) {
    case "list":
      return target[name].length > 0;
    case "map":
      return Object.keys(target[name]).length > 0;
    case "scalar":
      return !isScalarZeroValue(field.scalar, target[name]);
    case "enum":
      return target[name] !== field.enum.values[0].number;
  }
  throw new Error("message field with implicit presence");
}
function unsafeIsSetExplicit(target, localName) {
  return Object.prototype.hasOwnProperty.call(target, localName) && target[localName] !== void 0;
}
function unsafeGet(target, field) {
  if (field.oneof) {
    const oneof = target[field.oneof.localName];
    if (oneof.case === field.localName) {
      return oneof.value;
    }
    return void 0;
  }
  return target[field.localName];
}
function unsafeSet(target, field, value) {
  if (field.oneof) {
    target[field.oneof.localName] = {
      case: field.localName,
      value
    };
  } else {
    target[field.localName] = value;
  }
}
function setOwn(obj, key, value) {
  if (key === "__proto__") {
    Object.defineProperty(obj, "__proto__", {
      value,
      writable: true,
      enumerable: true,
      configurable: true
    });
  } else {
    obj[key] = value;
  }
}
function getOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : void 0;
}
function unsafeClear(target, field) {
  const name = field.localName;
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    if (target[oneofLocalName].case === name) {
      target[oneofLocalName] = { case: void 0 };
    }
  } else if (field.presence != IMPLICIT) {
    delete target[name];
  } else {
    switch (field.fieldKind) {
      case "map":
        target[name] = {};
        break;
      case "list":
        target[name] = [];
        break;
      case "enum":
        target[name] = field.enum.values[0].number;
        break;
      case "scalar":
        target[name] = scalarZeroValue(field.scalar, field.longAsString);
        break;
    }
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/is-message.js
function isMessage(arg, schema) {
  const isMessage2 = arg !== null && typeof arg == "object" && "$typeName" in arg && typeof arg.$typeName == "string";
  if (!isMessage2) {
    return false;
  }
  if (schema === void 0) {
    return true;
  }
  return schema.typeName === arg.$typeName;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/guard.js
function isObject2(arg) {
  return arg !== null && typeof arg == "object" && !Array.isArray(arg);
}
function isReflectList(arg, field) {
  var _a3, _b, _c, _d;
  if (isObject2(arg) && unsafeLocal in arg && "add" in arg && "field" in arg && typeof arg.field == "function") {
    if (field !== void 0) {
      const a = field;
      const b = arg.field();
      return a.listKind == b.listKind && a.scalar === b.scalar && ((_a3 = a.message) === null || _a3 === void 0 ? void 0 : _a3.typeName) === ((_b = b.message) === null || _b === void 0 ? void 0 : _b.typeName) && ((_c = a.enum) === null || _c === void 0 ? void 0 : _c.typeName) === ((_d = b.enum) === null || _d === void 0 ? void 0 : _d.typeName);
    }
    return true;
  }
  return false;
}
function isReflectMap(arg, field) {
  var _a3, _b, _c, _d;
  if (isObject2(arg) && unsafeLocal in arg && "has" in arg && "field" in arg && typeof arg.field == "function") {
    if (field !== void 0) {
      const a = field, b = arg.field();
      return a.mapKey === b.mapKey && a.mapKind == b.mapKind && a.scalar === b.scalar && ((_a3 = a.message) === null || _a3 === void 0 ? void 0 : _a3.typeName) === ((_b = b.message) === null || _b === void 0 ? void 0 : _b.typeName) && ((_c = a.enum) === null || _c === void 0 ? void 0 : _c.typeName) === ((_d = b.enum) === null || _d === void 0 ? void 0 : _d.typeName);
    }
    return true;
  }
  return false;
}
function isReflectMessage(arg, messageDesc2) {
  return isObject2(arg) && unsafeLocal in arg && "desc" in arg && isObject2(arg.desc) && arg.desc.kind === "message" && (messageDesc2 === void 0 || arg.desc.typeName == messageDesc2.typeName);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/wrappers.js
function isWrapper(arg) {
  return isWrapperTypeName(arg.$typeName);
}
function isWrapperDesc(messageDesc2) {
  const f = messageDesc2.fields[0];
  return isWrapperTypeName(messageDesc2.typeName) && f !== void 0 && f.fieldKind == "scalar" && f.name == "value" && f.number == 1;
}
function hasCustomJsonRepresentation(desc) {
  switch (desc.typeName) {
    case "google.protobuf.Any":
    case "google.protobuf.Timestamp":
    case "google.protobuf.Duration":
    case "google.protobuf.FieldMask":
    case "google.protobuf.Struct":
    case "google.protobuf.Value":
    case "google.protobuf.ListValue":
      return true;
    default:
      return isWrapperDesc(desc);
  }
}
var wrapperTypeNames = /* @__PURE__ */ new Set([
  "google.protobuf.DoubleValue",
  "google.protobuf.FloatValue",
  "google.protobuf.Int64Value",
  "google.protobuf.UInt64Value",
  "google.protobuf.Int32Value",
  "google.protobuf.UInt32Value",
  "google.protobuf.BoolValue",
  "google.protobuf.StringValue",
  "google.protobuf.BytesValue"
]);
function isWrapperTypeName(name) {
  return wrapperTypeNames.has(name);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/create.js
var EDITION_PROTO3 = 999;
var EDITION_PROTO2 = 998;
var IMPLICIT2 = 2;
function create(schema, init) {
  if (isMessage(init, schema)) {
    return init;
  }
  return compiledCreate(schema)(init);
}
var compiledCreates = /* @__PURE__ */ new WeakMap();
function compiledCreate(desc) {
  let compiled = compiledCreates.get(desc);
  if (compiled === void 0) {
    compiled = compileCreate(desc);
    compiledCreates.set(desc, compiled);
  }
  return compiled;
}
var INIT_SINGULAR = 0;
var INIT_LIST = 1;
var INIT_MAP = 2;
var INIT_ONEOF = 3;
function compileCreate(desc) {
  const typeName = desc.typeName;
  const { properties, prototype } = compileInitMessage(desc);
  return (init) => {
    let message;
    if (prototype !== void 0) {
      message = Object.create(prototype);
      message.$typeName = typeName;
    } else {
      message = { $typeName: typeName };
    }
    for (let i = 0; i < properties.length; i++) {
      const property = properties[i];
      const name = property.name;
      const initValue = init === null || init === void 0 ? void 0 : init[name];
      switch (property.kind) {
        case INIT_SINGULAR:
          if (initValue != null) {
            message[name] = property.convert !== void 0 ? property.convert(initValue) : initValue;
          } else if (property.constant !== void 0) {
            message[name] = property.constant;
          }
          break;
        case INIT_LIST:
          message[name] = property.convert !== void 0 && Array.isArray(initValue) ? initValue.map(property.convert) : initValue !== null && initValue !== void 0 ? initValue : [];
          break;
        case INIT_MAP:
          if (property.convert === void 0 || !isObject2(initValue)) {
            message[name] = initValue !== null && initValue !== void 0 ? initValue : {};
          } else {
            const converted = {};
            const keys = Object.keys(initValue);
            for (let k = 0; k < keys.length; k++) {
              setOwn(converted, keys[k], property.convert(initValue[keys[k]]));
            }
            message[name] = converted;
          }
          break;
        case INIT_ONEOF: {
          const oneofValue = initValue;
          if ((oneofValue === null || oneofValue === void 0 ? void 0 : oneofValue.case) != null) {
            const convert = property.convert.get(oneofValue.case);
            if (convert !== void 0) {
              message[name] = {
                case: oneofValue.case,
                value: convert(oneofValue.value)
              };
              break;
            }
          }
          message[name] = { case: void 0 };
          break;
        }
      }
    }
    return message;
  };
}
function compileInitMessage(desc) {
  var _a3, _b;
  const properties = [];
  const prototype = {};
  const usePrototype = needsPrototypeChain(desc);
  for (const member of desc.members) {
    const name = member.localName;
    if (member.kind == "oneof") {
      properties.push({
        name,
        kind: INIT_ONEOF,
        constant: void 0,
        convert: compileConvertOneof(member)
      });
      continue;
    }
    switch (member.fieldKind) {
      case "message": {
        properties.push({
          name,
          kind: INIT_SINGULAR,
          constant: void 0,
          convert: compileConvertMessage(member)
        });
        break;
      }
      case "list": {
        properties.push({
          name,
          kind: INIT_LIST,
          constant: void 0,
          convert: member.listKind == "message" ? (_a3 = compileConvertMessage(member)) !== null && _a3 !== void 0 ? _a3 : ((value) => value) : member.scalar == ScalarType.BYTES ? toU8Arr : void 0
        });
        break;
      }
      case "map": {
        properties.push({
          name,
          kind: INIT_MAP,
          constant: void 0,
          convert: member.mapKind == "message" ? (_b = compileConvertMessage(member)) !== null && _b !== void 0 ? _b : ((value) => value) : member.scalar == ScalarType.BYTES ? toU8Arr : void 0
        });
        break;
      }
      default: {
        const zeroValue = createZeroValue(member);
        properties.push({
          name,
          kind: INIT_SINGULAR,
          constant: member.presence == IMPLICIT2 ? zeroValue : void 0,
          convert: member.fieldKind == "scalar" && member.scalar == ScalarType.BYTES ? toU8Arr : void 0
        });
        if (usePrototype) {
          prototype[name] = zeroValue;
        }
        break;
      }
    }
  }
  return {
    properties,
    prototype: usePrototype ? prototype : void 0
  };
}
function compileConvertOneof(oneof) {
  const converters = /* @__PURE__ */ new Map();
  for (const field of oneof.fields) {
    let convert;
    if (field.fieldKind == "message") {
      convert = compileConvertMessage(field);
    } else if (field.fieldKind == "scalar" && field.scalar == ScalarType.BYTES) {
      convert = toU8Arr;
    }
    converters.set(field.localName, convert !== null && convert !== void 0 ? convert : ((value) => value));
  }
  return converters;
}
function compileConvertMessage(field) {
  if (field.fieldKind == "message" && !field.oneof && isWrapperDesc(field.message)) {
    return field.message.fields[0].scalar == ScalarType.BYTES ? toU8Arr : void 0;
  }
  if (field.message.typeName == "google.protobuf.Struct" && field.parent.typeName !== "google.protobuf.Value") {
    return void 0;
  }
  const messageDesc2 = field.message;
  let compiled;
  return (value) => {
    if (!isObject2(value) || isMessage(value, messageDesc2)) {
      return value;
    }
    compiled !== null && compiled !== void 0 ? compiled : compiled = compiledCreate(messageDesc2);
    return compiled(value);
  };
}
function toU8Arr(value) {
  return Array.isArray(value) ? new Uint8Array(value) : value;
}
function needsPrototypeChain(desc) {
  switch (desc.file.edition) {
    case EDITION_PROTO3:
      return false;
    case EDITION_PROTO2:
      return true;
    default:
      return desc.fields.some((f) => f.presence != IMPLICIT2 && f.fieldKind != "message" && !f.oneof);
  }
}
function createZeroValue(field) {
  const defaultValue = field.getDefaultValue();
  if (defaultValue !== void 0) {
    return field.fieldKind == "scalar" && field.longAsString ? defaultValue.toString() : defaultValue;
  }
  return field.fieldKind == "scalar" ? scalarZeroValue(field.scalar, field.longAsString) : field.enum.values[0].number;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/message.js
var NULL_VALUE = 0;
function localMessageMapper(field) {
  if (usesJsonRepresentation(field)) {
    return {
      toMessage: (local) => wktStructToReflect(local),
      toLocal: (message) => wktStructToLocal(message)
    };
  }
  if (field.fieldKind == "message" && !field.oneof && isWrapperDesc(field.message)) {
    const wrapperDesc = field.message;
    const valueLocalName = wrapperDesc.fields[0].localName;
    return {
      toMessage: (local) => {
        const message = create(wrapperDesc);
        if (local !== void 0) {
          message[valueLocalName] = local;
        }
        return message;
      },
      toLocal: (message) => message[valueLocalName]
    };
  }
  const childDesc = field.message;
  return {
    toMessage: (local) => local === void 0 ? create(childDesc) : local,
    toLocal: (message) => message
  };
}
function usesJsonRepresentation(field) {
  return field.message.typeName == "google.protobuf.Struct" && field.parent.typeName != "google.protobuf.Value";
}
function wktStructToReflect(json2) {
  const struct = {
    $typeName: "google.protobuf.Struct",
    fields: {}
  };
  if (isObject2(json2)) {
    for (const k of Object.keys(json2)) {
      setOwn(struct.fields, k, wktValueToReflect(json2[k]));
    }
  }
  return struct;
}
function wktStructToLocal(val) {
  const json2 = {};
  for (const k of Object.keys(val.fields)) {
    setOwn(json2, k, wktValueToLocal(val.fields[k]));
  }
  return json2;
}
function wktValueToLocal(val) {
  switch (val.kind.case) {
    case "structValue":
      return wktStructToLocal(val.kind.value);
    case "listValue":
      return val.kind.value.values.map(wktValueToLocal);
    case "nullValue":
    case void 0:
      return null;
    default:
      return val.kind.value;
  }
}
function wktValueToReflect(json2) {
  const value = {
    $typeName: "google.protobuf.Value",
    kind: { case: void 0 }
  };
  switch (typeof json2) {
    case "number":
      value.kind = { case: "numberValue", value: json2 };
      break;
    case "string":
      value.kind = { case: "stringValue", value: json2 };
      break;
    case "boolean":
      value.kind = { case: "boolValue", value: json2 };
      break;
    case "object":
      if (json2 === null) {
        value.kind = { case: "nullValue", value: NULL_VALUE };
      } else if (Array.isArray(json2)) {
        const listValue = {
          $typeName: "google.protobuf.ListValue",
          values: []
        };
        if (Array.isArray(json2)) {
          for (const e of json2) {
            listValue.values.push(wktValueToReflect(e));
          }
        }
        value.kind = {
          case: "listValue",
          value: listValue
        };
      } else {
        value.kind = {
          case: "structValue",
          value: wktStructToReflect(json2)
        };
      }
      break;
  }
  return value;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wire/text-encoding.js
var te;
function configureTextEncoding(textEncoding) {
  var _a3;
  te = Object.assign(Object.assign({}, textEncoding), { encodeUtf8Into: (_a3 = textEncoding.encodeUtf8Into) !== null && _a3 !== void 0 ? _a3 : emulateEncodeInto(textEncoding.encodeUtf8.bind(textEncoding)) });
}
function getTextEncoding() {
  if (!te) {
    const globals = globalThis;
    if (!globals.TextEncoder || !globals.TextDecoder) {
      throw new Error("encoding API missing: install TextEncoder and TextDecoder on globalThis");
    }
    const textEncoder = new globals.TextEncoder();
    const textDecoder = new globals.TextDecoder("utf-8", {
      ignoreBOM: true
    });
    let textDecoderStrict;
    const config2 = {
      encodeUtf8(text) {
        return textEncoder.encode(text);
      },
      decodeUtf8(bytes, strict) {
        if (strict) {
          if (!textDecoderStrict) {
            textDecoderStrict = new globals.TextDecoder("utf-8", {
              fatal: true,
              ignoreBOM: true
            });
          }
          return textDecoderStrict.decode(bytes);
        }
        return textDecoder.decode(bytes);
      },
      checkUtf8(text) {
        try {
          encodeURIComponent(text);
          return true;
        } catch (_) {
          return false;
        }
      }
    };
    if (textEncoder.encodeInto) {
      config2.encodeUtf8Into = textEncoder.encodeInto.bind(textEncoder);
    }
    const nativeStringIsWellFormed = String.prototype.isWellFormed;
    if (nativeStringIsWellFormed) {
      config2.checkUtf8 = (text) => {
        return nativeStringIsWellFormed.call(text);
      };
    }
    configureTextEncoding(config2);
  }
  return te;
}
function emulateEncodeInto(encodeUtf8) {
  return (text, dest) => {
    const bytes = encodeUtf8(text);
    dest.set(bytes);
    return { written: bytes.byteLength };
  };
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wire/binary-encoding.js
var WireType;
(function(WireType2) {
  WireType2[WireType2["Varint"] = 0] = "Varint";
  WireType2[WireType2["Bit64"] = 1] = "Bit64";
  WireType2[WireType2["LengthDelimited"] = 2] = "LengthDelimited";
  WireType2[WireType2["StartGroup"] = 3] = "StartGroup";
  WireType2[WireType2["EndGroup"] = 4] = "EndGroup";
  WireType2[WireType2["Bit32"] = 5] = "Bit32";
})(WireType || (WireType = {}));
var UINT32_MAX = 4294967295;
var INT32_MAX = 2147483647;
var INT32_MIN = -2147483648;
var BinaryWriter = class {
  constructor(encodeUtf8) {
    this.stackPos = [];
    this.encodeUtf8Into = encodeUtf8 ? emulateEncodeInto(encodeUtf8) : getTextEncoding().encodeUtf8Into;
    this.buffer = EMPTY_BUFFER;
    this.viewCache = EMPTY_VIEW;
    this.pos = 0;
  }
  ensureCapacity(size) {
    const required2 = this.pos + size;
    if (required2 > this.buffer.length) {
      let newLen = this.buffer.length || INITIAL_SIZE;
      while (newLen < required2)
        newLen *= 2;
      const newBuf = new Uint8Array(newLen);
      if (this.pos > 0)
        newBuf.set(this.buffer);
      this.buffer = newBuf;
    }
  }
  /**
   * The DataView over `buffer`, rebuilt only if the buffer has grown since it
   * was last used.
   */
  view() {
    const bytes = this.buffer;
    const view = this.viewCache;
    if (view.byteLength === bytes.byteLength)
      return view;
    const newView = new DataView(bytes.buffer);
    this.viewCache = newView;
    return newView;
  }
  /**
   * Return all bytes written and reset this writer.
   */
  finish() {
    const result = this.buffer.slice(0, this.pos);
    this.pos = 0;
    this.stackPos = [];
    return result;
  }
  /**
   * Start a new fork for length-delimited data like a message
   * or a packed repeated field.
   *
   * Must be joined later with `join()`.
   */
  fork() {
    this.stackPos.push(this.pos);
    this.ensureCapacity(DEFAULT_LEN_PREFIX_SIZE);
    this.buffer[this.pos++] = 0;
    return this;
  }
  /**
   * Join the last fork. Write its length and bytes, then
   * return to the previous state.
   */
  join() {
    const forkPos = this.stackPos.pop();
    if (forkPos === void 0)
      throw new Error("invalid state, fork stack empty");
    const len = this.pos - forkPos - DEFAULT_LEN_PREFIX_SIZE;
    const lenPrefixSize = varint32Size(len);
    if (lenPrefixSize > DEFAULT_LEN_PREFIX_SIZE) {
      this.ensureCapacity(lenPrefixSize - DEFAULT_LEN_PREFIX_SIZE);
      this.buffer.copyWithin(forkPos + lenPrefixSize, forkPos + DEFAULT_LEN_PREFIX_SIZE, this.pos);
    }
    this.pos = forkPos;
    this.uint32(len);
    this.pos += len;
    return this;
  }
  /**
   * Writes a tag (field number and wire type).
   *
   * Equivalent to `uint32( (fieldNo << 3 | type) >>> 0 )`.
   *
   * Generated code should compute the tag ahead of time and call `uint32()`.
   */
  tag(fieldNo, type) {
    return this.uint32((fieldNo << 3 | type) >>> 0);
  }
  /**
   * Write a chunk of raw bytes.
   */
  raw(chunk) {
    this.ensureCapacity(chunk.length);
    this.buffer.set(chunk, this.pos);
    this.pos += chunk.length;
    return this;
  }
  /**
   * Write a `uint32` value, an unsigned 32 bit varint.
   */
  uint32(value) {
    assertUInt32(value);
    this.ensureCapacity(5);
    if (value < 128) {
      this.buffer[this.pos++] = value;
      return this;
    }
    while (value > 127) {
      this.buffer[this.pos++] = value & 127 | 128;
      value >>>= 7;
    }
    this.buffer[this.pos++] = value;
    return this;
  }
  /**
   * Write a `int32` value, a signed 32 bit varint.
   */
  int32(value) {
    assertInt32(value);
    if (value >= 0) {
      return this.uint32(value);
    }
    this.ensureCapacity(10);
    for (let i = 0; i < 9; i++) {
      this.buffer[this.pos++] = value & 127 | 128;
      value >>= 7;
    }
    this.buffer[this.pos++] = 1;
    return this;
  }
  /**
   * Write a `bool` value, a varint.
   */
  bool(value) {
    this.ensureCapacity(1);
    this.buffer[this.pos++] = value ? 1 : 0;
    return this;
  }
  /**
   * Write a `bytes` value, length-delimited arbitrary data.
   */
  bytes(value) {
    this.uint32(value.byteLength);
    return this.raw(value);
  }
  /**
   * Write a `string` value, length-delimited data converted to UTF-8 text.
   */
  string(value) {
    if (typeof value !== "string") {
      value = String(value);
    }
    const len = value.length;
    if (len <= ASCII_MAX_LENGTH) {
      this.ensureCapacity(len + 1);
      const ascii = this.buffer;
      let pos = this.pos;
      ascii[pos++] = len;
      let i = 0;
      for (; i < len; i++) {
        const code = value.charCodeAt(i);
        if (code > 127)
          break;
        ascii[pos++] = code;
      }
      if (i == len) {
        this.pos = pos;
        return this;
      }
    }
    this.ensureCapacity(len * 3 + 5);
    const lenPrefixSizeGuess = varint32Size(len);
    const buf = this.buffer;
    const start = this.pos;
    const { written } = this.encodeUtf8Into(value, buf.subarray(start + lenPrefixSizeGuess));
    const lenPrefixSize = varint32Size(written);
    if (lenPrefixSize != lenPrefixSizeGuess) {
      buf.copyWithin(start + lenPrefixSize, start + lenPrefixSizeGuess, start + lenPrefixSizeGuess + written);
    }
    this.uint32(written);
    this.pos += written;
    return this;
  }
  /**
   * Write a `float` value, 32-bit floating point number.
   */
  float(value) {
    assertFloat32(value);
    this.ensureCapacity(4);
    this.view().setFloat32(this.pos, value, true);
    this.pos += 4;
    return this;
  }
  /**
   * Write a `double` value, a 64-bit floating point number.
   */
  double(value) {
    this.ensureCapacity(8);
    this.view().setFloat64(this.pos, value, true);
    this.pos += 8;
    return this;
  }
  /**
   * Write a `fixed32` value, an unsigned, fixed-length 32-bit integer.
   */
  fixed32(value) {
    assertUInt32(value);
    this.ensureCapacity(4);
    this.view().setUint32(this.pos, value, true);
    this.pos += 4;
    return this;
  }
  /**
   * Write a `sfixed32` value, a signed, fixed-length 32-bit integer.
   */
  sfixed32(value) {
    assertInt32(value);
    this.ensureCapacity(4);
    this.view().setInt32(this.pos, value, true);
    this.pos += 4;
    return this;
  }
  /**
   * Write a `sint32` value, a signed, zigzag-encoded 32-bit varint.
   */
  sint32(value) {
    assertInt32(value);
    return this.uint32((value << 1 ^ value >> 31) >>> 0);
  }
  /**
   * Write a `sfixed64` value, a signed, fixed-length 64-bit integer.
   */
  sfixed64(value) {
    const tc = protoInt64.enc(value);
    this.ensureCapacity(8);
    const view = this.view();
    view.setInt32(this.pos, tc.lo, true);
    view.setInt32(this.pos + 4, tc.hi, true);
    this.pos += 8;
    return this;
  }
  /**
   * Write a `fixed64` value, an unsigned, fixed-length 64 bit integer.
   */
  fixed64(value) {
    const tc = protoInt64.uEnc(value);
    this.ensureCapacity(8);
    const view = this.view();
    view.setInt32(this.pos, tc.lo, true);
    view.setInt32(this.pos + 4, tc.hi, true);
    this.pos += 8;
    return this;
  }
  /**
   * Write a `int64` value, a signed 64-bit varint.
   */
  int64(value) {
    const tc = protoInt64.enc(value);
    return this.writeVarint64(tc.lo, tc.hi);
  }
  /**
   * Write a `sint64` value, a signed, zig-zag-encoded 64-bit varint.
   */
  sint64(value) {
    const tc = protoInt64.enc(value), sign = tc.hi >> 31, lo = tc.lo << 1 ^ sign, hi = (tc.hi << 1 | tc.lo >>> 31) ^ sign;
    return this.writeVarint64(lo, hi);
  }
  /**
   * Write a `uint64` value, an unsigned 64-bit varint.
   */
  uint64(value) {
    const tc = protoInt64.uEnc(value);
    return this.writeVarint64(tc.lo, tc.hi);
  }
  /**
   * Write a 64-bit varint directly into the buffer. Accepts the value as
   * split low/high 32-bit words.
   *
   * Ported from varint64write() to avoid the intermediate number[] buffer.
   * See https://github.com/protocolbuffers/protobuf/blob/8a71927d74a4ce34efe2d8769fda198f52d20d12/js/experimental/runtime/kernel/writer.js#L344
   */
  writeVarint64(lo, hi) {
    this.ensureCapacity(10);
    const buf = this.buffer;
    let pos = this.pos;
    for (let i = 0; i < 28; i = i + 7) {
      const shift = lo >>> i;
      const hasNext = !(shift >>> 7 == 0 && hi == 0);
      buf[pos++] = (hasNext ? shift | 128 : shift) & 255;
      if (!hasNext) {
        this.pos = pos;
        return this;
      }
    }
    const splitBits = lo >>> 28 & 15 | (hi & 7) << 4;
    const hasMoreBits = !(hi >> 3 == 0);
    buf[pos++] = (hasMoreBits ? splitBits | 128 : splitBits) & 255;
    if (!hasMoreBits) {
      this.pos = pos;
      return this;
    }
    for (let i = 3; i < 31; i = i + 7) {
      const shift = hi >>> i;
      const hasNext = !(shift >>> 7 == 0);
      buf[pos++] = (hasNext ? shift | 128 : shift) & 255;
      if (!hasNext) {
        this.pos = pos;
        return this;
      }
    }
    buf[pos++] = hi >>> 31 & 1;
    this.pos = pos;
    return this;
  }
};
var INITIAL_SIZE = 128;
var DEFAULT_LEN_PREFIX_SIZE = 1;
var EMPTY_BUFFER = new Uint8Array(0);
var EMPTY_VIEW = new DataView(EMPTY_BUFFER.buffer);
var ASCII_MAX_LENGTH = 32;
function varint32Size(value) {
  if (value < 128)
    return 1;
  if (value < 16384)
    return 2;
  if (value < 2097152)
    return 3;
  if (value < 268435456)
    return 4;
  return 5;
}
var BinaryReader = class {
  constructor(buf, decodeUtf8 = getTextEncoding().decodeUtf8) {
    this.decodeUtf8 = decodeUtf8;
    this.varint64Lo = 0;
    this.varint64Hi = 0;
    this.varint64 = varint64read;
    this.uint32 = varint32read;
    this.buf = buf;
    this.len = buf.length;
    this.pos = 0;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  /**
   * Reads a tag - field number and wire type. Tags are uint32 varints; values
   * that do not fit in uint32 are rejected.
   */
  tag() {
    const start = this.pos;
    const tag = this.uint32();
    const bytesRead = this.pos - start;
    if (bytesRead > 5 || bytesRead == 5 && this.buf[this.pos - 1] > 15) {
      throw new Error("illegal tag: varint overflows uint32");
    }
    const fieldNo = tag >>> 3;
    const wireType = tag & 7;
    if (fieldNo <= 0 || wireType > 5) {
      throw new Error("illegal tag: field no " + fieldNo + " wire type " + wireType);
    }
    return [fieldNo, wireType];
  }
  /**
   * Skip one element and return the skipped data.
   *
   * When skipping StartGroup, provide the tags field number to check for
   * matching field number in the EndGroup tag. Recursion into nested groups
   * is guarded by the `recursionLimit` argument: When the limit is reached,
   * this method throws.
   */
  skip(wireType, fieldNo, recursionLimit = 100) {
    let start = this.pos;
    switch (wireType) {
      case WireType.Varint:
        while (this.buf[this.pos++] & 128) {
        }
        break;
      // @ts-ignore TS7029: Fallthrough case in switch -- ignore instead of expect-error for compiler settings without noFallthroughCasesInSwitch: true
      case WireType.Bit64:
        this.pos += 4;
      case WireType.Bit32:
        this.pos += 4;
        break;
      case WireType.LengthDelimited:
        let len = this.uint32();
        this.pos += len;
        break;
      case WireType.StartGroup:
        if (recursionLimit <= 0) {
          throw new Error("maximum recursion depth reached");
        }
        for (; ; ) {
          const [fn, wt] = this.tag();
          if (wt === WireType.EndGroup) {
            if (fieldNo !== void 0 && fn !== fieldNo) {
              throw new Error("invalid end group tag");
            }
            break;
          }
          this.skip(wt, fn, recursionLimit - 1);
        }
        break;
      default:
        throw new Error("cant skip wire type " + wireType);
    }
    this.assertBounds();
    return this.buf.subarray(start, this.pos);
  }
  /**
   * Throws error if position in byte array is out of range.
   */
  assertBounds() {
    if (this.pos > this.len)
      throw new RangeError("premature EOF");
  }
  /**
   * Read a `int32` field, a signed 32 bit varint.
   */
  int32() {
    return this.uint32() | 0;
  }
  /**
   * Read a `sint32` field, a signed, zigzag-encoded 32-bit varint.
   */
  sint32() {
    let zze = this.uint32();
    return zze >>> 1 ^ -(zze & 1);
  }
  /**
   * Read a `int64` field, a signed 64-bit varint.
   */
  int64() {
    this.varint64();
    return protoInt64.dec(this.varint64Lo, this.varint64Hi);
  }
  /**
   * Read a `uint64` field, an unsigned 64-bit varint.
   */
  uint64() {
    this.varint64();
    return protoInt64.uDec(this.varint64Lo, this.varint64Hi);
  }
  /**
   * Read a `sint64` field, a signed, zig-zag-encoded 64-bit varint.
   */
  sint64() {
    this.varint64();
    let lo = this.varint64Lo;
    let hi = this.varint64Hi;
    let s = -(lo & 1);
    lo = (lo >>> 1 | (hi & 1) << 31) ^ s;
    hi = hi >>> 1 ^ s;
    return protoInt64.dec(lo, hi);
  }
  /**
   * Read a `bool` field, a variant.
   */
  bool() {
    const b = this.buf[this.pos];
    if (b < 128) {
      this.pos++;
      return b !== 0;
    }
    this.varint64();
    return this.varint64Lo !== 0 || this.varint64Hi !== 0;
  }
  /**
   * Read a `fixed32` field, an unsigned, fixed-length 32-bit integer.
   */
  fixed32() {
    return this.view.getUint32((this.pos += 4) - 4, true);
  }
  /**
   * Read a `sfixed32` field, a signed, fixed-length 32-bit integer.
   */
  sfixed32() {
    return this.view.getInt32((this.pos += 4) - 4, true);
  }
  /**
   * Read a `fixed64` field, an unsigned, fixed-length 64 bit integer.
   */
  fixed64() {
    return protoInt64.uDec(this.sfixed32(), this.sfixed32());
  }
  /**
   * Read a `fixed64` field, a signed, fixed-length 64-bit integer.
   */
  sfixed64() {
    return protoInt64.dec(this.sfixed32(), this.sfixed32());
  }
  /**
   * Read a `float` field, 32-bit floating point number.
   */
  float() {
    return this.view.getFloat32((this.pos += 4) - 4, true);
  }
  /**
   * Read a `double` field, a 64-bit floating point number.
   */
  double() {
    return this.view.getFloat64((this.pos += 8) - 8, true);
  }
  /**
   * Read a `bytes` field, length-delimited arbitrary data.
   */
  bytes() {
    let len = this.uint32(), start = this.pos;
    this.pos += len;
    this.assertBounds();
    return this.buf.subarray(start, start + len);
  }
  /**
   * Read a `string` field, length-delimited data converted to UTF-8 text. If
   * `strict` is true, throw on invalid UTF-8 instead of substituting U+FFFD.
   */
  string(strict) {
    const len = this.uint32();
    const start = this.pos;
    this.pos += len;
    this.assertBounds();
    const buf = this.buf;
    if (len <= ASCII_MAX_LENGTH) {
      const codes = new Array(len);
      for (let i = 0; i < len; i++) {
        const byte = buf[start + i];
        if (byte > 127) {
          return this.decodeUtf8(buf.subarray(start, this.pos), strict);
        }
        codes[i] = byte;
      }
      return String.fromCharCode.apply(String, codes);
    }
    return this.decodeUtf8(buf.subarray(start, this.pos), strict);
  }
};
function assertInt32(arg) {
  if (typeof arg == "string") {
    arg = Number(arg);
  } else if (typeof arg != "number") {
    throw new Error("invalid int32: " + typeof arg);
  }
  if (!Number.isInteger(arg) || arg > INT32_MAX || arg < INT32_MIN)
    throw new Error("invalid int32: " + arg);
}
function assertUInt32(arg) {
  if (typeof arg == "string") {
    arg = Number(arg);
  } else if (typeof arg != "number") {
    throw new Error("invalid uint32: " + typeof arg);
  }
  if (!Number.isInteger(arg) || arg > UINT32_MAX || arg < 0)
    throw new Error("invalid uint32: " + arg);
}
function assertFloat32(arg) {
  if (typeof arg == "string") {
    const o = arg;
    arg = Number(arg);
    if (Number.isNaN(arg) && o !== "NaN") {
      throw new Error("invalid float32: " + o);
    }
  } else if (typeof arg != "number") {
    throw new Error("invalid float32: " + typeof arg);
  }
  if (!Number.isFinite(Math.fround(arg)) && Number.isFinite(arg)) {
    throw new Error("invalid float32: " + arg);
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/from-binary.js
function makeReadContext(options) {
  return Object.assign(Object.assign({ readUnknownFields: true, recursionLimit: 100 }, options), { depth: 0 });
}
function fromBinary(schema, bytes, options) {
  const message = create(schema);
  compiledReader(schema).read(message, new BinaryReader(bytes), makeReadContext(options), bytes.byteLength);
  return message;
}
var compiledReaders = /* @__PURE__ */ new WeakMap();
function compiledReader(desc) {
  let compiled = compiledReaders.get(desc);
  if (compiled === void 0) {
    compiled = compileMessage(desc);
  }
  return compiled;
}
function compileMessage(desc) {
  const descString = String(desc);
  const fieldReaders = /* @__PURE__ */ new Map();
  const compiled = {
    read: compileMessageReader(descString, fieldReaders),
    readGroup: compileGroupReader(descString, fieldReaders)
  };
  compiledReaders.set(desc, compiled);
  for (const field of desc.fields) {
    fieldReaders.set(field.number, compileFieldReader(field));
  }
  return compiled;
}
function compileMessageReader(descString, fieldReaders) {
  return (message, reader, ctx, length) => {
    var _a3;
    if (++ctx.depth > ctx.recursionLimit) {
      throw new Error(`cannot decode ${descString} from binary: maximum recursion depth of ${ctx.recursionLimit} reached`);
    }
    const end = reader.pos + length;
    const unknownFields = (_a3 = message.$unknown) !== null && _a3 !== void 0 ? _a3 : [];
    while (reader.pos < end) {
      const [fieldNo, wireType] = reader.tag();
      const fieldReader = fieldReaders.get(fieldNo);
      if (fieldReader === void 0) {
        const data = reader.skip(wireType, fieldNo, ctx.recursionLimit - ctx.depth);
        if (ctx.readUnknownFields) {
          unknownFields.push({ no: fieldNo, wireType, data });
        }
        continue;
      }
      fieldReader(message, reader, ctx, wireType);
    }
    if (unknownFields.length > 0) {
      message.$unknown = unknownFields;
    }
    ctx.depth--;
  };
}
function compileGroupReader(descString, fieldReaders) {
  return (message, reader, ctx, fieldNo) => {
    var _a3;
    if (++ctx.depth > ctx.recursionLimit) {
      throw new Error(`cannot decode ${descString} from binary: maximum recursion depth of ${ctx.recursionLimit} reached`);
    }
    let recordFieldNo;
    let wireType;
    const unknownFields = (_a3 = message.$unknown) !== null && _a3 !== void 0 ? _a3 : [];
    while (reader.pos < reader.len) {
      [recordFieldNo, wireType] = reader.tag();
      if (wireType == WireType.EndGroup) {
        break;
      }
      const fieldReader = fieldReaders.get(recordFieldNo);
      if (fieldReader === void 0) {
        const data = reader.skip(wireType, recordFieldNo, ctx.recursionLimit - ctx.depth);
        if (ctx.readUnknownFields) {
          unknownFields.push({ no: recordFieldNo, wireType, data });
        }
        continue;
      }
      fieldReader(message, reader, ctx, wireType);
    }
    if (wireType != WireType.EndGroup || recordFieldNo !== fieldNo) {
      throw new Error("invalid end group tag");
    }
    if (unknownFields.length > 0) {
      message.$unknown = unknownFields;
    }
    ctx.depth--;
  };
}
function readField(message, reader, field, wireType, ctx) {
  compileFieldReader(field)(message[unsafeLocal], reader, ctx, wireType);
}
function compileFieldReader(field) {
  switch (field.fieldKind) {
    case "scalar":
      return compileScalarFieldReader(field);
    case "enum":
      return compileEnumFieldReader(field);
    case "message":
      return compileMessageFieldReader(field);
    case "list":
      return compileListFieldReader(field);
    case "map":
      return compileMapFieldReader(field);
  }
}
function compileScalarFieldReader(field) {
  const readScalar = compileScalarReader(field.scalar, field.utf8Validation, field.longAsString);
  const localName = field.localName;
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (message, reader) => {
      message[oneofLocalName] = {
        case: localName,
        value: readScalar(reader)
      };
    };
  }
  return (message, reader) => {
    message[localName] = readScalar(reader);
  };
}
function compileEnumFieldReader(field) {
  var _a3;
  const localName = field.localName;
  const oneofLocalName = (_a3 = field.oneof) === null || _a3 === void 0 ? void 0 : _a3.localName;
  if (field.enum.open) {
    if (oneofLocalName !== void 0) {
      return (message, reader) => {
        message[oneofLocalName] = { case: localName, value: reader.int32() };
      };
    }
    return (message, reader) => {
      message[localName] = reader.int32();
    };
  }
  const values = field.enum.values;
  const fieldNo = field.number;
  return (message, reader, ctx, wireType) => {
    var _a4;
    const val = reader.int32();
    if (values.some((v) => v.number === val)) {
      if (oneofLocalName !== void 0) {
        message[oneofLocalName] = { case: localName, value: val };
      } else {
        message[localName] = val;
      }
    } else if (ctx.readUnknownFields) {
      const bytes = [];
      varint32write(val, bytes);
      const unknownFields = (_a4 = message.$unknown) !== null && _a4 !== void 0 ? _a4 : [];
      unknownFields.push({
        no: fieldNo,
        wireType,
        data: new Uint8Array(bytes)
      });
      message.$unknown = unknownFields;
    }
  };
}
function compileMessageFieldReader(field) {
  const localName = field.localName;
  const { toMessage, toLocal } = localMessageMapper(field);
  const readChild = compileChildReader(field);
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (message, reader, ctx) => {
      const oneof = message[oneofLocalName];
      const child = toMessage(oneof.case === localName ? oneof.value : void 0);
      readChild(child, reader, ctx);
      message[oneofLocalName] = { case: localName, value: toLocal(child) };
    };
  }
  return (message, reader, ctx) => {
    const child = toMessage(message[localName]);
    readChild(child, reader, ctx);
    message[localName] = toLocal(child);
  };
}
function compileChildReader(field) {
  const compiledChild = compiledReader(field.message);
  if (field.delimitedEncoding) {
    const fieldNo = field.number;
    return (child, reader, ctx) => compiledChild.readGroup(child, reader, ctx, fieldNo);
  }
  return (child, reader, ctx) => compiledChild.read(child, reader, ctx, reader.uint32());
}
function compileListFieldReader(field) {
  const localName = field.localName;
  if (field.listKind == "message") {
    const { toMessage, toLocal } = localMessageMapper(field);
    const readChild = compileChildReader(field);
    return (message, reader, ctx) => {
      const child = toMessage(void 0);
      readChild(child, reader, ctx);
      message[localName].push(toLocal(child));
    };
  }
  const scalarType = field.listKind == "enum" ? ScalarType.INT32 : field.scalar;
  const longAsString = field.listKind == "scalar" ? field.longAsString : false;
  const readScalar = compileScalarReader(scalarType, field.utf8Validation, longAsString);
  const packedPossible = scalarType != ScalarType.STRING && scalarType != ScalarType.BYTES;
  return (message, reader, ctx, wireType) => {
    const items2 = message[localName];
    if (wireType == WireType.LengthDelimited && packedPossible) {
      const end = reader.uint32() + reader.pos;
      while (reader.pos < end) {
        items2.push(readScalar(reader));
      }
    } else {
      items2.push(readScalar(reader));
    }
  };
}
function compileMapFieldReader(field) {
  const localName = field.localName;
  const readKey = compileScalarReader(field.mapKey, field.utf8Validation, false);
  const keyZero = scalarZeroValue(field.mapKey, false);
  let readValue;
  let valueDefault;
  switch (field.mapKind) {
    case "scalar": {
      const scalar = field.scalar;
      const readScalar = compileScalarReader(scalar, field.utf8Validation, false);
      readValue = (reader) => readScalar(reader);
      if (scalar == ScalarType.BYTES) {
        valueDefault = () => new Uint8Array(0);
      } else {
        const zero = scalarZeroValue(scalar, false);
        valueDefault = () => zero;
      }
      break;
    }
    case "enum": {
      const zero = field.enum.values[0].number;
      readValue = (reader) => reader.int32();
      valueDefault = () => zero;
      break;
    }
    case "message": {
      const { toMessage, toLocal } = localMessageMapper(field);
      const readChild = compiledReader(field.message).read;
      readValue = (reader, ctx, existing) => {
        const child = toMessage(existing);
        readChild(child, reader, ctx, reader.uint32());
        return toLocal(child);
      };
      valueDefault = () => toLocal(toMessage(void 0));
      break;
    }
  }
  return (message, reader, ctx) => {
    const record2 = message[localName];
    let key;
    let val;
    const len = reader.uint32();
    const end = reader.pos + len;
    while (reader.pos < end) {
      const [fieldNo, wireType] = reader.tag();
      switch (fieldNo) {
        case 1:
          key = readKey(reader);
          break;
        case 2:
          val = readValue(reader, ctx, val);
          break;
        default:
          reader.skip(wireType, fieldNo, ctx.recursionLimit - ctx.depth);
      }
    }
    if (key === void 0) {
      key = keyZero;
    }
    if (val === void 0) {
      val = valueDefault();
    }
    setOwn(record2, key, val);
  };
}
function compileScalarReader(type, utf8Validation, longAsString) {
  switch (type) {
    case ScalarType.STRING:
      return (reader) => reader.string(utf8Validation);
    case ScalarType.BOOL:
      return (reader) => reader.bool();
    case ScalarType.DOUBLE:
      return (reader) => reader.double();
    case ScalarType.FLOAT:
      return (reader) => reader.float();
    case ScalarType.INT32:
      return (reader) => reader.int32();
    case ScalarType.INT64:
      if (longAsString) {
        return (reader) => String(reader.int64());
      }
      return (reader) => reader.int64();
    case ScalarType.UINT64:
      if (longAsString) {
        return (reader) => String(reader.uint64());
      }
      return (reader) => reader.uint64();
    case ScalarType.FIXED64:
      if (longAsString) {
        return (reader) => String(reader.fixed64());
      }
      return (reader) => reader.fixed64();
    case ScalarType.BYTES:
      return (reader) => reader.bytes();
    case ScalarType.FIXED32:
      return (reader) => reader.fixed32();
    case ScalarType.SFIXED32:
      return (reader) => reader.sfixed32();
    case ScalarType.SFIXED64:
      if (longAsString) {
        return (reader) => String(reader.sfixed64());
      }
      return (reader) => reader.sfixed64();
    case ScalarType.SINT64:
      if (longAsString) {
        return (reader) => String(reader.sint64());
      }
      return (reader) => reader.sint64();
    case ScalarType.UINT32:
      return (reader) => reader.uint32();
    case ScalarType.SINT32:
      return (reader) => reader.sint32();
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/to-binary.js
var IMPLICIT3 = 2;
var LEGACY_REQUIRED = 3;
var writeDefaults = {
  writeUnknownFields: true
};
function makeWriteOptions(options) {
  return options ? Object.assign(Object.assign({}, writeDefaults), options) : writeDefaults;
}
function toBinary(schema, message, options) {
  const writer = new BinaryWriter();
  compiledWriter(schema)(writer, makeWriteOptions(options), message);
  return writer.finish();
}
var compiledWriters = /* @__PURE__ */ new WeakMap();
function compiledWriter(desc) {
  let compiled = compiledWriters.get(desc);
  if (compiled === void 0) {
    compiled = compileMessage2(desc);
  }
  return compiled;
}
function compileMessage2(desc) {
  const typeName = desc.typeName;
  const sortedFields = desc.fields.concat().sort((a, b) => a.number - b.number);
  const foreignField = sortedFields[0];
  const fieldWriters = [];
  const compiled = (writer, opts, message) => {
    if (message.$typeName !== typeName && foreignField !== void 0) {
      throw new FieldError(foreignField, `cannot use ${foreignField} with message ${message.$typeName}`, "ForeignFieldError");
    }
    for (let i = 0; i < fieldWriters.length; i++) {
      fieldWriters[i](writer, opts, message);
    }
    const unknown2 = message.$unknown;
    if (unknown2 !== void 0 && opts.writeUnknownFields) {
      for (let i = 0; i < unknown2.length; i++) {
        const { no, wireType, data } = unknown2[i];
        writer.tag(no, wireType).raw(data);
      }
    }
  };
  compiledWriters.set(desc, compiled);
  for (const field of sortedFields) {
    fieldWriters.push(compileField(field));
  }
  return compiled;
}
function compileField(field) {
  switch (field.fieldKind) {
    case "message":
    case "scalar":
    case "enum":
      return compileSingularField(field);
    case "list":
      return compileListField(field);
    case "map":
      return compileMapField(field);
  }
}
function compileSingularField(field) {
  const writeValue = compileSingularValue(field);
  const localName = field.localName;
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (writer, opts, message) => {
      const oneof = message[oneofLocalName];
      if (oneof.case === localName) {
        writeValue(writer, opts, oneof.value);
      }
    };
  }
  if (field.presence != IMPLICIT3) {
    const requiredError = field.presence == LEGACY_REQUIRED ? `cannot encode ${field} to binary: required field not set` : void 0;
    return (writer, opts, message) => {
      const value = message[localName];
      if (value !== void 0 && Object.prototype.hasOwnProperty.call(message, localName)) {
        writeValue(writer, opts, value);
      } else if (requiredError !== void 0) {
        throw new Error(requiredError);
      }
    };
  }
  if (field.fieldKind == "enum") {
    const zero = field.enum.values[0].number;
    return (writer, opts, message) => {
      const value = message[localName];
      if (value !== zero) {
        writeValue(writer, opts, value);
      }
    };
  }
  switch (field.scalar) {
    case ScalarType.BOOL:
      return (writer, opts, message) => {
        const value = message[localName];
        if (value !== false) {
          writeValue(writer, opts, value);
        }
      };
    case ScalarType.STRING:
      return (writer, opts, message) => {
        const value = message[localName];
        if (value !== "") {
          writeValue(writer, opts, value);
        }
      };
    case ScalarType.BYTES:
      return (writer, opts, message) => {
        const value = message[localName];
        if (!(value instanceof Uint8Array) || value.byteLength > 0) {
          writeValue(writer, opts, value);
        }
      };
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      return (writer, opts, message) => {
        const value = message[localName];
        if (!Object.is(value, 0)) {
          writeValue(writer, opts, value);
        }
      };
    default:
      return (writer, opts, message) => {
        const value = message[localName];
        if (value != 0) {
          writeValue(writer, opts, value);
        }
      };
  }
}
function compileSingularValue(field) {
  switch (field.fieldKind) {
    case "message": {
      const { toMessage } = localMessageMapper(field);
      const writeChild = compileChildWriter(field);
      return (writer, opts, value) => {
        writeChild(writer, opts, toMessage(value));
      };
    }
    case "scalar":
    case "enum": {
      const scalarType = field.fieldKind == "enum" ? ScalarType.INT32 : field.scalar;
      const fieldNo = field.number;
      const wireType = writeTypeOfScalar(scalarType);
      const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
      return (writer, opts, value) => {
        writer.tag(fieldNo, wireType);
        writeScalar(writer, value);
      };
    }
  }
}
function compileListField(field) {
  const localName = field.localName;
  const fieldNo = field.number;
  switch (field.listKind) {
    case "message": {
      const { toMessage } = localMessageMapper(field);
      const writeChild = compileChildWriter(field);
      return (writer, opts, message) => {
        const items2 = message[localName];
        for (let i = 0; i < items2.length; i++) {
          writeChild(writer, opts, toMessage(items2[i]));
        }
      };
    }
    case "scalar":
    case "enum": {
      const scalarType = field.listKind == "enum" ? ScalarType.INT32 : field.scalar;
      const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
      if (field.packed) {
        return (writer, opts, message) => {
          const items2 = message[localName];
          if (items2.length == 0) {
            return;
          }
          writer.tag(fieldNo, WireType.LengthDelimited).fork();
          for (let i = 0; i < items2.length; i++) {
            writeScalar(writer, items2[i]);
          }
          writer.join();
        };
      }
      const wireType = writeTypeOfScalar(scalarType);
      return (writer, opts, message) => {
        const items2 = message[localName];
        for (let i = 0; i < items2.length; i++) {
          writer.tag(fieldNo, wireType);
          writeScalar(writer, items2[i]);
        }
      };
    }
  }
}
function compileMapField(field) {
  const localName = field.localName;
  const fieldNo = field.number;
  const writeKey = compileMapKey(field);
  if (field.mapKind == "message") {
    const { toMessage } = localMessageMapper(field);
    const writeMessage = compiledWriter(field.message);
    return (writer, opts, message) => {
      const record2 = message[localName];
      const keys = Object.keys(record2);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        writer.tag(fieldNo, WireType.LengthDelimited).fork();
        writeKey(writer, key);
        writer.tag(2, WireType.LengthDelimited).fork();
        writeMessage(writer, opts, toMessage(record2[key]));
        writer.join();
        writer.join();
      }
    };
  }
  const scalarType = field.mapKind == "enum" ? ScalarType.INT32 : field.scalar;
  const valueWireType = writeTypeOfScalar(scalarType);
  const writeScalar = compileScalarValue(scalarType, field.parent.typeName, field.name);
  return (writer, opts, message) => {
    const record2 = message[localName];
    const keys = Object.keys(record2);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      writer.tag(fieldNo, WireType.LengthDelimited).fork();
      writeKey(writer, key);
      writer.tag(2, valueWireType);
      writeScalar(writer, record2[key]);
      writer.join();
    }
  };
}
function compileMapKey(field) {
  const wireType = writeTypeOfScalar(field.mapKey);
  const writeScalar = compileScalarValue(field.mapKey, field.parent.typeName, field.name);
  const convertKey = compileMapKeyConverter(field.mapKey);
  return (writer, key) => {
    writer.tag(1, wireType);
    writeScalar(writer, convertKey(key));
  };
}
function compileMapKeyConverter(type) {
  switch (type) {
    case ScalarType.STRING:
      return (key) => key;
    case ScalarType.BOOL:
      return (key) => key === "true" ? true : key === "false" ? false : key;
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
      return (key) => {
        try {
          return protoInt64.uParse(key);
        } catch (_a3) {
          return key;
        }
      };
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      return (key) => {
        try {
          return protoInt64.parse(key);
        } catch (_a3) {
          return key;
        }
      };
    default:
      return (key) => {
        const n = Number.parseInt(key);
        return Number.isFinite(n) ? n : key;
      };
  }
}
function compileScalarValue(type, messageName, fieldName) {
  const writeScalar = compileScalarWrite(type);
  return (writer, value) => {
    try {
      writeScalar(writer, value);
    } catch (e) {
      if (e instanceof Error) {
        throw new Error(`cannot encode field ${messageName}.${fieldName} to binary: ${e.message}`);
      }
      throw e;
    }
  };
}
function compileScalarWrite(type) {
  switch (type) {
    case ScalarType.STRING:
      return (writer, value) => writer.string(value);
    case ScalarType.BOOL:
      return (writer, value) => writer.bool(value);
    case ScalarType.DOUBLE:
      return (writer, value) => writer.double(value);
    case ScalarType.FLOAT:
      return (writer, value) => writer.float(value);
    case ScalarType.INT32:
      return (writer, value) => writer.int32(value);
    case ScalarType.INT64:
      return (writer, value) => writer.int64(value);
    case ScalarType.UINT64:
      return (writer, value) => writer.uint64(value);
    case ScalarType.FIXED64:
      return (writer, value) => writer.fixed64(value);
    case ScalarType.BYTES:
      return (writer, value) => writer.bytes(value);
    case ScalarType.FIXED32:
      return (writer, value) => writer.fixed32(value);
    case ScalarType.SFIXED32:
      return (writer, value) => writer.sfixed32(value);
    case ScalarType.SFIXED64:
      return (writer, value) => writer.sfixed64(value);
    case ScalarType.SINT64:
      return (writer, value) => writer.sint64(value);
    case ScalarType.UINT32:
      return (writer, value) => writer.uint32(value);
    case ScalarType.SINT32:
      return (writer, value) => writer.sint32(value);
  }
}
function writeField(writer, opts, msg, field) {
  compileField(field)(writer, opts, msg[unsafeLocal]);
}
function compileChildWriter(field) {
  const fieldNo = field.number;
  const writeMessage = compiledWriter(field.message);
  if (field.delimitedEncoding) {
    return (writer, opts, child) => {
      writer.tag(fieldNo, WireType.StartGroup);
      writeMessage(writer, opts, child);
      writer.tag(fieldNo, WireType.EndGroup);
    };
  }
  return (writer, opts, child) => {
    writer.tag(fieldNo, WireType.LengthDelimited).fork();
    writeMessage(writer, opts, child);
    writer.join();
  };
}
function writeTypeOfScalar(type) {
  switch (type) {
    case ScalarType.BYTES:
    case ScalarType.STRING:
      return WireType.LengthDelimited;
    case ScalarType.DOUBLE:
    case ScalarType.FIXED64:
    case ScalarType.SFIXED64:
      return WireType.Bit64;
    case ScalarType.FIXED32:
    case ScalarType.SFIXED32:
    case ScalarType.FLOAT:
      return WireType.Bit32;
    default:
      return WireType.Varint;
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/names.js
function protoCamelCase(snakeCase) {
  let capNext = false;
  const b = [];
  for (let i = 0; i < snakeCase.length; i++) {
    let c = snakeCase.charAt(i);
    switch (c) {
      case "_":
        capNext = true;
        break;
      case "0":
      case "1":
      case "2":
      case "3":
      case "4":
      case "5":
      case "6":
      case "7":
      case "8":
      case "9":
        b.push(c);
        capNext = false;
        break;
      default:
        if (capNext) {
          capNext = false;
          c = c.toUpperCase();
        }
        b.push(c);
        break;
    }
  }
  return b.join("");
}
function protoSnakeCase(lowerCamelCase) {
  return lowerCamelCase.replace(/[A-Z]/g, (letter) => "_" + letter.toLowerCase());
}
var reservedObjectProperties = /* @__PURE__ */ new Set([
  // names reserved by JavaScript
  "constructor",
  "toString",
  "toJSON",
  "valueOf"
]);
function safeObjectProperty(name) {
  return reservedObjectProperties.has(name) ? name + "$" : name;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wire/base64-encoding.js
var nativeSetFromBase64 = Uint8Array.prototype.setFromBase64;
function base64Decode(base64Str) {
  const len = base64Str.length;
  let size = len - (len + 3 >> 2);
  if ((len & 3) == 0 && base64Str[len - 1] == "=") {
    size -= base64Str[len - 2] == "=" ? 2 : 1;
  }
  const bytes = new Uint8Array(size);
  let written = -1;
  if (nativeSetFromBase64) {
    try {
      const result = nativeSetFromBase64.call(bytes, base64Str);
      if (result.read == len) {
        written = result.written;
      }
    } catch (_a3) {
    }
  }
  if (written < 0) {
    written = setFromBase64(bytes, base64Str);
  }
  return written == size ? bytes : bytes.subarray(0, written);
}
function setFromBase64(bytes, base64Str) {
  const table = getDecodeTable();
  let bytePos = 0, groupPos = 0, b, p = 0;
  for (let i = 0; i < base64Str.length; i++) {
    b = table[base64Str.charCodeAt(i)];
    if (b === void 0) {
      switch (base64Str[i]) {
        // @ts-ignore TS7029: Fallthrough case in switch -- ignore instead of expect-error for compiler settings without noFallthroughCasesInSwitch: true
        case "=":
          groupPos = 0;
        // reset state when padding found
        case "\n":
        case "\r":
        case "	":
        case " ":
          continue;
        // skip white-space, and padding
        default:
          throw Error("invalid base64 string");
      }
    }
    switch (groupPos) {
      case 0:
        p = b;
        groupPos = 1;
        break;
      case 1:
        bytes[bytePos++] = p << 2 | (b & 48) >> 4;
        p = b;
        groupPos = 2;
        break;
      case 2:
        bytes[bytePos++] = (p & 15) << 4 | (b & 60) >> 2;
        p = b;
        groupPos = 3;
        break;
      case 3:
        bytes[bytePos++] = (p & 3) << 6 | b;
        groupPos = 0;
        break;
    }
  }
  if (groupPos == 1)
    throw Error("invalid base64 string");
  return bytePos;
}
var nativeToBase64 = Uint8Array.prototype.toBase64;
var toBase64OptionsMap = {
  std: { alphabet: "base64", omitPadding: false },
  std_raw: { alphabet: "base64", omitPadding: true },
  url: { alphabet: "base64url", omitPadding: true }
};
function base64Encode(bytes, encoding = "std") {
  if (nativeToBase64) {
    return nativeToBase64.call(bytes, toBase64OptionsMap[encoding]);
  }
  const table = getEncodeTable(encoding);
  const pad = encoding == "std";
  let base642 = "", groupPos = 0, b, p = 0;
  for (let i = 0; i < bytes.length; i++) {
    b = bytes[i];
    switch (groupPos) {
      case 0:
        base642 += table[b >> 2];
        p = (b & 3) << 4;
        groupPos = 1;
        break;
      case 1:
        base642 += table[p | b >> 4];
        p = (b & 15) << 2;
        groupPos = 2;
        break;
      case 2:
        base642 += table[p | b >> 6];
        base642 += table[b & 63];
        groupPos = 0;
        break;
    }
  }
  if (groupPos) {
    base642 += table[p];
    if (pad) {
      base642 += "=";
      if (groupPos == 1)
        base642 += "=";
    }
  }
  return base642;
}
var encodeTableStd;
var encodeTableUrl;
var decodeTable;
function getEncodeTable(encoding) {
  if (!encodeTableStd) {
    encodeTableStd = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("");
    encodeTableUrl = encodeTableStd.slice(0, -2).concat("-", "_");
  }
  return encoding == "url" ? (
    // biome-ignore lint/style/noNonNullAssertion: TS fails to narrow down
    encodeTableUrl
  ) : encodeTableStd;
}
function getDecodeTable() {
  if (!decodeTable) {
    decodeTable = [];
    const encodeTable = getEncodeTable("std");
    for (let i = 0; i < encodeTable.length; i++)
      decodeTable[encodeTable[i].charCodeAt(0)] = i;
    decodeTable["-".charCodeAt(0)] = encodeTable.indexOf("+");
    decodeTable["_".charCodeAt(0)] = encodeTable.indexOf("/");
  }
  return decodeTable;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/restore-json-names.js
function restoreJsonNames(message) {
  for (const f of message.field) {
    if (!unsafeIsSetExplicit(f, "jsonName")) {
      f.jsonName = protoCamelCase(f.name);
    }
  }
  message.nestedType.forEach(restoreJsonNames);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wire/text-format.js
function parseTextFormatEnumValue(descEnum, value) {
  const enumValue = descEnum.values.find((v) => v.name === value);
  if (!enumValue) {
    throw new Error(`cannot parse ${descEnum} default value: ${value}`);
  }
  return enumValue.number;
}
function parseTextFormatScalarValue(type, value) {
  switch (type) {
    case ScalarType.STRING:
      return value;
    case ScalarType.BYTES: {
      const u = unescapeBytesDefaultValue(value);
      if (u === false) {
        throw new Error(`cannot parse ${ScalarType[type]} default value: ${value}`);
      }
      return u;
    }
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      return protoInt64.parse(value);
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
      return protoInt64.uParse(value);
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      switch (value) {
        case "inf":
          return Number.POSITIVE_INFINITY;
        case "-inf":
          return Number.NEGATIVE_INFINITY;
        case "nan":
          return Number.NaN;
        default:
          return parseFloat(value);
      }
    case ScalarType.BOOL:
      return value === "true";
    case ScalarType.INT32:
    case ScalarType.UINT32:
    case ScalarType.SINT32:
    case ScalarType.FIXED32:
    case ScalarType.SFIXED32:
      return parseInt(value, 10);
  }
}
function unescapeBytesDefaultValue(str) {
  const b = [];
  const input = {
    tail: str,
    c: "",
    next() {
      if (this.tail.length == 0) {
        return false;
      }
      this.c = this.tail[0];
      this.tail = this.tail.substring(1);
      return true;
    },
    take(n) {
      if (this.tail.length >= n) {
        const r = this.tail.substring(0, n);
        this.tail = this.tail.substring(n);
        return r;
      }
      return false;
    }
  };
  while (input.next()) {
    switch (input.c) {
      case "\\":
        if (input.next()) {
          switch (input.c) {
            case "\\":
              b.push(input.c.charCodeAt(0));
              break;
            case "b":
              b.push(8);
              break;
            case "f":
              b.push(12);
              break;
            case "n":
              b.push(10);
              break;
            case "r":
              b.push(13);
              break;
            case "t":
              b.push(9);
              break;
            case "v":
              b.push(11);
              break;
            case "0":
            case "1":
            case "2":
            case "3":
            case "4":
            case "5":
            case "6":
            case "7": {
              const s = input.c;
              const t = input.take(2);
              if (t === false) {
                return false;
              }
              const n = parseInt(s + t, 8);
              if (Number.isNaN(n)) {
                return false;
              }
              b.push(n);
              break;
            }
            case "x": {
              const s = input.c;
              const t = input.take(2);
              if (t === false) {
                return false;
              }
              const n = parseInt(s + t, 16);
              if (Number.isNaN(n)) {
                return false;
              }
              b.push(n);
              break;
            }
            case "u": {
              const s = input.c;
              const t = input.take(4);
              if (t === false) {
                return false;
              }
              const n = parseInt(s + t, 16);
              if (Number.isNaN(n)) {
                return false;
              }
              const chunk = new Uint8Array(4);
              const view = new DataView(chunk.buffer);
              view.setInt32(0, n, true);
              b.push(chunk[0], chunk[1], chunk[2], chunk[3]);
              break;
            }
            case "U": {
              const s = input.c;
              const t = input.take(8);
              if (t === false) {
                return false;
              }
              const tc = protoInt64.uEnc(s + t);
              const chunk = new Uint8Array(8);
              const view = new DataView(chunk.buffer);
              view.setInt32(0, tc.lo, true);
              view.setInt32(4, tc.hi, true);
              b.push(chunk[0], chunk[1], chunk[2], chunk[3], chunk[4], chunk[5], chunk[6], chunk[7]);
              break;
            }
          }
        }
        break;
      default:
        b.push(input.c.charCodeAt(0));
    }
  }
  return new Uint8Array(b);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/nested-types.js
function* nestedTypes(desc) {
  switch (desc.kind) {
    case "file":
      for (const message of desc.messages) {
        yield message;
        yield* nestedTypes(message);
      }
      yield* desc.enums;
      yield* desc.services;
      yield* desc.extensions;
      break;
    case "message":
      for (const message of desc.nestedMessages) {
        yield message;
        yield* nestedTypes(message);
      }
      yield* desc.nestedEnums;
      yield* desc.nestedExtensions;
      break;
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/registry.js
function createEmbeddedFileRegistry(fileDescriptorProto, resolve2) {
  return buildFileRegistry([fileDescriptorProto, resolve2]);
}
function buildFileRegistry(args, check) {
  const registry2 = createBaseRegistry();
  if (!args.length) {
    return registry2;
  }
  if ("$typeName" in args[0] && args[0].$typeName == "google.protobuf.FileDescriptorSet") {
    for (const file of args[0].file) {
      check === null || check === void 0 ? void 0 : check(file);
      addFile(file, registry2);
    }
    return registry2;
  }
  if ("$typeName" in args[0]) {
    let recurseDeps = function(file) {
      const deps = [];
      for (const protoFileName of file.dependency) {
        if (registry2.getFile(protoFileName) != void 0) {
          continue;
        }
        if (seen.has(protoFileName)) {
          continue;
        }
        const dep = resolve2(protoFileName);
        if (!dep) {
          throw new Error(`Unable to resolve ${protoFileName}, imported by ${file.name}`);
        }
        if ("kind" in dep) {
          registry2.addFile(dep, false, true);
        } else {
          seen.add(dep.name);
          deps.push(dep);
        }
      }
      return deps.concat(...deps.map(recurseDeps));
    };
    const input = args[0];
    const resolve2 = args[1];
    const seen = /* @__PURE__ */ new Set();
    for (const file of [input, ...recurseDeps(input)].reverse()) {
      check === null || check === void 0 ? void 0 : check(file);
      addFile(file, registry2);
    }
  } else {
    for (const fileReg of args) {
      for (const file of fileReg.files) {
        registry2.addFile(file);
      }
    }
  }
  return registry2;
}
function createBaseRegistry() {
  const types = /* @__PURE__ */ new Map();
  const extendees = /* @__PURE__ */ new Map();
  const files = /* @__PURE__ */ new Map();
  return {
    kind: "registry",
    types,
    extendees,
    [Symbol.iterator]() {
      return types.values();
    },
    get files() {
      return files.values();
    },
    addFile(file, skipTypes, withDeps) {
      files.set(file.proto.name, file);
      if (!skipTypes) {
        for (const type of nestedTypes(file)) {
          this.add(type);
        }
      }
      if (withDeps) {
        for (const f of file.dependencies) {
          this.addFile(f, skipTypes, withDeps);
        }
      }
    },
    add(desc) {
      if (desc.kind == "extension") {
        let numberToExt = extendees.get(desc.extendee.typeName);
        if (!numberToExt) {
          extendees.set(
            desc.extendee.typeName,
            // biome-ignore lint/suspicious/noAssignInExpressions: no
            numberToExt = /* @__PURE__ */ new Map()
          );
        }
        numberToExt.set(desc.number, desc);
      }
      types.set(desc.typeName, desc);
    },
    get(typeName) {
      return types.get(typeName);
    },
    getFile(fileName2) {
      return files.get(fileName2);
    },
    getMessage(typeName) {
      const t = types.get(typeName);
      return (t === null || t === void 0 ? void 0 : t.kind) == "message" ? t : void 0;
    },
    getEnum(typeName) {
      const t = types.get(typeName);
      return (t === null || t === void 0 ? void 0 : t.kind) == "enum" ? t : void 0;
    },
    getExtension(typeName) {
      const t = types.get(typeName);
      return (t === null || t === void 0 ? void 0 : t.kind) == "extension" ? t : void 0;
    },
    getExtensionFor(extendee, no) {
      var _a3;
      return (_a3 = extendees.get(extendee.typeName)) === null || _a3 === void 0 ? void 0 : _a3.get(no);
    },
    getService(typeName) {
      const t = types.get(typeName);
      return (t === null || t === void 0 ? void 0 : t.kind) == "service" ? t : void 0;
    }
  };
}
var EDITION_PROTO22 = 998;
var EDITION_PROTO32 = 999;
var EDITION_UNSTABLE = 9999;
var TYPE_STRING = 9;
var TYPE_GROUP = 10;
var TYPE_MESSAGE = 11;
var TYPE_BYTES = 12;
var TYPE_ENUM = 14;
var LABEL_REPEATED = 3;
var LABEL_REQUIRED = 2;
var JS_STRING = 1;
var IDEMPOTENCY_UNKNOWN = 0;
var EXPLICIT = 1;
var IMPLICIT4 = 2;
var LEGACY_REQUIRED2 = 3;
var PACKED = 1;
var DELIMITED = 2;
var OPEN = 1;
var VERIFY = 2;
var maximumEdition = 1002;
var featureDefaults = {
  // EDITION_PROTO2
  998: {
    fieldPresence: 1,
    // EXPLICIT,
    enumType: 2,
    // CLOSED,
    repeatedFieldEncoding: 2,
    // EXPANDED,
    utf8Validation: 3,
    // NONE,
    messageEncoding: 1,
    // LENGTH_PREFIXED,
    jsonFormat: 2,
    // LEGACY_BEST_EFFORT,
    enforceNamingStyle: 2,
    // STYLE_LEGACY,
    defaultSymbolVisibility: 1,
    // EXPORT_ALL,
    enforceProtoLimits: 1
    // LEGACY_NO_EXPLICIT_LIMITS,
  },
  // EDITION_PROTO3
  999: {
    fieldPresence: 2,
    // IMPLICIT,
    enumType: 1,
    // OPEN,
    repeatedFieldEncoding: 1,
    // PACKED,
    utf8Validation: 2,
    // VERIFY,
    messageEncoding: 1,
    // LENGTH_PREFIXED,
    jsonFormat: 1,
    // ALLOW,
    enforceNamingStyle: 2,
    // STYLE_LEGACY,
    defaultSymbolVisibility: 1,
    // EXPORT_ALL,
    enforceProtoLimits: 1
    // LEGACY_NO_EXPLICIT_LIMITS,
  },
  // EDITION_2023
  1e3: {
    fieldPresence: 1,
    // EXPLICIT,
    enumType: 1,
    // OPEN,
    repeatedFieldEncoding: 1,
    // PACKED,
    utf8Validation: 2,
    // VERIFY,
    messageEncoding: 1,
    // LENGTH_PREFIXED,
    jsonFormat: 1,
    // ALLOW,
    enforceNamingStyle: 2,
    // STYLE_LEGACY,
    defaultSymbolVisibility: 1,
    // EXPORT_ALL,
    enforceProtoLimits: 1
    // LEGACY_NO_EXPLICIT_LIMITS,
  },
  // EDITION_2024
  1001: {
    fieldPresence: 1,
    // EXPLICIT,
    enumType: 1,
    // OPEN,
    repeatedFieldEncoding: 1,
    // PACKED,
    utf8Validation: 2,
    // VERIFY,
    messageEncoding: 1,
    // LENGTH_PREFIXED,
    jsonFormat: 1,
    // ALLOW,
    enforceNamingStyle: 1,
    // STYLE2024,
    defaultSymbolVisibility: 2,
    // EXPORT_TOP_LEVEL,
    enforceProtoLimits: 1
    // LEGACY_NO_EXPLICIT_LIMITS,
  },
  // EDITION_2026
  1002: {
    fieldPresence: 1,
    // EXPLICIT,
    enumType: 1,
    // OPEN,
    repeatedFieldEncoding: 1,
    // PACKED,
    utf8Validation: 2,
    // VERIFY,
    messageEncoding: 1,
    // LENGTH_PREFIXED,
    jsonFormat: 1,
    // ALLOW,
    enforceNamingStyle: 3,
    // STYLE2026,
    defaultSymbolVisibility: 4,
    // STRICT,
    enforceProtoLimits: 2
    // PROTO_LIMITS2026,
  }
};
function addFile(proto, reg) {
  var _a3, _b;
  const file = {
    kind: "file",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    edition: getFileEdition(proto),
    name: proto.name.replace(/\.proto$/, ""),
    dependencies: findFileDependencies(proto, reg),
    enums: [],
    messages: [],
    extensions: [],
    services: [],
    toString() {
      return `file ${proto.name}`;
    }
  };
  const mapEntriesStore = /* @__PURE__ */ new Map();
  const mapEntries = {
    get(typeName) {
      return mapEntriesStore.get(typeName);
    },
    add(desc) {
      var _a4;
      assert2(((_a4 = desc.proto.options) === null || _a4 === void 0 ? void 0 : _a4.mapEntry) === true);
      mapEntriesStore.set(desc.typeName, desc);
    }
  };
  for (const enumProto of proto.enumType) {
    addEnum(enumProto, file, void 0, reg);
  }
  for (const messageProto of proto.messageType) {
    addMessage(messageProto, file, void 0, reg, mapEntries);
  }
  for (const serviceProto of proto.service) {
    addService(serviceProto, file, reg);
  }
  addExtensions(file, reg);
  for (const mapEntry of mapEntriesStore.values()) {
    addFields(mapEntry, reg, mapEntries);
  }
  for (const message of file.messages) {
    addFields(message, reg, mapEntries);
    addExtensions(message, reg);
  }
  reg.addFile(file, true);
}
function addExtensions(desc, reg) {
  switch (desc.kind) {
    case "file":
      for (const proto of desc.proto.extension) {
        const ext = newField(proto, desc, reg);
        desc.extensions.push(ext);
        reg.add(ext);
      }
      break;
    case "message":
      for (const proto of desc.proto.extension) {
        const ext = newField(proto, desc, reg);
        desc.nestedExtensions.push(ext);
        reg.add(ext);
      }
      for (const message of desc.nestedMessages) {
        addExtensions(message, reg);
      }
      break;
  }
}
function addFields(message, reg, mapEntries) {
  const allOneofs = message.proto.oneofDecl.map((proto) => newOneof(proto, message));
  const oneofsSeen = /* @__PURE__ */ new Set();
  for (const proto of message.proto.field) {
    const oneof = findOneof(proto, allOneofs);
    const field = newField(proto, message, reg, oneof, mapEntries);
    message.fields.push(field);
    message.field[field.localName] = field;
    if (oneof === void 0) {
      message.members.push(field);
    } else {
      oneof.fields.push(field);
      if (!oneofsSeen.has(oneof)) {
        oneofsSeen.add(oneof);
        message.members.push(oneof);
      }
    }
  }
  for (const oneof of allOneofs.filter((o) => oneofsSeen.has(o))) {
    message.oneofs.push(oneof);
  }
  for (const child of message.nestedMessages) {
    addFields(child, reg, mapEntries);
  }
}
function addEnum(proto, file, parent, reg) {
  var _a3, _b, _c, _d, _e, _f, _g;
  var _h, _j;
  const sharedPrefix = findEnumSharedPrefix(proto.name, proto.value);
  const desc = {
    kind: "enum",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    file,
    parent,
    open: true,
    name: proto.name,
    typeName: makeTypeName(proto, parent, file),
    value: {},
    values: [],
    sharedPrefix,
    toString() {
      return `enum ${this.typeName}`;
    }
  };
  desc.open = isEnumOpen(desc);
  reg.add(desc);
  for (const p of proto.value) {
    const name = p.name;
    const value = {
      kind: "enum_value",
      proto: p,
      deprecated: (_d = (_c = p.options) === null || _c === void 0 ? void 0 : _c.deprecated) !== null && _d !== void 0 ? _d : false,
      parent: desc,
      name,
      localName: safeObjectProperty(sharedPrefix == void 0 ? name : name.substring(sharedPrefix.length)),
      number: p.number,
      jsonName: (_e = findEnumValueJsonName(p)) !== null && _e !== void 0 ? _e : name,
      toString() {
        return `enum value ${desc.typeName}.${name}`;
      }
    };
    desc.values.push(value);
    (_f = (_h = desc.value)[_j = p.number]) !== null && _f !== void 0 ? _f : _h[_j] = value;
  }
  ((_g = parent === null || parent === void 0 ? void 0 : parent.nestedEnums) !== null && _g !== void 0 ? _g : file.enums).push(desc);
}
function addMessage(proto, file, parent, reg, mapEntries) {
  var _a3, _b, _c, _d;
  const desc = {
    kind: "message",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    file,
    parent,
    name: proto.name,
    typeName: makeTypeName(proto, parent, file),
    fields: [],
    field: {},
    oneofs: [],
    members: [],
    nestedEnums: [],
    nestedMessages: [],
    nestedExtensions: [],
    toString() {
      return `message ${this.typeName}`;
    }
  };
  if (((_c = proto.options) === null || _c === void 0 ? void 0 : _c.mapEntry) === true) {
    mapEntries.add(desc);
  } else {
    ((_d = parent === null || parent === void 0 ? void 0 : parent.nestedMessages) !== null && _d !== void 0 ? _d : file.messages).push(desc);
    reg.add(desc);
  }
  for (const enumProto of proto.enumType) {
    addEnum(enumProto, file, desc, reg);
  }
  for (const messageProto of proto.nestedType) {
    addMessage(messageProto, file, desc, reg, mapEntries);
  }
}
function addService(proto, file, reg) {
  var _a3, _b;
  const desc = {
    kind: "service",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    file,
    name: proto.name,
    typeName: makeTypeName(proto, void 0, file),
    methods: [],
    method: {},
    toString() {
      return `service ${this.typeName}`;
    }
  };
  file.services.push(desc);
  reg.add(desc);
  for (const methodProto of proto.method) {
    const method = newMethod(methodProto, desc, reg);
    desc.methods.push(method);
    desc.method[method.localName] = method;
  }
}
function newMethod(proto, parent, reg) {
  var _a3, _b, _c, _d;
  let methodKind;
  if (proto.clientStreaming && proto.serverStreaming) {
    methodKind = "bidi_streaming";
  } else if (proto.clientStreaming) {
    methodKind = "client_streaming";
  } else if (proto.serverStreaming) {
    methodKind = "server_streaming";
  } else {
    methodKind = "unary";
  }
  const input = reg.getMessage(trimLeadingDot(proto.inputType));
  const output = reg.getMessage(trimLeadingDot(proto.outputType));
  assert2(input, `invalid MethodDescriptorProto: input_type ${proto.inputType} not found`);
  assert2(output, `invalid MethodDescriptorProto: output_type ${proto.inputType} not found`);
  const name = proto.name;
  return {
    kind: "rpc",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    parent,
    name,
    localName: safeObjectProperty(name.length ? safeObjectProperty(name[0].toLowerCase() + name.substring(1)) : name),
    methodKind,
    input,
    output,
    idempotency: (_d = (_c = proto.options) === null || _c === void 0 ? void 0 : _c.idempotencyLevel) !== null && _d !== void 0 ? _d : IDEMPOTENCY_UNKNOWN,
    toString() {
      return `rpc ${parent.typeName}.${name}`;
    }
  };
}
function newOneof(proto, parent) {
  return {
    kind: "oneof",
    proto,
    deprecated: false,
    parent,
    fields: [],
    name: proto.name,
    localName: safeObjectProperty(protoCamelCase(proto.name)),
    toString() {
      return `oneof ${parent.typeName}.${this.name}`;
    }
  };
}
function newField(proto, parentOrFile, reg, oneof, mapEntries) {
  var _a3, _b, _c;
  const isExtension = mapEntries === void 0;
  const field = {
    kind: "field",
    proto,
    deprecated: (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.deprecated) !== null && _b !== void 0 ? _b : false,
    name: proto.name,
    number: proto.number,
    scalar: void 0,
    message: void 0,
    enum: void 0,
    presence: getFieldPresence(proto, oneof, isExtension, parentOrFile),
    utf8Validation: isUtf8Validated(proto, parentOrFile),
    listKind: void 0,
    mapKind: void 0,
    mapKey: void 0,
    delimitedEncoding: void 0,
    packed: void 0,
    longAsString: false,
    getDefaultValue: void 0
  };
  let toStr;
  if (isExtension) {
    const file = parentOrFile.kind == "file" ? parentOrFile : parentOrFile.file;
    const parent = parentOrFile.kind == "file" ? void 0 : parentOrFile;
    const typeName = makeTypeName(proto, parent, file);
    field.kind = "extension";
    field.file = file;
    field.parent = parent;
    field.oneof = void 0;
    field.typeName = typeName;
    field.jsonName = `[${typeName}]`;
    toStr = () => `extension ${typeName}`;
    const extendee = reg.getMessage(trimLeadingDot(proto.extendee));
    assert2(extendee, `invalid FieldDescriptorProto: extendee ${proto.extendee} not found`);
    field.extendee = extendee;
  } else {
    const parent = parentOrFile;
    assert2(parent.kind == "message");
    field.parent = parent;
    field.oneof = oneof;
    field.localName = oneof ? protoCamelCase(proto.name) : safeObjectProperty(protoCamelCase(proto.name));
    field.jsonName = proto.jsonName;
    toStr = () => `field ${parent.typeName}.${proto.name}`;
  }
  Object.defineProperty(field, "toString", {
    value: toStr,
    writable: true,
    enumerable: true,
    configurable: true
  });
  const label = proto.label;
  const type = proto.type;
  const jstype = (_c = proto.options) === null || _c === void 0 ? void 0 : _c.jstype;
  if (label === LABEL_REPEATED) {
    const mapEntry = type == TYPE_MESSAGE ? mapEntries === null || mapEntries === void 0 ? void 0 : mapEntries.get(trimLeadingDot(proto.typeName)) : void 0;
    if (mapEntry) {
      field.fieldKind = "map";
      const { key, value } = findMapEntryFields(mapEntry);
      field.mapKey = key.scalar;
      field.mapKind = value.fieldKind;
      field.message = value.message;
      field.delimitedEncoding = false;
      field.enum = value.enum;
      field.scalar = value.scalar;
      return field;
    }
    field.fieldKind = "list";
    switch (type) {
      case TYPE_MESSAGE:
      case TYPE_GROUP:
        field.listKind = "message";
        field.message = reg.getMessage(trimLeadingDot(proto.typeName));
        assert2(field.message);
        field.delimitedEncoding = isDelimitedEncoding(proto, parentOrFile);
        break;
      case TYPE_ENUM:
        field.listKind = "enum";
        field.enum = reg.getEnum(trimLeadingDot(proto.typeName));
        assert2(field.enum);
        break;
      default:
        field.listKind = "scalar";
        field.scalar = type;
        field.longAsString = jstype == JS_STRING;
        break;
    }
    field.packed = isPackedField(proto, parentOrFile);
    return field;
  }
  switch (type) {
    case TYPE_MESSAGE:
    case TYPE_GROUP:
      field.fieldKind = "message";
      field.message = reg.getMessage(trimLeadingDot(proto.typeName));
      assert2(field.message, `invalid FieldDescriptorProto: type_name ${proto.typeName} not found`);
      field.delimitedEncoding = isDelimitedEncoding(proto, parentOrFile);
      field.getDefaultValue = () => void 0;
      break;
    case TYPE_ENUM: {
      const enumeration = reg.getEnum(trimLeadingDot(proto.typeName));
      assert2(enumeration !== void 0, `invalid FieldDescriptorProto: type_name ${proto.typeName} not found`);
      field.fieldKind = "enum";
      field.enum = reg.getEnum(trimLeadingDot(proto.typeName));
      field.getDefaultValue = () => {
        return unsafeIsSetExplicit(proto, "defaultValue") ? parseTextFormatEnumValue(enumeration, proto.defaultValue) : void 0;
      };
      break;
    }
    default: {
      field.fieldKind = "scalar";
      field.scalar = type;
      field.longAsString = jstype == JS_STRING;
      field.getDefaultValue = () => {
        return unsafeIsSetExplicit(proto, "defaultValue") ? parseTextFormatScalarValue(type, proto.defaultValue) : void 0;
      };
      break;
    }
  }
  return field;
}
function getFileEdition(proto) {
  switch (proto.syntax) {
    case "":
    case "proto2":
      return EDITION_PROTO22;
    case "proto3":
      return EDITION_PROTO32;
    case "editions":
      if (proto.edition === EDITION_UNSTABLE) {
        return maximumEdition;
      }
      if (proto.edition in featureDefaults) {
        return proto.edition;
      }
      throw new Error(`${proto.name}: unsupported edition`);
    default:
      throw new Error(`${proto.name}: unsupported syntax "${proto.syntax}"`);
  }
}
function findFileDependencies(proto, reg) {
  return proto.dependency.map((wantName) => {
    const dep = reg.getFile(wantName);
    if (!dep) {
      throw new Error(`Cannot find ${wantName}, imported by ${proto.name}`);
    }
    return dep;
  });
}
function findEnumSharedPrefix(enumName, values) {
  const prefix = camelToSnakeCase(enumName) + "_";
  for (const value of values) {
    if (!value.name.toLowerCase().startsWith(prefix)) {
      return void 0;
    }
    const shortName = value.name.substring(prefix.length);
    if (shortName.length == 0) {
      return void 0;
    }
    if (/^\d/.test(shortName)) {
      return void 0;
    }
  }
  return prefix;
}
function findEnumValueJsonName(proto) {
  var _a3, _b;
  const extensionNumber = 998;
  const fieldNumber = 1;
  let jsonName;
  for (const uf of (_b = (_a3 = proto.options) === null || _a3 === void 0 ? void 0 : _a3.$unknown) !== null && _b !== void 0 ? _b : []) {
    if (uf.no !== extensionNumber || uf.wireType !== WireType.LengthDelimited) {
      continue;
    }
    const reader = new BinaryReader(new BinaryReader(uf.data).bytes());
    while (reader.pos < reader.len) {
      const [no, wireType] = reader.tag();
      if (no === fieldNumber && wireType === WireType.LengthDelimited) {
        jsonName = reader.string();
      } else {
        reader.skip(wireType, no);
      }
    }
  }
  return jsonName;
}
function camelToSnakeCase(camel) {
  return (camel.substring(0, 1) + camel.substring(1).replace(/[A-Z]/g, (c) => "_" + c)).toLowerCase();
}
function makeTypeName(proto, parent, file) {
  let typeName;
  if (parent) {
    typeName = `${parent.typeName}.${proto.name}`;
  } else if (file.proto.package.length > 0) {
    typeName = `${file.proto.package}.${proto.name}`;
  } else {
    typeName = `${proto.name}`;
  }
  return typeName;
}
function trimLeadingDot(typeName) {
  return typeName.startsWith(".") ? typeName.substring(1) : typeName;
}
function findOneof(proto, allOneofs) {
  if (!unsafeIsSetExplicit(proto, "oneofIndex")) {
    return void 0;
  }
  if (proto.proto3Optional) {
    return void 0;
  }
  const oneof = allOneofs[proto.oneofIndex];
  assert2(oneof, `invalid FieldDescriptorProto: oneof #${proto.oneofIndex} for field #${proto.number} not found`);
  return oneof;
}
function getFieldPresence(proto, oneof, isExtension, parent) {
  if (proto.label == LABEL_REQUIRED) {
    return LEGACY_REQUIRED2;
  }
  if (proto.label == LABEL_REPEATED) {
    return IMPLICIT4;
  }
  if (!!oneof || proto.proto3Optional) {
    return EXPLICIT;
  }
  if (isExtension) {
    return EXPLICIT;
  }
  const resolved = resolveFeature("fieldPresence", { proto, parent });
  if (resolved == IMPLICIT4 && (proto.type == TYPE_MESSAGE || proto.type == TYPE_GROUP)) {
    return EXPLICIT;
  }
  return resolved;
}
function isPackedField(proto, parent) {
  if (proto.label != LABEL_REPEATED) {
    return false;
  }
  switch (proto.type) {
    case TYPE_STRING:
    case TYPE_BYTES:
    case TYPE_GROUP:
    case TYPE_MESSAGE:
      return false;
  }
  const o = proto.options;
  if (o && unsafeIsSetExplicit(o, "packed")) {
    return o.packed;
  }
  return PACKED == resolveFeature("repeatedFieldEncoding", {
    proto,
    parent
  });
}
function findMapEntryFields(mapEntry) {
  const key = mapEntry.fields.find((f) => f.number === 1);
  const value = mapEntry.fields.find((f) => f.number === 2);
  assert2(key && key.fieldKind == "scalar" && key.scalar != ScalarType.BYTES && key.scalar != ScalarType.FLOAT && key.scalar != ScalarType.DOUBLE && value && value.fieldKind != "list" && value.fieldKind != "map");
  return { key, value };
}
function isEnumOpen(desc) {
  var _a3;
  return OPEN == resolveFeature("enumType", {
    proto: desc.proto,
    parent: (_a3 = desc.parent) !== null && _a3 !== void 0 ? _a3 : desc.file
  });
}
function isDelimitedEncoding(proto, parent) {
  if (proto.type == TYPE_GROUP) {
    return true;
  }
  return DELIMITED == resolveFeature("messageEncoding", {
    proto,
    parent
  });
}
function isUtf8Validated(proto, parent) {
  return VERIFY == resolveFeature("utf8Validation", {
    proto,
    parent
  });
}
function resolveFeature(name, ref) {
  var _a3, _b;
  const featureSet = (_a3 = ref.proto.options) === null || _a3 === void 0 ? void 0 : _a3.features;
  if (featureSet) {
    const val = featureSet[name];
    if (val != 0) {
      return val;
    }
  }
  if ("kind" in ref) {
    if (ref.kind == "message") {
      return resolveFeature(name, (_b = ref.parent) !== null && _b !== void 0 ? _b : ref.file);
    }
    const editionDefaults = featureDefaults[ref.edition];
    if (!editionDefaults) {
      throw new Error(`feature default for edition ${ref.edition} not found`);
    }
    return editionDefaults[name];
  }
  return resolveFeature(name, ref.parent);
}
function assert2(condition, msg) {
  if (!condition) {
    throw new Error(msg);
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/boot.js
function boot(boot2) {
  const root = bootFileDescriptorProto(boot2);
  root.messageType.forEach(restoreJsonNames);
  const reg = createEmbeddedFileRegistry(root, () => void 0);
  return reg.getFile(root.name);
}
function bootFileDescriptorProto(init) {
  const proto = /* @__PURE__ */ Object.create({
    syntax: "",
    edition: 0
  });
  return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FileDescriptorProto", dependency: [], publicDependency: [], weakDependency: [], optionDependency: [], service: [], extension: [] }, init), { messageType: init.messageType.map(bootDescriptorProto), enumType: init.enumType.map(bootEnumDescriptorProto) }));
}
function bootDescriptorProto(init) {
  var _a3, _b, _c, _d, _e, _f, _g, _h;
  const proto = /* @__PURE__ */ Object.create({
    visibility: 0
  });
  return Object.assign(proto, {
    $typeName: "google.protobuf.DescriptorProto",
    name: init.name,
    field: (_b = (_a3 = init.field) === null || _a3 === void 0 ? void 0 : _a3.map(bootFieldDescriptorProto)) !== null && _b !== void 0 ? _b : [],
    extension: [],
    nestedType: (_d = (_c = init.nestedType) === null || _c === void 0 ? void 0 : _c.map(bootDescriptorProto)) !== null && _d !== void 0 ? _d : [],
    enumType: (_f = (_e = init.enumType) === null || _e === void 0 ? void 0 : _e.map(bootEnumDescriptorProto)) !== null && _f !== void 0 ? _f : [],
    extensionRange: (_h = (_g = init.extensionRange) === null || _g === void 0 ? void 0 : _g.map((e) => Object.assign({ $typeName: "google.protobuf.DescriptorProto.ExtensionRange" }, e))) !== null && _h !== void 0 ? _h : [],
    oneofDecl: [],
    reservedRange: [],
    reservedName: []
  });
}
function bootFieldDescriptorProto(init) {
  const proto = /* @__PURE__ */ Object.create({
    label: 1,
    typeName: "",
    extendee: "",
    defaultValue: "",
    oneofIndex: 0,
    jsonName: "",
    proto3Optional: false
  });
  return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FieldDescriptorProto" }, init), { options: init.options ? bootFieldOptions(init.options) : void 0 }));
}
function bootFieldOptions(init) {
  var _a3, _b, _c;
  const proto = /* @__PURE__ */ Object.create({
    ctype: 0,
    packed: false,
    jstype: 0,
    lazy: false,
    unverifiedLazy: false,
    deprecated: false,
    weak: false,
    debugRedact: false,
    retention: 0
  });
  return Object.assign(proto, Object.assign(Object.assign({ $typeName: "google.protobuf.FieldOptions" }, init), { targets: (_a3 = init.targets) !== null && _a3 !== void 0 ? _a3 : [], editionDefaults: (_c = (_b = init.editionDefaults) === null || _b === void 0 ? void 0 : _b.map((e) => Object.assign({ $typeName: "google.protobuf.FieldOptions.EditionDefault" }, e))) !== null && _c !== void 0 ? _c : [], uninterpretedOption: [] }));
}
function bootEnumDescriptorProto(init) {
  const proto = /* @__PURE__ */ Object.create({
    visibility: 0
  });
  return Object.assign(proto, {
    $typeName: "google.protobuf.EnumDescriptorProto",
    name: init.name,
    reservedName: [],
    reservedRange: [],
    value: init.value.map((e) => Object.assign({ $typeName: "google.protobuf.EnumValueDescriptorProto" }, e))
  });
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/message.js
function messageDesc(file, path, ...paths) {
  return paths.reduce((acc, cur) => acc.nestedMessages[cur], file.messages[path]);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/enum.js
function enumDesc(file, path, ...paths) {
  if (paths.length == 0) {
    return file.enums[path];
  }
  const e = paths.pop();
  return paths.reduce((acc, cur) => acc.nestedMessages[cur], file.messages[path]).nestedEnums[e];
}
function tsEnum(desc) {
  const enumObject = {};
  for (const value of desc.values) {
    enumObject[value.localName] = value.number;
    enumObject[value.number] = value.localName;
  }
  return enumObject;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/google/protobuf/descriptor_pb.js
var file_google_protobuf_descriptor = /* @__PURE__ */ boot({ "name": "google/protobuf/descriptor.proto", "package": "google.protobuf", "messageType": [{ "name": "FileDescriptorSet", "field": [{ "name": "file", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.FileDescriptorProto" }], "extensionRange": [{ "start": 536e6, "end": 536000001 }] }, { "name": "FileDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "package", "number": 2, "type": 9, "label": 1 }, { "name": "dependency", "number": 3, "type": 9, "label": 3 }, { "name": "public_dependency", "number": 10, "type": 5, "label": 3 }, { "name": "weak_dependency", "number": 11, "type": 5, "label": 3 }, { "name": "option_dependency", "number": 15, "type": 9, "label": 3 }, { "name": "message_type", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto" }, { "name": "enum_type", "number": 5, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto" }, { "name": "service", "number": 6, "type": 11, "label": 3, "typeName": ".google.protobuf.ServiceDescriptorProto" }, { "name": "extension", "number": 7, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "options", "number": 8, "type": 11, "label": 1, "typeName": ".google.protobuf.FileOptions" }, { "name": "source_code_info", "number": 9, "type": 11, "label": 1, "typeName": ".google.protobuf.SourceCodeInfo" }, { "name": "syntax", "number": 12, "type": 9, "label": 1 }, { "name": "edition", "number": 14, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }] }, { "name": "DescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "field", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "extension", "number": 6, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldDescriptorProto" }, { "name": "nested_type", "number": 3, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto" }, { "name": "enum_type", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto" }, { "name": "extension_range", "number": 5, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto.ExtensionRange" }, { "name": "oneof_decl", "number": 8, "type": 11, "label": 3, "typeName": ".google.protobuf.OneofDescriptorProto" }, { "name": "options", "number": 7, "type": 11, "label": 1, "typeName": ".google.protobuf.MessageOptions" }, { "name": "reserved_range", "number": 9, "type": 11, "label": 3, "typeName": ".google.protobuf.DescriptorProto.ReservedRange" }, { "name": "reserved_name", "number": 10, "type": 9, "label": 3 }, { "name": "visibility", "number": 11, "type": 14, "label": 1, "typeName": ".google.protobuf.SymbolVisibility" }], "nestedType": [{ "name": "ExtensionRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.ExtensionRangeOptions" }] }, { "name": "ReservedRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }] }] }, { "name": "ExtensionRangeOptions", "field": [{ "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }, { "name": "declaration", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.ExtensionRangeOptions.Declaration", "options": { "retention": 2 } }, { "name": "features", "number": 50, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "verification", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.ExtensionRangeOptions.VerificationState", "defaultValue": "UNVERIFIED", "options": { "retention": 2 } }], "nestedType": [{ "name": "Declaration", "field": [{ "name": "number", "number": 1, "type": 5, "label": 1 }, { "name": "full_name", "number": 2, "type": 9, "label": 1 }, { "name": "type", "number": 3, "type": 9, "label": 1 }, { "name": "reserved", "number": 5, "type": 8, "label": 1 }, { "name": "repeated", "number": 6, "type": 8, "label": 1 }] }], "enumType": [{ "name": "VerificationState", "value": [{ "name": "DECLARATION", "number": 0 }, { "name": "UNVERIFIED", "number": 1 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "FieldDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "number", "number": 3, "type": 5, "label": 1 }, { "name": "label", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldDescriptorProto.Label" }, { "name": "type", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldDescriptorProto.Type" }, { "name": "type_name", "number": 6, "type": 9, "label": 1 }, { "name": "extendee", "number": 2, "type": 9, "label": 1 }, { "name": "default_value", "number": 7, "type": 9, "label": 1 }, { "name": "oneof_index", "number": 9, "type": 5, "label": 1 }, { "name": "json_name", "number": 10, "type": 9, "label": 1 }, { "name": "options", "number": 8, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions" }, { "name": "proto3_optional", "number": 17, "type": 8, "label": 1 }], "enumType": [{ "name": "Type", "value": [{ "name": "TYPE_DOUBLE", "number": 1 }, { "name": "TYPE_FLOAT", "number": 2 }, { "name": "TYPE_INT64", "number": 3 }, { "name": "TYPE_UINT64", "number": 4 }, { "name": "TYPE_INT32", "number": 5 }, { "name": "TYPE_FIXED64", "number": 6 }, { "name": "TYPE_FIXED32", "number": 7 }, { "name": "TYPE_BOOL", "number": 8 }, { "name": "TYPE_STRING", "number": 9 }, { "name": "TYPE_GROUP", "number": 10 }, { "name": "TYPE_MESSAGE", "number": 11 }, { "name": "TYPE_BYTES", "number": 12 }, { "name": "TYPE_UINT32", "number": 13 }, { "name": "TYPE_ENUM", "number": 14 }, { "name": "TYPE_SFIXED32", "number": 15 }, { "name": "TYPE_SFIXED64", "number": 16 }, { "name": "TYPE_SINT32", "number": 17 }, { "name": "TYPE_SINT64", "number": 18 }] }, { "name": "Label", "value": [{ "name": "LABEL_OPTIONAL", "number": 1 }, { "name": "LABEL_REPEATED", "number": 3 }, { "name": "LABEL_REQUIRED", "number": 2 }] }] }, { "name": "OneofDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "options", "number": 2, "type": 11, "label": 1, "typeName": ".google.protobuf.OneofOptions" }] }, { "name": "EnumDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "value", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumValueDescriptorProto" }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.EnumOptions" }, { "name": "reserved_range", "number": 4, "type": 11, "label": 3, "typeName": ".google.protobuf.EnumDescriptorProto.EnumReservedRange" }, { "name": "reserved_name", "number": 5, "type": 9, "label": 3 }, { "name": "visibility", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.SymbolVisibility" }], "nestedType": [{ "name": "EnumReservedRange", "field": [{ "name": "start", "number": 1, "type": 5, "label": 1 }, { "name": "end", "number": 2, "type": 5, "label": 1 }] }] }, { "name": "EnumValueDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "number", "number": 2, "type": 5, "label": 1 }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.EnumValueOptions" }] }, { "name": "ServiceDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "method", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.MethodDescriptorProto" }, { "name": "options", "number": 3, "type": 11, "label": 1, "typeName": ".google.protobuf.ServiceOptions" }] }, { "name": "MethodDescriptorProto", "field": [{ "name": "name", "number": 1, "type": 9, "label": 1 }, { "name": "input_type", "number": 2, "type": 9, "label": 1 }, { "name": "output_type", "number": 3, "type": 9, "label": 1 }, { "name": "options", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.MethodOptions" }, { "name": "client_streaming", "number": 5, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "server_streaming", "number": 6, "type": 8, "label": 1, "defaultValue": "false" }] }, { "name": "FileOptions", "field": [{ "name": "java_package", "number": 1, "type": 9, "label": 1 }, { "name": "java_outer_classname", "number": 8, "type": 9, "label": 1 }, { "name": "java_multiple_files", "number": 10, "type": 8, "label": 1, "defaultValue": "false", "options": {} }, { "name": "java_generate_equals_and_hash", "number": 20, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "java_string_check_utf8", "number": 27, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "optimize_for", "number": 9, "type": 14, "label": 1, "typeName": ".google.protobuf.FileOptions.OptimizeMode", "defaultValue": "SPEED" }, { "name": "go_package", "number": 11, "type": 9, "label": 1 }, { "name": "cc_generic_services", "number": 16, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "java_generic_services", "number": 17, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "py_generic_services", "number": 18, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 23, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "cc_enable_arenas", "number": 31, "type": 8, "label": 1, "defaultValue": "true", "options": {} }, { "name": "objc_class_prefix", "number": 36, "type": 9, "label": 1 }, { "name": "csharp_namespace", "number": 37, "type": 9, "label": 1 }, { "name": "swift_prefix", "number": 39, "type": 9, "label": 1 }, { "name": "php_class_prefix", "number": 40, "type": 9, "label": 1 }, { "name": "php_namespace", "number": 41, "type": 9, "label": 1 }, { "name": "php_metadata_namespace", "number": 44, "type": 9, "label": 1 }, { "name": "ruby_package", "number": 45, "type": 9, "label": 1 }, { "name": "features", "number": 50, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "enumType": [{ "name": "OptimizeMode", "value": [{ "name": "SPEED", "number": 1 }, { "name": "CODE_SIZE", "number": 2 }, { "name": "LITE_RUNTIME", "number": 3 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "MessageOptions", "field": [{ "name": "message_set_wire_format", "number": 1, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "no_standard_descriptor_accessor", "number": 2, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "map_entry", "number": 7, "type": 8, "label": 1 }, { "name": "deprecated_legacy_json_field_conflicts", "number": 11, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "features", "number": 12, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "FieldOptions", "field": [{ "name": "ctype", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.CType", "defaultValue": "STRING" }, { "name": "packed", "number": 2, "type": 8, "label": 1 }, { "name": "jstype", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.JSType", "defaultValue": "JS_NORMAL" }, { "name": "lazy", "number": 5, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "unverified_lazy", "number": 15, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "weak", "number": 10, "type": 8, "label": 1, "defaultValue": "false", "options": { "deprecated": true } }, { "name": "debug_redact", "number": 16, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "retention", "number": 17, "type": 14, "label": 1, "typeName": ".google.protobuf.FieldOptions.OptionRetention" }, { "name": "targets", "number": 19, "type": 14, "label": 3, "typeName": ".google.protobuf.FieldOptions.OptionTargetType" }, { "name": "edition_defaults", "number": 20, "type": 11, "label": 3, "typeName": ".google.protobuf.FieldOptions.EditionDefault" }, { "name": "features", "number": 21, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "feature_support", "number": 22, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions.FeatureSupport" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "nestedType": [{ "name": "EditionDefault", "field": [{ "name": "edition", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "value", "number": 2, "type": 9, "label": 1 }] }, { "name": "FeatureSupport", "field": [{ "name": "edition_introduced", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "edition_deprecated", "number": 2, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "deprecation_warning", "number": 3, "type": 9, "label": 1 }, { "name": "edition_removed", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "removal_error", "number": 5, "type": 9, "label": 1 }] }], "enumType": [{ "name": "CType", "value": [{ "name": "STRING", "number": 0 }, { "name": "CORD", "number": 1 }, { "name": "STRING_PIECE", "number": 2 }] }, { "name": "JSType", "value": [{ "name": "JS_NORMAL", "number": 0 }, { "name": "JS_STRING", "number": 1 }, { "name": "JS_NUMBER", "number": 2 }] }, { "name": "OptionRetention", "value": [{ "name": "RETENTION_UNKNOWN", "number": 0 }, { "name": "RETENTION_RUNTIME", "number": 1 }, { "name": "RETENTION_SOURCE", "number": 2 }] }, { "name": "OptionTargetType", "value": [{ "name": "TARGET_TYPE_UNKNOWN", "number": 0 }, { "name": "TARGET_TYPE_FILE", "number": 1 }, { "name": "TARGET_TYPE_EXTENSION_RANGE", "number": 2 }, { "name": "TARGET_TYPE_MESSAGE", "number": 3 }, { "name": "TARGET_TYPE_FIELD", "number": 4 }, { "name": "TARGET_TYPE_ONEOF", "number": 5 }, { "name": "TARGET_TYPE_ENUM", "number": 6 }, { "name": "TARGET_TYPE_ENUM_ENTRY", "number": 7 }, { "name": "TARGET_TYPE_SERVICE", "number": 8 }, { "name": "TARGET_TYPE_METHOD", "number": 9 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "OneofOptions", "field": [{ "name": "features", "number": 1, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "EnumOptions", "field": [{ "name": "allow_alias", "number": 2, "type": 8, "label": 1 }, { "name": "deprecated", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "deprecated_legacy_json_field_conflicts", "number": 6, "type": 8, "label": 1, "options": { "deprecated": true } }, { "name": "features", "number": 7, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "EnumValueOptions", "field": [{ "name": "deprecated", "number": 1, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "features", "number": 2, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "debug_redact", "number": 3, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "feature_support", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.FieldOptions.FeatureSupport" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "ServiceOptions", "field": [{ "name": "features", "number": 34, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "deprecated", "number": 33, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "MethodOptions", "field": [{ "name": "deprecated", "number": 33, "type": 8, "label": 1, "defaultValue": "false" }, { "name": "idempotency_level", "number": 34, "type": 14, "label": 1, "typeName": ".google.protobuf.MethodOptions.IdempotencyLevel", "defaultValue": "IDEMPOTENCY_UNKNOWN" }, { "name": "features", "number": 35, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "uninterpreted_option", "number": 999, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption" }], "enumType": [{ "name": "IdempotencyLevel", "value": [{ "name": "IDEMPOTENCY_UNKNOWN", "number": 0 }, { "name": "NO_SIDE_EFFECTS", "number": 1 }, { "name": "IDEMPOTENT", "number": 2 }] }], "extensionRange": [{ "start": 990, "end": 999 }, { "start": 1e3, "end": 536870912 }] }, { "name": "UninterpretedOption", "field": [{ "name": "name", "number": 2, "type": 11, "label": 3, "typeName": ".google.protobuf.UninterpretedOption.NamePart" }, { "name": "identifier_value", "number": 3, "type": 9, "label": 1 }, { "name": "positive_int_value", "number": 4, "type": 4, "label": 1 }, { "name": "negative_int_value", "number": 5, "type": 3, "label": 1 }, { "name": "double_value", "number": 6, "type": 1, "label": 1 }, { "name": "string_value", "number": 7, "type": 12, "label": 1 }, { "name": "aggregate_value", "number": 8, "type": 9, "label": 1 }], "nestedType": [{ "name": "NamePart", "field": [{ "name": "name_part", "number": 1, "type": 9, "label": 2 }, { "name": "is_extension", "number": 2, "type": 8, "label": 2 }] }] }, { "name": "FeatureSet", "field": [{ "name": "field_presence", "number": 1, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.FieldPresence", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "EXPLICIT", "edition": 900 }, { "value": "IMPLICIT", "edition": 999 }, { "value": "EXPLICIT", "edition": 1e3 }] } }, { "name": "enum_type", "number": 2, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.EnumType", "options": { "retention": 1, "targets": [6, 1], "editionDefaults": [{ "value": "CLOSED", "edition": 900 }, { "value": "OPEN", "edition": 999 }] } }, { "name": "repeated_field_encoding", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.RepeatedFieldEncoding", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "EXPANDED", "edition": 900 }, { "value": "PACKED", "edition": 999 }] } }, { "name": "utf8_validation", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.Utf8Validation", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "NONE", "edition": 900 }, { "value": "VERIFY", "edition": 999 }] } }, { "name": "message_encoding", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.MessageEncoding", "options": { "retention": 1, "targets": [4, 1], "editionDefaults": [{ "value": "LENGTH_PREFIXED", "edition": 900 }] } }, { "name": "json_format", "number": 6, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.JsonFormat", "options": { "retention": 1, "targets": [3, 6, 1], "editionDefaults": [{ "value": "LEGACY_BEST_EFFORT", "edition": 900 }, { "value": "ALLOW", "edition": 999 }] } }, { "name": "enforce_naming_style", "number": 7, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.EnforceNamingStyle", "options": { "retention": 2, "targets": [1, 2, 3, 4, 5, 6, 7, 8, 9], "editionDefaults": [{ "value": "STYLE_LEGACY", "edition": 900 }, { "value": "STYLE2024", "edition": 1001 }, { "value": "STYLE2026", "edition": 1002 }] } }, { "name": "default_symbol_visibility", "number": 8, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.VisibilityFeature.DefaultSymbolVisibility", "options": { "retention": 2, "targets": [1], "editionDefaults": [{ "value": "EXPORT_ALL", "edition": 900 }, { "value": "EXPORT_TOP_LEVEL", "edition": 1001 }, { "value": "STRICT", "edition": 1002 }] } }, { "name": "enforce_proto_limits", "number": 9, "type": 14, "label": 1, "typeName": ".google.protobuf.FeatureSet.ProtoLimitsFeature.EnforceProtoLimits", "options": { "retention": 2, "targets": [6, 3, 4, 5], "editionDefaults": [{ "value": "LEGACY_NO_EXPLICIT_LIMITS", "edition": 900 }, { "value": "PROTO_LIMITS2026", "edition": 1002 }] } }], "nestedType": [{ "name": "VisibilityFeature", "enumType": [{ "name": "DefaultSymbolVisibility", "value": [{ "name": "DEFAULT_SYMBOL_VISIBILITY_UNKNOWN", "number": 0 }, { "name": "EXPORT_ALL", "number": 1 }, { "name": "EXPORT_TOP_LEVEL", "number": 2 }, { "name": "LOCAL_ALL", "number": 3 }, { "name": "STRICT", "number": 4 }] }] }, { "name": "ProtoLimitsFeature", "enumType": [{ "name": "EnforceProtoLimits", "value": [{ "name": "PROTO_LIMITS_UNKNOWN", "number": 0 }, { "name": "LEGACY_NO_EXPLICIT_LIMITS", "number": 1 }, { "name": "PROTO_LIMITS2026", "number": 2 }] }] }], "enumType": [{ "name": "FieldPresence", "value": [{ "name": "FIELD_PRESENCE_UNKNOWN", "number": 0 }, { "name": "EXPLICIT", "number": 1 }, { "name": "IMPLICIT", "number": 2 }, { "name": "LEGACY_REQUIRED", "number": 3 }] }, { "name": "EnumType", "value": [{ "name": "ENUM_TYPE_UNKNOWN", "number": 0 }, { "name": "OPEN", "number": 1 }, { "name": "CLOSED", "number": 2 }] }, { "name": "RepeatedFieldEncoding", "value": [{ "name": "REPEATED_FIELD_ENCODING_UNKNOWN", "number": 0 }, { "name": "PACKED", "number": 1 }, { "name": "EXPANDED", "number": 2 }] }, { "name": "Utf8Validation", "value": [{ "name": "UTF8_VALIDATION_UNKNOWN", "number": 0 }, { "name": "VERIFY", "number": 2 }, { "name": "NONE", "number": 3 }] }, { "name": "MessageEncoding", "value": [{ "name": "MESSAGE_ENCODING_UNKNOWN", "number": 0 }, { "name": "LENGTH_PREFIXED", "number": 1 }, { "name": "DELIMITED", "number": 2 }] }, { "name": "JsonFormat", "value": [{ "name": "JSON_FORMAT_UNKNOWN", "number": 0 }, { "name": "ALLOW", "number": 1 }, { "name": "LEGACY_BEST_EFFORT", "number": 2 }] }, { "name": "EnforceNamingStyle", "value": [{ "name": "ENFORCE_NAMING_STYLE_UNKNOWN", "number": 0 }, { "name": "STYLE2024", "number": 1 }, { "name": "STYLE_LEGACY", "number": 2 }, { "name": "STYLE2026", "number": 3 }] }], "extensionRange": [{ "start": 1e3, "end": 9995 }, { "start": 9995, "end": 1e4 }, { "start": 1e4, "end": 10001 }] }, { "name": "FeatureSetDefaults", "field": [{ "name": "defaults", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.FeatureSetDefaults.FeatureSetEditionDefault" }, { "name": "minimum_edition", "number": 4, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "maximum_edition", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }], "nestedType": [{ "name": "FeatureSetEditionDefault", "field": [{ "name": "edition", "number": 3, "type": 14, "label": 1, "typeName": ".google.protobuf.Edition" }, { "name": "overridable_features", "number": 4, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }, { "name": "fixed_features", "number": 5, "type": 11, "label": 1, "typeName": ".google.protobuf.FeatureSet" }] }] }, { "name": "SourceCodeInfo", "field": [{ "name": "location", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.SourceCodeInfo.Location" }], "nestedType": [{ "name": "Location", "field": [{ "name": "path", "number": 1, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "span", "number": 2, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "leading_comments", "number": 3, "type": 9, "label": 1 }, { "name": "trailing_comments", "number": 4, "type": 9, "label": 1 }, { "name": "leading_detached_comments", "number": 6, "type": 9, "label": 3 }] }], "extensionRange": [{ "start": 536e6, "end": 536000001 }] }, { "name": "GeneratedCodeInfo", "field": [{ "name": "annotation", "number": 1, "type": 11, "label": 3, "typeName": ".google.protobuf.GeneratedCodeInfo.Annotation" }], "nestedType": [{ "name": "Annotation", "field": [{ "name": "path", "number": 1, "type": 5, "label": 3, "options": { "packed": true } }, { "name": "source_file", "number": 2, "type": 9, "label": 1 }, { "name": "begin", "number": 3, "type": 5, "label": 1 }, { "name": "end", "number": 4, "type": 5, "label": 1 }, { "name": "semantic", "number": 5, "type": 14, "label": 1, "typeName": ".google.protobuf.GeneratedCodeInfo.Annotation.Semantic" }], "enumType": [{ "name": "Semantic", "value": [{ "name": "NONE", "number": 0 }, { "name": "SET", "number": 1 }, { "name": "ALIAS", "number": 2 }] }] }] }], "enumType": [{ "name": "Edition", "value": [{ "name": "EDITION_UNKNOWN", "number": 0 }, { "name": "EDITION_LEGACY", "number": 900 }, { "name": "EDITION_PROTO2", "number": 998 }, { "name": "EDITION_PROTO3", "number": 999 }, { "name": "EDITION_2023", "number": 1e3 }, { "name": "EDITION_2024", "number": 1001 }, { "name": "EDITION_2026", "number": 1002 }, { "name": "EDITION_UNSTABLE", "number": 9999 }, { "name": "EDITION_1_TEST_ONLY", "number": 1 }, { "name": "EDITION_2_TEST_ONLY", "number": 2 }, { "name": "EDITION_99997_TEST_ONLY", "number": 99997 }, { "name": "EDITION_99998_TEST_ONLY", "number": 99998 }, { "name": "EDITION_99999_TEST_ONLY", "number": 99999 }, { "name": "EDITION_MAX", "number": 2147483647 }] }, { "name": "SymbolVisibility", "value": [{ "name": "VISIBILITY_UNSET", "number": 0 }, { "name": "VISIBILITY_LOCAL", "number": 1 }, { "name": "VISIBILITY_EXPORT", "number": 2 }] }] });
var FileDescriptorProtoSchema = /* @__PURE__ */ messageDesc(file_google_protobuf_descriptor, 1);
var ExtensionRangeOptions_VerificationState;
(function(ExtensionRangeOptions_VerificationState2) {
  ExtensionRangeOptions_VerificationState2[ExtensionRangeOptions_VerificationState2["DECLARATION"] = 0] = "DECLARATION";
  ExtensionRangeOptions_VerificationState2[ExtensionRangeOptions_VerificationState2["UNVERIFIED"] = 1] = "UNVERIFIED";
})(ExtensionRangeOptions_VerificationState || (ExtensionRangeOptions_VerificationState = {}));
var FieldDescriptorProto_Type;
(function(FieldDescriptorProto_Type2) {
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["DOUBLE"] = 1] = "DOUBLE";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FLOAT"] = 2] = "FLOAT";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["INT64"] = 3] = "INT64";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["UINT64"] = 4] = "UINT64";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["INT32"] = 5] = "INT32";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FIXED64"] = 6] = "FIXED64";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["FIXED32"] = 7] = "FIXED32";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["BOOL"] = 8] = "BOOL";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["STRING"] = 9] = "STRING";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["GROUP"] = 10] = "GROUP";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["MESSAGE"] = 11] = "MESSAGE";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["BYTES"] = 12] = "BYTES";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["UINT32"] = 13] = "UINT32";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["ENUM"] = 14] = "ENUM";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SFIXED32"] = 15] = "SFIXED32";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SFIXED64"] = 16] = "SFIXED64";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SINT32"] = 17] = "SINT32";
  FieldDescriptorProto_Type2[FieldDescriptorProto_Type2["SINT64"] = 18] = "SINT64";
})(FieldDescriptorProto_Type || (FieldDescriptorProto_Type = {}));
var FieldDescriptorProto_Label;
(function(FieldDescriptorProto_Label2) {
  FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["OPTIONAL"] = 1] = "OPTIONAL";
  FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["REPEATED"] = 3] = "REPEATED";
  FieldDescriptorProto_Label2[FieldDescriptorProto_Label2["REQUIRED"] = 2] = "REQUIRED";
})(FieldDescriptorProto_Label || (FieldDescriptorProto_Label = {}));
var FileOptions_OptimizeMode;
(function(FileOptions_OptimizeMode2) {
  FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["SPEED"] = 1] = "SPEED";
  FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["CODE_SIZE"] = 2] = "CODE_SIZE";
  FileOptions_OptimizeMode2[FileOptions_OptimizeMode2["LITE_RUNTIME"] = 3] = "LITE_RUNTIME";
})(FileOptions_OptimizeMode || (FileOptions_OptimizeMode = {}));
var FieldOptions_CType;
(function(FieldOptions_CType2) {
  FieldOptions_CType2[FieldOptions_CType2["STRING"] = 0] = "STRING";
  FieldOptions_CType2[FieldOptions_CType2["CORD"] = 1] = "CORD";
  FieldOptions_CType2[FieldOptions_CType2["STRING_PIECE"] = 2] = "STRING_PIECE";
})(FieldOptions_CType || (FieldOptions_CType = {}));
var FieldOptions_JSType;
(function(FieldOptions_JSType2) {
  FieldOptions_JSType2[FieldOptions_JSType2["JS_NORMAL"] = 0] = "JS_NORMAL";
  FieldOptions_JSType2[FieldOptions_JSType2["JS_STRING"] = 1] = "JS_STRING";
  FieldOptions_JSType2[FieldOptions_JSType2["JS_NUMBER"] = 2] = "JS_NUMBER";
})(FieldOptions_JSType || (FieldOptions_JSType = {}));
var FieldOptions_OptionRetention;
(function(FieldOptions_OptionRetention2) {
  FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_UNKNOWN"] = 0] = "RETENTION_UNKNOWN";
  FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_RUNTIME"] = 1] = "RETENTION_RUNTIME";
  FieldOptions_OptionRetention2[FieldOptions_OptionRetention2["RETENTION_SOURCE"] = 2] = "RETENTION_SOURCE";
})(FieldOptions_OptionRetention || (FieldOptions_OptionRetention = {}));
var FieldOptions_OptionTargetType;
(function(FieldOptions_OptionTargetType2) {
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_UNKNOWN"] = 0] = "TARGET_TYPE_UNKNOWN";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_FILE"] = 1] = "TARGET_TYPE_FILE";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_EXTENSION_RANGE"] = 2] = "TARGET_TYPE_EXTENSION_RANGE";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_MESSAGE"] = 3] = "TARGET_TYPE_MESSAGE";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_FIELD"] = 4] = "TARGET_TYPE_FIELD";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ONEOF"] = 5] = "TARGET_TYPE_ONEOF";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ENUM"] = 6] = "TARGET_TYPE_ENUM";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_ENUM_ENTRY"] = 7] = "TARGET_TYPE_ENUM_ENTRY";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_SERVICE"] = 8] = "TARGET_TYPE_SERVICE";
  FieldOptions_OptionTargetType2[FieldOptions_OptionTargetType2["TARGET_TYPE_METHOD"] = 9] = "TARGET_TYPE_METHOD";
})(FieldOptions_OptionTargetType || (FieldOptions_OptionTargetType = {}));
var MethodOptions_IdempotencyLevel;
(function(MethodOptions_IdempotencyLevel2) {
  MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["IDEMPOTENCY_UNKNOWN"] = 0] = "IDEMPOTENCY_UNKNOWN";
  MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["NO_SIDE_EFFECTS"] = 1] = "NO_SIDE_EFFECTS";
  MethodOptions_IdempotencyLevel2[MethodOptions_IdempotencyLevel2["IDEMPOTENT"] = 2] = "IDEMPOTENT";
})(MethodOptions_IdempotencyLevel || (MethodOptions_IdempotencyLevel = {}));
var FeatureSet_VisibilityFeature_DefaultSymbolVisibility;
(function(FeatureSet_VisibilityFeature_DefaultSymbolVisibility2) {
  FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["DEFAULT_SYMBOL_VISIBILITY_UNKNOWN"] = 0] = "DEFAULT_SYMBOL_VISIBILITY_UNKNOWN";
  FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["EXPORT_ALL"] = 1] = "EXPORT_ALL";
  FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["EXPORT_TOP_LEVEL"] = 2] = "EXPORT_TOP_LEVEL";
  FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["LOCAL_ALL"] = 3] = "LOCAL_ALL";
  FeatureSet_VisibilityFeature_DefaultSymbolVisibility2[FeatureSet_VisibilityFeature_DefaultSymbolVisibility2["STRICT"] = 4] = "STRICT";
})(FeatureSet_VisibilityFeature_DefaultSymbolVisibility || (FeatureSet_VisibilityFeature_DefaultSymbolVisibility = {}));
var FeatureSet_ProtoLimitsFeature_EnforceProtoLimits;
(function(FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2) {
  FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["PROTO_LIMITS_UNKNOWN"] = 0] = "PROTO_LIMITS_UNKNOWN";
  FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["LEGACY_NO_EXPLICIT_LIMITS"] = 1] = "LEGACY_NO_EXPLICIT_LIMITS";
  FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2[FeatureSet_ProtoLimitsFeature_EnforceProtoLimits2["PROTO_LIMITS2026"] = 2] = "PROTO_LIMITS2026";
})(FeatureSet_ProtoLimitsFeature_EnforceProtoLimits || (FeatureSet_ProtoLimitsFeature_EnforceProtoLimits = {}));
var FeatureSet_FieldPresence;
(function(FeatureSet_FieldPresence2) {
  FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["FIELD_PRESENCE_UNKNOWN"] = 0] = "FIELD_PRESENCE_UNKNOWN";
  FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["EXPLICIT"] = 1] = "EXPLICIT";
  FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["IMPLICIT"] = 2] = "IMPLICIT";
  FeatureSet_FieldPresence2[FeatureSet_FieldPresence2["LEGACY_REQUIRED"] = 3] = "LEGACY_REQUIRED";
})(FeatureSet_FieldPresence || (FeatureSet_FieldPresence = {}));
var FeatureSet_EnumType;
(function(FeatureSet_EnumType2) {
  FeatureSet_EnumType2[FeatureSet_EnumType2["ENUM_TYPE_UNKNOWN"] = 0] = "ENUM_TYPE_UNKNOWN";
  FeatureSet_EnumType2[FeatureSet_EnumType2["OPEN"] = 1] = "OPEN";
  FeatureSet_EnumType2[FeatureSet_EnumType2["CLOSED"] = 2] = "CLOSED";
})(FeatureSet_EnumType || (FeatureSet_EnumType = {}));
var FeatureSet_RepeatedFieldEncoding;
(function(FeatureSet_RepeatedFieldEncoding2) {
  FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["REPEATED_FIELD_ENCODING_UNKNOWN"] = 0] = "REPEATED_FIELD_ENCODING_UNKNOWN";
  FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["PACKED"] = 1] = "PACKED";
  FeatureSet_RepeatedFieldEncoding2[FeatureSet_RepeatedFieldEncoding2["EXPANDED"] = 2] = "EXPANDED";
})(FeatureSet_RepeatedFieldEncoding || (FeatureSet_RepeatedFieldEncoding = {}));
var FeatureSet_Utf8Validation;
(function(FeatureSet_Utf8Validation2) {
  FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["UTF8_VALIDATION_UNKNOWN"] = 0] = "UTF8_VALIDATION_UNKNOWN";
  FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["VERIFY"] = 2] = "VERIFY";
  FeatureSet_Utf8Validation2[FeatureSet_Utf8Validation2["NONE"] = 3] = "NONE";
})(FeatureSet_Utf8Validation || (FeatureSet_Utf8Validation = {}));
var FeatureSet_MessageEncoding;
(function(FeatureSet_MessageEncoding2) {
  FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["MESSAGE_ENCODING_UNKNOWN"] = 0] = "MESSAGE_ENCODING_UNKNOWN";
  FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["LENGTH_PREFIXED"] = 1] = "LENGTH_PREFIXED";
  FeatureSet_MessageEncoding2[FeatureSet_MessageEncoding2["DELIMITED"] = 2] = "DELIMITED";
})(FeatureSet_MessageEncoding || (FeatureSet_MessageEncoding = {}));
var FeatureSet_JsonFormat;
(function(FeatureSet_JsonFormat2) {
  FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["JSON_FORMAT_UNKNOWN"] = 0] = "JSON_FORMAT_UNKNOWN";
  FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["ALLOW"] = 1] = "ALLOW";
  FeatureSet_JsonFormat2[FeatureSet_JsonFormat2["LEGACY_BEST_EFFORT"] = 2] = "LEGACY_BEST_EFFORT";
})(FeatureSet_JsonFormat || (FeatureSet_JsonFormat = {}));
var FeatureSet_EnforceNamingStyle;
(function(FeatureSet_EnforceNamingStyle2) {
  FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["ENFORCE_NAMING_STYLE_UNKNOWN"] = 0] = "ENFORCE_NAMING_STYLE_UNKNOWN";
  FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE2024"] = 1] = "STYLE2024";
  FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE_LEGACY"] = 2] = "STYLE_LEGACY";
  FeatureSet_EnforceNamingStyle2[FeatureSet_EnforceNamingStyle2["STYLE2026"] = 3] = "STYLE2026";
})(FeatureSet_EnforceNamingStyle || (FeatureSet_EnforceNamingStyle = {}));
var GeneratedCodeInfo_Annotation_Semantic;
(function(GeneratedCodeInfo_Annotation_Semantic2) {
  GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["NONE"] = 0] = "NONE";
  GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["SET"] = 1] = "SET";
  GeneratedCodeInfo_Annotation_Semantic2[GeneratedCodeInfo_Annotation_Semantic2["ALIAS"] = 2] = "ALIAS";
})(GeneratedCodeInfo_Annotation_Semantic || (GeneratedCodeInfo_Annotation_Semantic = {}));
var Edition;
(function(Edition2) {
  Edition2[Edition2["EDITION_UNKNOWN"] = 0] = "EDITION_UNKNOWN";
  Edition2[Edition2["EDITION_LEGACY"] = 900] = "EDITION_LEGACY";
  Edition2[Edition2["EDITION_PROTO2"] = 998] = "EDITION_PROTO2";
  Edition2[Edition2["EDITION_PROTO3"] = 999] = "EDITION_PROTO3";
  Edition2[Edition2["EDITION_2023"] = 1e3] = "EDITION_2023";
  Edition2[Edition2["EDITION_2024"] = 1001] = "EDITION_2024";
  Edition2[Edition2["EDITION_2026"] = 1002] = "EDITION_2026";
  Edition2[Edition2["EDITION_UNSTABLE"] = 9999] = "EDITION_UNSTABLE";
  Edition2[Edition2["EDITION_1_TEST_ONLY"] = 1] = "EDITION_1_TEST_ONLY";
  Edition2[Edition2["EDITION_2_TEST_ONLY"] = 2] = "EDITION_2_TEST_ONLY";
  Edition2[Edition2["EDITION_99997_TEST_ONLY"] = 99997] = "EDITION_99997_TEST_ONLY";
  Edition2[Edition2["EDITION_99998_TEST_ONLY"] = 99998] = "EDITION_99998_TEST_ONLY";
  Edition2[Edition2["EDITION_99999_TEST_ONLY"] = 99999] = "EDITION_99999_TEST_ONLY";
  Edition2[Edition2["EDITION_MAX"] = 2147483647] = "EDITION_MAX";
})(Edition || (Edition = {}));
var SymbolVisibility;
(function(SymbolVisibility2) {
  SymbolVisibility2[SymbolVisibility2["VISIBILITY_UNSET"] = 0] = "VISIBILITY_UNSET";
  SymbolVisibility2[SymbolVisibility2["VISIBILITY_LOCAL"] = 1] = "VISIBILITY_LOCAL";
  SymbolVisibility2[SymbolVisibility2["VISIBILITY_EXPORT"] = 2] = "VISIBILITY_EXPORT";
})(SymbolVisibility || (SymbolVisibility = {}));

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/file.js
function fileDesc(b64, imports) {
  var _a3;
  const root = fromBinary(FileDescriptorProtoSchema, base64Decode(b64));
  root.messageType.forEach(restoreJsonNames);
  root.dependency = (_a3 = imports === null || imports === void 0 ? void 0 : imports.map((f) => f.proto.name)) !== null && _a3 !== void 0 ? _a3 : [];
  const reg = createEmbeddedFileRegistry(root, (protoFileName) => imports === null || imports === void 0 ? void 0 : imports.find((f) => f.proto.name === protoFileName));
  return reg.getFile(root.name);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/google/protobuf/any_pb.js
var file_google_protobuf_any = /* @__PURE__ */ fileDesc("Chlnb29nbGUvcHJvdG9idWYvYW55LnByb3RvEg9nb29nbGUucHJvdG9idWYiJgoDQW55EhAKCHR5cGVfdXJsGAEgASgJEg0KBXZhbHVlGAIgASgMQnYKE2NvbS5nb29nbGUucHJvdG9idWZCCEFueVByb3RvUAFaLGdvb2dsZS5nb2xhbmcub3JnL3Byb3RvYnVmL3R5cGVzL2tub3duL2FueXBiogIDR1BCqgIeR29vZ2xlLlByb3RvYnVmLldlbGxLbm93blR5cGVzYgZwcm90bzM");
var AnySchema = /* @__PURE__ */ messageDesc(file_google_protobuf_any, 0);

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/any.js
function anyPack(schema, message, into) {
  let ret = false;
  if (!into) {
    into = create(AnySchema);
    ret = true;
  }
  into.value = toBinary(schema, message);
  into.typeUrl = typeNameToUrl(message.$typeName);
  return ret ? into : void 0;
}
function anyIs(any, descOrTypeName) {
  if (any.typeUrl === "") {
    return false;
  }
  const want = typeof descOrTypeName == "string" ? descOrTypeName : descOrTypeName.typeName;
  const got = typeUrlToName(any.typeUrl);
  return want === got;
}
function anyUnpack(any, registryOrMessageDesc) {
  if (any.typeUrl === "") {
    return void 0;
  }
  const desc = registryOrMessageDesc.kind == "message" ? registryOrMessageDesc : registryOrMessageDesc.getMessage(typeUrlToName(any.typeUrl));
  if (!desc || !anyIs(any, desc)) {
    return void 0;
  }
  return fromBinary(desc, any.value);
}
function typeNameToUrl(name) {
  return `type.googleapis.com/${name}`;
}
function typeUrlToName(url) {
  const slash = url.lastIndexOf("/");
  const name = slash >= 0 ? url.substring(slash + 1) : url;
  if (!name.length) {
    throw new Error(`invalid type url: ${url}`);
  }
  return name;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/google/protobuf/struct_pb.js
var file_google_protobuf_struct = /* @__PURE__ */ fileDesc("Chxnb29nbGUvcHJvdG9idWYvc3RydWN0LnByb3RvEg9nb29nbGUucHJvdG9idWYihAEKBlN0cnVjdBIzCgZmaWVsZHMYASADKAsyIy5nb29nbGUucHJvdG9idWYuU3RydWN0LkZpZWxkc0VudHJ5GkUKC0ZpZWxkc0VudHJ5EgsKA2tleRgBIAEoCRIlCgV2YWx1ZRgCIAEoCzIWLmdvb2dsZS5wcm90b2J1Zi5WYWx1ZToCOAEi6gEKBVZhbHVlEjAKCm51bGxfdmFsdWUYASABKA4yGi5nb29nbGUucHJvdG9idWYuTnVsbFZhbHVlSAASFgoMbnVtYmVyX3ZhbHVlGAIgASgBSAASFgoMc3RyaW5nX3ZhbHVlGAMgASgJSAASFAoKYm9vbF92YWx1ZRgEIAEoCEgAEi8KDHN0cnVjdF92YWx1ZRgFIAEoCzIXLmdvb2dsZS5wcm90b2J1Zi5TdHJ1Y3RIABIwCgpsaXN0X3ZhbHVlGAYgASgLMhouZ29vZ2xlLnByb3RvYnVmLkxpc3RWYWx1ZUgAQgYKBGtpbmQiMwoJTGlzdFZhbHVlEiYKBnZhbHVlcxgBIAMoCzIWLmdvb2dsZS5wcm90b2J1Zi5WYWx1ZSobCglOdWxsVmFsdWUSDgoKTlVMTF9WQUxVRRAAQn8KE2NvbS5nb29nbGUucHJvdG9idWZCC1N0cnVjdFByb3RvUAFaL2dvb2dsZS5nb2xhbmcub3JnL3Byb3RvYnVmL3R5cGVzL2tub3duL3N0cnVjdHBi+AEBogIDR1BCqgIeR29vZ2xlLlByb3RvYnVmLldlbGxLbm93blR5cGVzYgZwcm90bzM");
var StructSchema = /* @__PURE__ */ messageDesc(file_google_protobuf_struct, 0);
var ValueSchema = /* @__PURE__ */ messageDesc(file_google_protobuf_struct, 1);
var ListValueSchema = /* @__PURE__ */ messageDesc(file_google_protobuf_struct, 2);
var NullValue;
(function(NullValue2) {
  NullValue2[NullValue2["NULL_VALUE"] = 0] = "NULL_VALUE";
})(NullValue || (NullValue = {}));

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/wkt/json.js
var timestampMsMin = /* @__PURE__ */ Date.parse("0001-01-01T00:00:00Z");
var timestampMsMax = /* @__PURE__ */ Date.parse("9999-12-31T23:59:59Z");
var durationSecondsMin = -315576e6;
var durationSecondsMax = 315576e6;

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/reflect-check.js
function checkField(field, value) {
  const check = field.fieldKind == "list" ? isReflectList(value, field) : field.fieldKind == "map" ? isReflectMap(value, field) : checkSingular(field, value);
  if (check === true) {
    return void 0;
  }
  let reason;
  switch (field.fieldKind) {
    case "list":
      reason = `expected ${formatReflectList(field)}, got ${formatVal(value)}`;
      break;
    case "map":
      reason = `expected ${formatReflectMap(field)}, got ${formatVal(value)}`;
      break;
    default: {
      reason = reasonSingular(field, value, check);
    }
  }
  return new FieldError(field, reason);
}
function checkListItem(field, index, value) {
  const check = checkSingular(field, value);
  if (check !== true) {
    return new FieldError(field, `list item #${index + 1}: ${reasonSingular(field, value, check)}`);
  }
  return void 0;
}
function checkMapEntry(field, key, value) {
  const checkKey = checkScalarValue(field.mapKey)(key);
  if (checkKey !== true) {
    return new FieldError(field, `invalid map key: ${reasonSingular({ scalar: field.mapKey }, key, checkKey)}`);
  }
  const checkVal = checkSingular(field, value);
  if (checkVal !== true) {
    return new FieldError(field, `map entry ${formatVal(key)}: ${reasonSingular(field, value, checkVal)}`);
  }
  return void 0;
}
function checkSingular(field, value) {
  if (field.scalar !== void 0) {
    return checkScalarValue(field.scalar)(value);
  }
  if (field.enum !== void 0) {
    if (field.enum.open) {
      return checkScalarValue(ScalarType.INT32)(value);
    }
    return field.enum.values.some((v) => v.number === value);
  }
  return isReflectMessage(value, field.message);
}
function checkScalarValue(scalar) {
  switch (scalar) {
    case ScalarType.DOUBLE:
      return (value) => typeof value == "number";
    case ScalarType.FLOAT:
      return (value) => {
        if (typeof value != "number") {
          return false;
        }
        if (!Number.isFinite(Math.fround(value)) && Number.isFinite(value)) {
          return `${value.toFixed()} out of range`;
        }
        return true;
      };
    case ScalarType.INT32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32:
      return (value) => {
        if (typeof value !== "number" || !Number.isInteger(value)) {
          return false;
        }
        if (value > INT32_MAX || value < INT32_MIN) {
          return `${value.toFixed()} out of range`;
        }
        return true;
      };
    case ScalarType.FIXED32:
    case ScalarType.UINT32:
      return (value) => {
        if (typeof value !== "number" || !Number.isInteger(value)) {
          return false;
        }
        if (value > UINT32_MAX || value < 0) {
          return `${value.toFixed()} out of range`;
        }
        return true;
      };
    case ScalarType.BOOL:
      return (value) => typeof value == "boolean";
    case ScalarType.STRING:
      return (value) => {
        if (typeof value != "string") {
          return false;
        }
        return getTextEncoding().checkUtf8(value) || "invalid UTF8";
      };
    case ScalarType.BYTES:
      return (value) => value instanceof Uint8Array;
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      return (value) => {
        if (typeof value == "bigint" || typeof value == "number" || typeof value == "string" && value.length > 0) {
          try {
            protoInt64.parse(value);
            return true;
          } catch (_) {
            return `${value} out of range`;
          }
        }
        return false;
      };
    case ScalarType.FIXED64:
    case ScalarType.UINT64:
      return (value) => {
        if (typeof value == "bigint" || typeof value == "number" || typeof value == "string" && value.length > 0) {
          try {
            protoInt64.uParse(value);
            return true;
          } catch (_) {
            return `${value} out of range`;
          }
        }
        return false;
      };
  }
}
function reasonSingular(field, val, details) {
  details = typeof details == "string" ? `: ${details}` : `, got ${formatVal(val)}`;
  if (field.scalar !== void 0) {
    return `expected ${scalarTypeDescription(field.scalar)}` + details;
  }
  if (field.enum !== void 0) {
    return `expected ${field.enum.toString()}` + details;
  }
  return `expected ${formatReflectMessage(field.message)}` + details;
}
function formatVal(val) {
  switch (typeof val) {
    case "object":
      if (val === null) {
        return "null";
      }
      if (val instanceof Uint8Array) {
        return `Uint8Array(${val.length})`;
      }
      if (Array.isArray(val)) {
        return `Array(${val.length})`;
      }
      if (isReflectList(val)) {
        return formatReflectList(val.field());
      }
      if (isReflectMap(val)) {
        return formatReflectMap(val.field());
      }
      if (isReflectMessage(val)) {
        return formatReflectMessage(val.desc);
      }
      if (isMessage(val)) {
        return `message ${val.$typeName}`;
      }
      return "object";
    case "string":
      return val.length > 30 ? "string" : `"${val.split('"').join('\\"')}"`;
    case "boolean":
      return String(val);
    case "number":
      return String(val);
    case "bigint":
      return String(val) + "n";
    default:
      return typeof val;
  }
}
function formatReflectMessage(desc) {
  return `ReflectMessage (${desc.typeName})`;
}
function formatReflectList(field) {
  switch (field.listKind) {
    case "message":
      return `ReflectList (${field.message.toString()})`;
    case "enum":
      return `ReflectList (${field.enum.toString()})`;
    case "scalar":
      return `ReflectList (${ScalarType[field.scalar]})`;
  }
}
function formatReflectMap(field) {
  switch (field.mapKind) {
    case "message":
      return `ReflectMap (${ScalarType[field.mapKey]}, ${field.message.toString()})`;
    case "enum":
      return `ReflectMap (${ScalarType[field.mapKey]}, ${field.enum.toString()})`;
    case "scalar":
      return `ReflectMap (${ScalarType[field.mapKey]}, ${ScalarType[field.scalar]})`;
  }
}
function scalarTypeDescription(scalar) {
  switch (scalar) {
    case ScalarType.STRING:
      return "string";
    case ScalarType.BOOL:
      return "boolean";
    case ScalarType.INT64:
    case ScalarType.SINT64:
    case ScalarType.SFIXED64:
      return "bigint (int64)";
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
      return "bigint (uint64)";
    case ScalarType.BYTES:
      return "Uint8Array";
    case ScalarType.DOUBLE:
      return "number (float64)";
    case ScalarType.FLOAT:
      return "number (float32)";
    case ScalarType.FIXED32:
    case ScalarType.UINT32:
      return "number (uint32)";
    case ScalarType.INT32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32:
      return "number (int32)";
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/reflect/reflect.js
function reflect(messageDesc2, message, check = true) {
  return new ReflectMessageImpl(messageDesc2, message, check);
}
var messageSortedFields = /* @__PURE__ */ new WeakMap();
var ReflectMessageImpl = class {
  get sortedFields() {
    const cached2 = messageSortedFields.get(this.desc);
    if (cached2) {
      return cached2;
    }
    const sortedFields = this.desc.fields.concat().sort((a, b) => a.number - b.number);
    messageSortedFields.set(this.desc, sortedFields);
    return sortedFields;
  }
  constructor(messageDesc2, message, check = true) {
    this.lists = /* @__PURE__ */ new Map();
    this.maps = /* @__PURE__ */ new Map();
    this.check = check;
    this.desc = messageDesc2;
    this.message = this[unsafeLocal] = message !== null && message !== void 0 ? message : create(messageDesc2);
    this.fields = messageDesc2.fields;
    this.oneofs = messageDesc2.oneofs;
    this.members = messageDesc2.members;
  }
  findNumber(number3) {
    if (!this._fieldsByNumber) {
      this._fieldsByNumber = new Map(this.desc.fields.map((f) => [f.number, f]));
    }
    return this._fieldsByNumber.get(number3);
  }
  oneofCase(oneof) {
    assertOwn(this.message, oneof);
    return unsafeOneofCase(this.message, oneof);
  }
  isSet(field) {
    assertOwn(this.message, field);
    return unsafeIsSet(this.message, field);
  }
  clear(field) {
    assertOwn(this.message, field);
    unsafeClear(this.message, field);
  }
  get(field) {
    assertOwn(this.message, field);
    const value = unsafeGet(this.message, field);
    switch (field.fieldKind) {
      case "list":
        let list = this.lists.get(field);
        if (!list || list[unsafeLocal] !== value) {
          this.lists.set(
            field,
            // biome-ignore lint/suspicious/noAssignInExpressions: no
            list = new ReflectListImpl(field, value, this.check)
          );
        }
        return list;
      case "map":
        let map = this.maps.get(field);
        if (!map || map[unsafeLocal] !== value) {
          this.maps.set(
            field,
            // biome-ignore lint/suspicious/noAssignInExpressions: no
            map = new ReflectMapImpl(field, value, this.check)
          );
        }
        return map;
      case "message":
        return messageToReflect(field, value, this.check);
      case "scalar":
        return value === void 0 ? scalarZeroValue(field.scalar, false) : longToReflect(field, value);
      case "enum":
        return value !== null && value !== void 0 ? value : field.enum.values[0].number;
    }
  }
  set(field, value) {
    assertOwn(this.message, field);
    if (this.check) {
      const err = checkField(field, value);
      if (err) {
        throw err;
      }
    }
    let local;
    if (field.fieldKind == "message") {
      local = messageToLocal(field, value);
    } else if (isReflectMap(value) || isReflectList(value)) {
      local = value[unsafeLocal];
    } else {
      local = longToLocal(field, value);
    }
    unsafeSet(this.message, field, local);
  }
  getUnknown() {
    return this.message.$unknown;
  }
  setUnknown(value) {
    this.message.$unknown = value;
  }
};
function assertOwn(owner, member) {
  if (member.parent.typeName !== owner.$typeName) {
    throw new FieldError(member, `cannot use ${member.toString()} with message ${owner.$typeName}`, "ForeignFieldError");
  }
}
var ReflectListImpl = class {
  field() {
    return this._field;
  }
  get size() {
    return this._arr.length;
  }
  constructor(field, unsafeInput, check) {
    this._field = field;
    this._arr = this[unsafeLocal] = unsafeInput;
    this.check = check;
  }
  get(index) {
    const item = this._arr[index];
    return item === void 0 ? void 0 : listItemToReflect(this._field, item, this.check);
  }
  set(index, item) {
    if (index < 0 || index >= this._arr.length) {
      throw new FieldError(this._field, `list item #${index + 1}: out of range`);
    }
    if (this.check) {
      const err = checkListItem(this._field, index, item);
      if (err) {
        throw err;
      }
    }
    this._arr[index] = listItemToLocal(this._field, item);
  }
  add(item) {
    if (this.check) {
      const err = checkListItem(this._field, this._arr.length, item);
      if (err) {
        throw err;
      }
    }
    this._arr.push(listItemToLocal(this._field, item));
    return void 0;
  }
  clear() {
    this._arr.splice(0, this._arr.length);
  }
  [Symbol.iterator]() {
    return this.values();
  }
  keys() {
    return this._arr.keys();
  }
  *values() {
    for (const item of this._arr) {
      yield listItemToReflect(this._field, item, this.check);
    }
  }
  *entries() {
    for (let i = 0; i < this._arr.length; i++) {
      yield [i, listItemToReflect(this._field, this._arr[i], this.check)];
    }
  }
};
var ReflectMapImpl = class {
  constructor(field, unsafeInput, check = true) {
    this.obj = this[unsafeLocal] = unsafeInput !== null && unsafeInput !== void 0 ? unsafeInput : {};
    this.check = check;
    this._field = field;
  }
  field() {
    return this._field;
  }
  set(key, value) {
    if (this.check) {
      const err = checkMapEntry(this._field, key, value);
      if (err) {
        throw err;
      }
    }
    setOwn(this.obj, mapKeyToLocal(key), mapValueToLocal(this._field, value));
    return this;
  }
  delete(key) {
    const k = mapKeyToLocal(key);
    const has = Object.prototype.hasOwnProperty.call(this.obj, k);
    if (has) {
      delete this.obj[k];
    }
    return has;
  }
  clear() {
    for (const key of Object.keys(this.obj)) {
      delete this.obj[key];
    }
  }
  get(key) {
    let val = getOwn(this.obj, mapKeyToLocal(key));
    if (val !== void 0) {
      val = mapValueToReflect(this._field, val, this.check);
    }
    return val;
  }
  has(key) {
    return Object.prototype.hasOwnProperty.call(this.obj, mapKeyToLocal(key));
  }
  *keys() {
    for (const objKey of Object.keys(this.obj)) {
      yield mapKeyToReflect(objKey, this._field.mapKey);
    }
  }
  *entries() {
    for (const objEntry of Object.entries(this.obj)) {
      yield [
        mapKeyToReflect(objEntry[0], this._field.mapKey),
        mapValueToReflect(this._field, objEntry[1], this.check)
      ];
    }
  }
  [Symbol.iterator]() {
    return this.entries();
  }
  get size() {
    return Object.keys(this.obj).length;
  }
  *values() {
    for (const val of Object.values(this.obj)) {
      yield mapValueToReflect(this._field, val, this.check);
    }
  }
  forEach(callbackfn, thisArg) {
    for (const mapEntry of this.entries()) {
      callbackfn.call(thisArg, mapEntry[1], mapEntry[0], this);
    }
  }
};
function messageToLocal(field, value) {
  if (!isReflectMessage(value)) {
    return value;
  }
  if (isWrapper(value.message) && !field.oneof && field.fieldKind == "message") {
    return value.message.value;
  }
  if (value.desc.typeName == "google.protobuf.Struct" && field.parent.typeName != "google.protobuf.Value") {
    return wktStructToLocal(value.message);
  }
  return value.message;
}
function messageToReflect(field, value, check) {
  if (value !== void 0) {
    if (isWrapperDesc(field.message) && !field.oneof && field.fieldKind == "message") {
      value = {
        $typeName: field.message.typeName,
        value: longToReflect(field.message.fields[0], value)
      };
    } else if (field.message.typeName == "google.protobuf.Struct" && field.parent.typeName != "google.protobuf.Value" && isObject2(value)) {
      value = wktStructToReflect(value);
    }
  }
  return new ReflectMessageImpl(field.message, value, check);
}
function listItemToLocal(field, value) {
  if (field.listKind == "message") {
    return messageToLocal(field, value);
  }
  return longToLocal(field, value);
}
function listItemToReflect(field, value, check) {
  if (field.listKind == "message") {
    return messageToReflect(field, value, check);
  }
  return longToReflect(field, value);
}
function mapValueToLocal(field, value) {
  if (field.mapKind == "message") {
    return messageToLocal(field, value);
  }
  return longToLocal(field, value);
}
function mapValueToReflect(field, value, check) {
  if (field.mapKind == "message") {
    return messageToReflect(field, value, check);
  }
  return value;
}
function mapKeyToLocal(key) {
  return typeof key == "string" || typeof key == "number" ? key : String(key);
}
function mapKeyToReflect(key, type) {
  switch (type) {
    case ScalarType.STRING:
      return key;
    case ScalarType.INT32:
    case ScalarType.FIXED32:
    case ScalarType.UINT32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32: {
      const n = Number.parseInt(key);
      if (Number.isFinite(n)) {
        return n;
      }
      break;
    }
    case ScalarType.BOOL:
      switch (key) {
        case "true":
          return true;
        case "false":
          return false;
      }
      break;
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
      try {
        return protoInt64.uParse(key);
      } catch (_a3) {
      }
      break;
    default:
      try {
        return protoInt64.parse(key);
      } catch (_b) {
      }
      break;
  }
  return key;
}
function longToReflect(field, value) {
  switch (field.scalar) {
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      if ("longAsString" in field && field.longAsString && typeof value == "string") {
        value = protoInt64.parse(value);
      }
      break;
    case ScalarType.FIXED64:
    case ScalarType.UINT64:
      if ("longAsString" in field && field.longAsString && typeof value == "string") {
        value = protoInt64.uParse(value);
      }
      break;
  }
  return value;
}
function longToLocal(field, value) {
  switch (field.scalar) {
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      if ("longAsString" in field && field.longAsString) {
        value = String(value);
      } else if (typeof value == "string" || typeof value == "number") {
        value = protoInt64.parse(value);
      }
      break;
    case ScalarType.FIXED64:
    case ScalarType.UINT64:
      if ("longAsString" in field && field.longAsString) {
        value = String(value);
      } else if (typeof value == "string" || typeof value == "number") {
        value = protoInt64.uParse(value);
      }
      break;
  }
  return value;
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/extensions.js
function getExtension(message, extension, options) {
  assertExtendee(extension, message);
  const ufs = filterUnknownFields(message.$unknown, extension);
  const [container, field, get] = createExtensionContainer(extension);
  const ctx = makeReadContext(options);
  for (const uf of ufs) {
    readField(container, new BinaryReader(uf.data), field, uf.wireType, ctx);
  }
  return get();
}
function setExtension(message, extension, value) {
  var _a3;
  assertExtendee(extension, message);
  const ufs = ((_a3 = message.$unknown) !== null && _a3 !== void 0 ? _a3 : []).filter((uf) => uf.no !== extension.number);
  const [container, field] = createExtensionContainer(extension, value);
  const writer = new BinaryWriter();
  writeField(writer, { writeUnknownFields: true }, container, field);
  const reader = new BinaryReader(writer.finish());
  while (reader.pos < reader.len) {
    const [no, wireType] = reader.tag();
    const data = reader.skip(wireType, no);
    ufs.push({ no, wireType, data });
  }
  message.$unknown = ufs;
}
function filterUnknownFields(unknownFields, extension) {
  if (unknownFields === void 0)
    return [];
  if (extension.fieldKind === "enum" || extension.fieldKind === "scalar") {
    for (let i = unknownFields.length - 1; i >= 0; --i) {
      if (unknownFields[i].no == extension.number) {
        return [unknownFields[i]];
      }
    }
    return [];
  }
  return unknownFields.filter((uf) => uf.no === extension.number);
}
function createExtensionContainer(extension, value) {
  const localName = extension.typeName;
  const field = Object.assign(Object.assign({}, extension), { kind: "field", parent: extension.extendee, localName });
  const desc = Object.assign(Object.assign({}, extension.extendee), { fields: [field], members: [field], oneofs: [] });
  const container = create(desc, value !== void 0 ? { [localName]: value } : void 0);
  return [
    reflect(desc, container),
    field,
    () => {
      const value2 = container[localName];
      if (value2 === void 0) {
        const desc2 = extension.message;
        if (isWrapperDesc(desc2)) {
          return scalarZeroValue(desc2.fields[0].scalar, desc2.fields[0].longAsString);
        }
        return create(desc2);
      }
      return value2;
    }
  ];
}
function assertExtendee(extension, message) {
  if (extension.extendee.typeName != message.$typeName) {
    throw new Error(`extension ${extension.typeName} can only be applied to message ${extension.extendee.typeName}`);
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/to-json.js
var LEGACY_REQUIRED3 = 3;
var IMPLICIT5 = 2;
var jsonWriteDefaults = {
  alwaysEmitImplicit: false,
  enumAsInteger: false,
  useProtoFieldName: false
};
function makeWriteOptions2(options) {
  return options ? Object.assign(Object.assign({}, jsonWriteDefaults), options) : jsonWriteDefaults;
}
function toJson(schema, message, options) {
  return compiledWriter2(schema)(makeWriteOptions2(options), message);
}
function toJsonString(schema, message, options) {
  var _a3;
  const jsonValue = toJson(schema, message, options);
  return JSON.stringify(jsonValue, null, (_a3 = options === null || options === void 0 ? void 0 : options.prettySpaces) !== null && _a3 !== void 0 ? _a3 : 0);
}
var compiledWriters2 = /* @__PURE__ */ new WeakMap();
function compiledWriter2(desc) {
  let compiled = compiledWriters2.get(desc);
  if (compiled === void 0) {
    compiled = compileMessage3(desc);
  }
  return compiled;
}
function compileMessage3(desc) {
  const typeName = desc.typeName;
  const writeWkt = compileWkt(desc);
  if (writeWkt !== void 0) {
    const foreignField2 = desc.fields[0];
    const compiledWriter4 = (opts, message) => {
      if (message.$typeName !== typeName && foreignField2 !== void 0) {
        throw new FieldError(foreignField2, `cannot use ${foreignField2} with message ${message.$typeName}`, "ForeignFieldError");
      }
      return writeWkt(opts, message);
    };
    compiledWriters2.set(desc, compiledWriter4);
    return compiledWriter4;
  }
  const sortedFields = desc.fields.concat().sort((a, b) => a.number - b.number);
  const foreignField = sortedFields[0];
  const fieldWriters = [];
  const compiledWriter3 = (opts, message) => {
    if (message.$typeName !== typeName && foreignField !== void 0) {
      throw new FieldError(foreignField, `cannot use ${foreignField} with message ${message.$typeName}`, "ForeignFieldError");
    }
    const json2 = {};
    for (let i = 0; i < fieldWriters.length; i++) {
      fieldWriters[i](opts, message, json2);
    }
    if (opts.registry) {
      writeExtensions(json2, opts, opts.registry, message, desc);
    }
    return json2;
  };
  compiledWriters2.set(desc, compiledWriter3);
  for (const field of sortedFields) {
    const writeField2 = compileField2(field);
    fieldWriters.push(field.jsonName === "__proto__" || field.name === "__proto__" ? writeOwnKeys(writeField2) : writeField2);
  }
  return compiledWriter3;
}
function writeOwnKeys(writeField2) {
  return (opts, message, json2) => {
    const tmp = /* @__PURE__ */ Object.create(null);
    writeField2(opts, message, tmp);
    for (const key of Object.keys(tmp)) {
      setOwn(json2, key, tmp[key]);
    }
  };
}
function compileWkt(desc) {
  if (!desc.typeName.startsWith("google.protobuf.")) {
    return void 0;
  }
  switch (desc.typeName) {
    case "google.protobuf.Any":
      return (opts, message) => anyToJson(message, opts);
    case "google.protobuf.Timestamp":
      return (opts, message) => timestampToJson(message);
    case "google.protobuf.Duration":
      return (opts, message) => durationToJson(message);
    case "google.protobuf.FieldMask":
      return (opts, message) => fieldMaskToJson(message);
    case "google.protobuf.Struct":
      return (opts, message) => structToJson(message);
    case "google.protobuf.Value":
      return (opts, message) => valueToJson(message);
    case "google.protobuf.ListValue":
      return (opts, message) => listValueToJson(message);
    default:
      if (isWrapperDesc(desc)) {
        const valueField = desc.fields[0];
        const localName = valueField.localName;
        const zero = scalarZeroValue(valueField.scalar, false);
        const writeScalar = compileScalarValue2(valueField);
        return (opts, message) => {
          const value = message[localName];
          return writeScalar(opts, value === void 0 ? zero : value);
        };
      }
      return void 0;
  }
}
function compileField2(field) {
  switch (field.fieldKind) {
    case "scalar":
    case "enum":
    case "message":
      return compileSingularField2(field);
    case "list":
    case "map": {
      const writeValue = field.fieldKind == "list" ? compileListValue(field) : compileMapValue(field);
      const protoName = field.name;
      const jsonKey = field.jsonName;
      const localName = field.localName;
      return (opts, message, json2) => {
        const value = writeValue(opts, message[localName]);
        if (value !== void 0) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = value;
        }
      };
    }
  }
}
function compileSingularField2(field) {
  const writeValue = compileSingularValue2(field);
  const protoName = field.name;
  const jsonKey = field.jsonName;
  const localName = field.localName;
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (opts, message, json2) => {
      const oneof = message[oneofLocalName];
      if (oneof.case === localName) {
        json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, oneof.value);
      }
    };
  }
  if (field.presence != IMPLICIT5) {
    const requiredError = field.presence == LEGACY_REQUIRED3 ? `cannot encode ${field} to JSON: required field not set` : void 0;
    return (opts, message, json2) => {
      const value = message[localName];
      if (value !== void 0 && Object.prototype.hasOwnProperty.call(message, localName)) {
        json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
      } else if (requiredError !== void 0) {
        throw new Error(requiredError);
      }
    };
  }
  if (field.fieldKind == "enum") {
    const zero = field.enum.values[0].number;
    return (opts, message, json2) => {
      const value = message[localName];
      if (value !== zero || opts.alwaysEmitImplicit) {
        json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
      }
    };
  }
  switch (field.scalar) {
    case ScalarType.BOOL:
      return (opts, message, json2) => {
        const value = message[localName];
        if (value !== false || opts.alwaysEmitImplicit) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
        }
      };
    case ScalarType.STRING:
      return (opts, message, json2) => {
        const value = message[localName];
        if (value !== "" || opts.alwaysEmitImplicit) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
        }
      };
    case ScalarType.BYTES:
      return (opts, message, json2) => {
        const value = message[localName];
        if (!(value instanceof Uint8Array) || value.byteLength > 0 || opts.alwaysEmitImplicit) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
        }
      };
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      return (opts, message, json2) => {
        const value = message[localName];
        if (!Object.is(value, 0) || opts.alwaysEmitImplicit) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
        }
      };
    default:
      return (opts, message, json2) => {
        const value = message[localName];
        if (value != 0 || opts.alwaysEmitImplicit) {
          json2[opts.useProtoFieldName ? protoName : jsonKey] = writeValue(opts, value);
        }
      };
  }
}
function compileFieldValue(field) {
  switch (field.fieldKind) {
    case "scalar":
    case "enum":
    case "message":
      return compileSingularValue2(field);
    case "list":
      return compileListValue(field);
    case "map":
      return compileMapValue(field);
  }
}
function compileSingularValue2(field) {
  switch (field.fieldKind) {
    case "scalar":
      return compileScalarValue2(field);
    case "enum":
      return compileEnumValue(field);
    case "message":
      return compileMessageValue(field);
  }
}
function compileMessageValue(field) {
  const { toMessage } = localMessageMapper(field);
  const writeMessage = compiledWriter2(field.message);
  return (opts, value) => writeMessage(opts, toMessage(value));
}
function compileListValue(field) {
  const writeItem = compileListItemValue(field);
  return (opts, value) => {
    const items2 = value;
    if (items2.length == 0 && !opts.alwaysEmitImplicit) {
      return void 0;
    }
    const jsonArray = [];
    for (let i = 0; i < items2.length; i++) {
      jsonArray.push(writeItem(opts, items2[i]));
    }
    return jsonArray;
  };
}
function compileListItemValue(field) {
  switch (field.listKind) {
    case "scalar":
      return compileScalarValue2(field);
    case "enum":
      return compileEnumValue(field);
    case "message":
      return compileMessageValue(field);
  }
}
function compileMapValue(field) {
  const writeMapValue = compileMapEntryValue(field);
  return (opts, value) => {
    const record2 = value;
    const keys = Object.keys(record2);
    if (keys.length == 0 && !opts.alwaysEmitImplicit) {
      return void 0;
    }
    const jsonObject = {};
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      setOwn(jsonObject, key, writeMapValue(opts, record2[key]));
    }
    return jsonObject;
  };
}
function compileMapEntryValue(field) {
  switch (field.mapKind) {
    case "scalar":
      return compileScalarValue2(field);
    case "enum":
      return compileEnumValue(field);
    case "message":
      return compileMessageValue(field);
  }
}
function compileEnumValue(field) {
  const desc = field.enum;
  if (desc.typeName == "google.protobuf.NullValue") {
    return (opts, value) => {
      if (typeof value != "number") {
        throw errorEnumValue(desc, value);
      }
      return null;
    };
  }
  return (opts, value) => {
    var _a3, _b;
    if (typeof value != "number") {
      throw errorEnumValue(desc, value);
    }
    if (opts.enumAsInteger) {
      return value;
    }
    return (_b = (_a3 = desc.value[value]) === null || _a3 === void 0 ? void 0 : _a3.jsonName) !== null && _b !== void 0 ? _b : value;
  };
}
function errorEnumValue(desc, value) {
  return new Error(`cannot encode ${desc} to JSON: expected number, got ${formatVal(value)}`);
}
function compileScalarValue2(field) {
  switch (field.scalar) {
    // int32, fixed32, uint32: JSON value will be a decimal number. Either numbers or strings are accepted.
    case ScalarType.INT32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32:
    case ScalarType.FIXED32:
    case ScalarType.UINT32:
      return (opts, value) => {
        if (typeof value != "number") {
          throw errorScalarValue(field, value);
        }
        return value;
      };
    // float, double: JSON value will be a number or one of the special string values "NaN", "Infinity", and "-Infinity".
    // Either numbers or strings are accepted. Exponent notation is also accepted.
    case ScalarType.FLOAT:
    case ScalarType.DOUBLE:
      return (opts, value) => {
        if (typeof value != "number") {
          throw errorScalarValue(field, value);
        }
        if (Number.isNaN(value))
          return "NaN";
        if (value === Number.POSITIVE_INFINITY)
          return "Infinity";
        if (value === Number.NEGATIVE_INFINITY)
          return "-Infinity";
        return value;
      };
    // string:
    case ScalarType.STRING:
      return (opts, value) => {
        if (typeof value != "string") {
          throw errorScalarValue(field, value);
        }
        return value;
      };
    // bool:
    case ScalarType.BOOL:
      return (opts, value) => {
        if (typeof value != "boolean") {
          throw errorScalarValue(field, value);
        }
        return value;
      };
    // JSON value will be a decimal string. Either numbers or strings are accepted.
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      return (opts, value) => {
        if (typeof value == "bigint" || typeof value == "string" || typeof value == "number" && Number.isInteger(value)) {
          return value.toString();
        }
        throw errorScalarValue(field, value);
      };
    // bytes: JSON value will be the data encoded as a string using standard base64 encoding with paddings.
    // Either standard or URL-safe base64 encoding with/without paddings are accepted.
    case ScalarType.BYTES:
      return (opts, value) => {
        if (value instanceof Uint8Array) {
          return base64Encode(value);
        }
        throw errorScalarValue(field, value);
      };
  }
}
function errorScalarValue(field, value) {
  var _a3;
  return new Error(`cannot encode ${field} to JSON: ${(_a3 = checkField(field, value)) === null || _a3 === void 0 ? void 0 : _a3.message}`);
}
function writeExtensions(json2, opts, registry2, message, desc) {
  const unknown2 = message.$unknown;
  if (unknown2 === void 0) {
    return;
  }
  const tagSeen = /* @__PURE__ */ new Set();
  for (let i = 0; i < unknown2.length; i++) {
    const { no } = unknown2[i];
    if (!tagSeen.has(no)) {
      tagSeen.add(no);
      const extension = registry2.getExtensionFor(desc, no);
      if (!extension) {
        continue;
      }
      const value = getExtension(message, extension);
      const [container, field] = createExtensionContainer(extension, value);
      const local = container[unsafeLocal];
      const jsonValue = compileFieldValue(field)(opts, local[field.localName]);
      if (jsonValue !== void 0) {
        json2[extension.jsonName] = jsonValue;
      }
    }
  }
}
function anyToJson(val, opts) {
  if (val.typeUrl === "") {
    return {};
  }
  const { registry: registry2 } = opts;
  let message;
  let desc;
  if (registry2) {
    message = anyUnpack(val, registry2);
    if (message) {
      desc = registry2.getMessage(message.$typeName);
    }
  }
  if (!desc || !message) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: "${val.typeUrl}" is not in the type registry`);
  }
  const json2 = hasCustomJsonRepresentation(desc) ? {
    value: compiledWriter2(desc)(opts, message)
  } : compiledWriter2(desc)(opts, message);
  json2["@type"] = val.typeUrl;
  return json2;
}
function durationToJson(val) {
  const seconds = Number(val.seconds);
  const nanos = val.nanos;
  if (seconds > durationSecondsMax || seconds < durationSecondsMin) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: value out of range`);
  }
  if (seconds > 0 && nanos < 0 || seconds < 0 && nanos > 0) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: nanos sign must match seconds sign`);
  }
  let text = val.seconds.toString();
  if (nanos !== 0) {
    let nanosStr = Math.abs(nanos).toString();
    nanosStr = "0".repeat(9 - nanosStr.length) + nanosStr;
    if (nanosStr.substring(3) === "000000") {
      nanosStr = nanosStr.substring(0, 3);
    } else if (nanosStr.substring(6) === "000") {
      nanosStr = nanosStr.substring(0, 6);
    }
    text += "." + nanosStr;
    if (nanos < 0 && seconds == 0) {
      text = "-" + text;
    }
  }
  return text + "s";
}
function fieldMaskToJson(val) {
  return val.paths.map((p) => {
    if (protoSnakeCase(protoCamelCase(p)) !== p) {
      throw new Error(`cannot encode message ${val.$typeName} to JSON: lowerCamelCase of path name "${p}" is irreversible`);
    }
    return protoCamelCase(p);
  }).join(",");
}
function structToJson(val) {
  const json2 = {};
  const keys = Object.keys(val.fields);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    setOwn(json2, key, valueToJson(val.fields[key]));
  }
  return json2;
}
function valueToJson(val) {
  switch (val.kind.case) {
    case "nullValue":
      return null;
    case "numberValue":
      if (!Number.isFinite(val.kind.value)) {
        throw new Error(`${val.$typeName} cannot be NaN or Infinity`);
      }
      return val.kind.value;
    case "boolValue":
      return val.kind.value;
    case "stringValue":
      return val.kind.value;
    case "structValue":
      return structToJson(val.kind.value);
    case "listValue":
      return listValueToJson(val.kind.value);
    default:
      throw new Error(`${val.$typeName} must have a value`);
  }
}
function listValueToJson(val) {
  return val.values.map(valueToJson);
}
function timestampToJson(val) {
  const ms = Number(val.seconds) * 1e3;
  if (ms < timestampMsMin || ms > timestampMsMax) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: must be from 0001-01-01T00:00:00Z to 9999-12-31T23:59:59Z inclusive`);
  }
  if (val.nanos < 0) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: nanos must not be negative`);
  }
  if (val.nanos > 999999999) {
    throw new Error(`cannot encode message ${val.$typeName} to JSON: nanos must not be greater than 999999999`);
  }
  let z = "Z";
  if (val.nanos > 0) {
    const nanosStr = (val.nanos + 1e9).toString().substring(1);
    if (nanosStr.substring(3) === "000000") {
      z = "." + nanosStr.substring(0, 3) + "Z";
    } else if (nanosStr.substring(6) === "000") {
      z = "." + nanosStr.substring(0, 6) + "Z";
    } else {
      z = "." + nanosStr + "Z";
    }
  }
  return new Date(ms).toISOString().replace(".000Z", z);
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/from-json.js
var IMPLICIT6 = 2;
function makeReadContext2(options) {
  return Object.assign(Object.assign({ ignoreUnknownFields: false, recursionLimit: 100 }, options), { depth: 0 });
}
function fromJsonString(schema, json2, options) {
  return fromJson(schema, parseJsonString(json2, schema.typeName), options);
}
function fromJson(schema, json2, options) {
  const message = create(schema);
  readMessage(schema, message, json2, options);
  return message;
}
function readMessage(schema, message, json2, options) {
  try {
    compiledReader2(schema)(message, json2, makeReadContext2(options));
  } catch (e) {
    if (isFieldError(e)) {
      throw new Error(`cannot decode ${e.field()} from JSON: ${e.message}`, {
        cause: e
      });
    }
    throw e;
  }
}
var compiledReaders2 = /* @__PURE__ */ new WeakMap();
function compiledReader2(desc) {
  let compiled = compiledReaders2.get(desc);
  if (compiled === void 0) {
    compiled = compileMessage4(desc);
  }
  return compiled;
}
function compileMessage4(desc) {
  const descString = String(desc);
  const readWkt = compileWkt2(desc);
  if (readWkt !== void 0) {
    const compiled2 = (message, json2, ctx) => {
      if (++ctx.depth > ctx.recursionLimit) {
        throw new Error(`cannot decode ${descString} from JSON: maximum recursion depth of ${ctx.recursionLimit} reached`);
      }
      readWkt(message, json2, ctx);
      ctx.depth--;
    };
    compiledReaders2.set(desc, compiled2);
    return compiled2;
  }
  const typeName = desc.typeName;
  const fieldsByJsonKey = /* @__PURE__ */ new Map();
  const compiled = (message, json2, ctx) => {
    var _a3;
    if (++ctx.depth > ctx.recursionLimit) {
      throw new Error(`cannot decode ${descString} from JSON: maximum recursion depth of ${ctx.recursionLimit} reached`);
    }
    if (json2 == null || Array.isArray(json2) || typeof json2 != "object") {
      throw new Error(`cannot decode ${descString} from JSON: ${formatVal(json2)}`);
    }
    const oneofSeen = /* @__PURE__ */ new Map();
    const fieldSeen = /* @__PURE__ */ new Set();
    const jsonKeys = Object.keys(json2);
    for (let i = 0; i < jsonKeys.length; i++) {
      const jsonKey = jsonKeys[i];
      const jsonValue = json2[jsonKey];
      const entry = fieldsByJsonKey.get(jsonKey);
      if (entry !== void 0) {
        const field = entry.field;
        if (fieldSeen.has(field)) {
          throw new FieldError(field, "set multiple times");
        }
        fieldSeen.add(field);
        if (entry.oneofScalarNullSkip && jsonValue === null) {
          continue;
        }
        if (entry.oneof) {
          const seen = oneofSeen.get(entry.oneof);
          if (seen !== void 0) {
            throw new FieldError(entry.oneof, `oneof set multiple times by ${seen.name} and ${field.name}`);
          }
          oneofSeen.set(entry.oneof, field);
        }
        entry.read(message, jsonValue, ctx);
      } else {
        const extension = jsonKey.startsWith("[") && jsonKey.endsWith("]") ? (_a3 = ctx.registry) === null || _a3 === void 0 ? void 0 : _a3.getExtension(jsonKey.substring(1, jsonKey.length - 1)) : void 0;
        if ((extension === null || extension === void 0 ? void 0 : extension.extendee.typeName) == typeName) {
          const [container, field, get] = createExtensionContainer(extension);
          compileFieldReader2(field)(container[unsafeLocal], jsonValue, ctx);
          setExtension(message, extension, get());
        }
        if (extension === void 0 && !ctx.ignoreUnknownFields) {
          throw new Error(`cannot decode ${descString} from JSON: key "${jsonKey}" is unknown`);
        }
      }
    }
    ctx.depth--;
  };
  compiledReaders2.set(desc, compiled);
  for (const field of desc.fields) {
    const entry = {
      read: compileFieldReader2(field),
      field,
      oneof: field.oneof,
      oneofScalarNullSkip: field.oneof !== void 0 && field.fieldKind == "scalar"
    };
    fieldsByJsonKey.set(field.name, entry).set(field.jsonName, entry);
  }
  return compiled;
}
function compileWkt2(desc) {
  if (!desc.typeName.startsWith("google.protobuf.")) {
    return void 0;
  }
  switch (desc.typeName) {
    case "google.protobuf.Any":
      return (message, json2, ctx) => anyFromJson(message, json2, ctx);
    case "google.protobuf.Timestamp":
      return (message, json2) => timestampFromJson(message, json2);
    case "google.protobuf.Duration":
      return (message, json2) => durationFromJson(message, json2);
    case "google.protobuf.FieldMask":
      return (message, json2) => fieldMaskFromJson(message, json2);
    case "google.protobuf.Struct":
      return (message, json2, ctx) => structFromJson(message, json2, ctx);
    case "google.protobuf.Value":
      return (message, json2, ctx) => valueFromJson(message, json2, ctx);
    case "google.protobuf.ListValue":
      return (message, json2, ctx) => listValueFromJson(message, json2, ctx);
    default:
      if (isWrapperDesc(desc)) {
        const valueField = desc.fields[0];
        const localName = valueField.localName;
        const scalar = valueField.scalar;
        const longAsString = valueField.longAsString;
        const readScalar = compileScalarConverter(valueField);
        return (message, json2) => {
          if (json2 === null) {
            message[localName] = scalarZeroValue(scalar, longAsString);
          } else {
            message[localName] = readScalar(json2);
          }
        };
      }
      return void 0;
  }
}
function compileFieldReader2(field) {
  switch (field.fieldKind) {
    case "scalar":
      return compileScalarFieldReader2(field);
    case "enum":
      return compileEnumFieldReader2(field);
    case "message":
      return compileMessageFieldReader2(field);
    case "list":
      return compileListFieldReader2(field);
    case "map":
      return compileMapFieldReader2(field);
  }
}
function compileScalarFieldReader2(field) {
  const readScalar = compileScalarConverter(field);
  const localName = field.localName;
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (message, json2) => {
      message[oneofLocalName] = {
        case: localName,
        value: readScalar(json2)
      };
    };
  }
  const clear = compileClear(field);
  return (message, json2) => {
    if (json2 === null) {
      clear(message);
    } else {
      message[localName] = readScalar(json2);
    }
  };
}
function compileClear(field) {
  const localName = field.localName;
  if (field.presence != IMPLICIT6) {
    return (message) => {
      delete message[localName];
    };
  }
  if (field.fieldKind == "enum") {
    const zero = field.enum.values[0].number;
    return (message) => {
      message[localName] = zero;
    };
  }
  const scalar = field.scalar;
  const longAsString = field.longAsString;
  return (message) => {
    message[localName] = scalarZeroValue(scalar, longAsString);
  };
}
function compileEnumFieldReader2(field) {
  const readEnumValue = compileEnumConverter(field.enum);
  const checkEnum = compileEnumCheck(field.enum);
  const localName = field.localName;
  const nullResets = field.enum.typeName != "google.protobuf.NullValue";
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (message, json2, ctx) => {
      if (json2 === null && nullResets) {
        const oneof = message[oneofLocalName];
        if (oneof.case === localName) {
          message[oneofLocalName] = { case: void 0 };
        }
        return;
      }
      const value = readEnumValue(json2, ctx.ignoreUnknownFields);
      if (value === tokenIgnoredUnknownEnum) {
        return;
      }
      const check = checkEnum(value);
      if (check !== true) {
        throw new FieldError(field, reasonSingular(field, value, check));
      }
      message[oneofLocalName] = { case: localName, value };
    };
  }
  const clear = compileClear(field);
  return (message, json2, ctx) => {
    if (json2 === null && nullResets) {
      clear(message);
      return;
    }
    const value = readEnumValue(json2, ctx.ignoreUnknownFields);
    if (value === tokenIgnoredUnknownEnum) {
      return;
    }
    const check = checkEnum(value);
    if (check !== true) {
      throw new FieldError(field, reasonSingular(field, value, check));
    }
    message[localName] = value;
  };
}
function compileMessageFieldReader2(field) {
  const localName = field.localName;
  const { toMessage, toLocal } = localMessageMapper(field);
  const readChild = compiledReader2(field.message);
  const nullResets = field.message.typeName != "google.protobuf.Value";
  if (field.oneof) {
    const oneofLocalName = field.oneof.localName;
    return (message, json2, ctx) => {
      const oneof = message[oneofLocalName];
      if (json2 === null && nullResets) {
        if (oneof.case === localName) {
          message[oneofLocalName] = { case: void 0 };
        }
        return;
      }
      const child = toMessage(oneof.case === localName ? oneof.value : void 0);
      readChild(child, json2, ctx);
      message[oneofLocalName] = { case: localName, value: toLocal(child) };
    };
  }
  return (message, json2, ctx) => {
    if (json2 === null && nullResets) {
      delete message[localName];
      return;
    }
    const child = toMessage(message[localName]);
    readChild(child, json2, ctx);
    message[localName] = toLocal(child);
  };
}
function compileListFieldReader2(field) {
  const localName = field.localName;
  const readItem = compileListItemReader(field);
  return (message, json2, ctx) => {
    if (json2 === null) {
      return;
    }
    if (!Array.isArray(json2)) {
      throw new FieldError(field, "expected Array, got " + formatVal(json2));
    }
    const items2 = message[localName];
    for (let i = 0; i < json2.length; i++) {
      const value = readItem(json2[i], ctx, items2.length);
      if (value !== tokenIgnoredUnknownEnum) {
        items2.push(value);
      }
    }
  };
}
function compileListItemReader(field) {
  switch (field.listKind) {
    case "scalar": {
      const parseScalar = compileScalarParse(field);
      const checkValue = checkScalarValue(field.scalar);
      const toLocal = compileScalarToLocal(field);
      return (json2, ctx, index) => {
        if (json2 === null) {
          throw new FieldError(field, "list item must not be null");
        }
        const value = parseScalar(json2);
        const check = checkValue(value);
        if (check !== true) {
          throw new FieldError(field, `list item #${index + 1}: ${reasonSingular(field, value, check)}`);
        }
        return toLocal(value);
      };
    }
    case "enum": {
      const readEnumValue = compileEnumConverter(field.enum);
      const checkEnum = compileEnumCheck(field.enum);
      const nullResets = field.enum.typeName != "google.protobuf.NullValue";
      return (json2, ctx, index) => {
        if (json2 === null && nullResets) {
          throw new FieldError(field, "list item must not be null");
        }
        const value = readEnumValue(json2, ctx.ignoreUnknownFields);
        if (value === tokenIgnoredUnknownEnum) {
          return value;
        }
        const check = checkEnum(value);
        if (check !== true) {
          throw new FieldError(field, `list item #${index + 1}: ${reasonSingular(field, value, check)}`);
        }
        return value;
      };
    }
    case "message": {
      const { toMessage, toLocal } = localMessageMapper(field);
      const readChild = compiledReader2(field.message);
      const nullResets = field.message.typeName != "google.protobuf.Value";
      return (json2, ctx) => {
        if (json2 === null && nullResets) {
          throw new FieldError(field, "list item must not be null");
        }
        const child = toMessage(void 0);
        readChild(child, json2, ctx);
        return toLocal(child);
      };
    }
  }
}
function compileMapFieldReader2(field) {
  const localName = field.localName;
  const mapKey = field.mapKey;
  const parseMapKey = compileMapKeyParse(mapKey);
  const checkMapKey = checkScalarValue(mapKey);
  let parseValue;
  let checkValue;
  let toLocalValue = (value) => value;
  let nullResets = true;
  switch (field.mapKind) {
    case "scalar": {
      parseValue = compileScalarParse(field);
      checkValue = checkScalarValue(field.scalar);
      toLocalValue = compileScalarToLocal(field);
      break;
    }
    case "enum": {
      const readEnumValue = compileEnumConverter(field.enum);
      parseValue = (json2, ctx) => readEnumValue(json2, ctx.ignoreUnknownFields);
      checkValue = compileEnumCheck(field.enum);
      nullResets = field.enum.typeName != "google.protobuf.NullValue";
      break;
    }
    case "message": {
      const { toMessage, toLocal } = localMessageMapper(field);
      const readChild = compiledReader2(field.message);
      nullResets = field.message.typeName != "google.protobuf.Value";
      parseValue = (json2, ctx) => {
        const child = toMessage(void 0);
        readChild(child, json2, ctx);
        return toLocal(child);
      };
      break;
    }
  }
  return (message, json2, ctx) => {
    if (json2 === null) {
      return;
    }
    if (typeof json2 != "object" || Array.isArray(json2)) {
      throw new FieldError(field, "expected object, got " + formatVal(json2));
    }
    const record2 = message[localName];
    const seen = /* @__PURE__ */ new Set();
    const jsonMapKeys = Object.keys(json2);
    for (let i = 0; i < jsonMapKeys.length; i++) {
      const jsonMapKey = jsonMapKeys[i];
      const jsonMapValue = json2[jsonMapKey];
      const key = parseMapKey(jsonMapKey);
      if (seen.has(key)) {
        throw new FieldError(field, `duplicate map key "${jsonMapKey}"`);
      }
      seen.add(key);
      if (jsonMapValue === null && nullResets) {
        throw new FieldError(field, "map value must not be null");
      }
      const value = parseValue(jsonMapValue, ctx);
      if (value === tokenIgnoredUnknownEnum) {
        continue;
      }
      const checkKey = checkMapKey(key);
      if (checkKey !== true) {
        throw new FieldError(field, `invalid map key: ${reasonSingular({ scalar: mapKey }, key, checkKey)}`);
      }
      if (checkValue !== void 0) {
        const check = checkValue(value);
        if (check !== true) {
          throw new FieldError(field, `map entry ${formatVal(key)}: ${reasonSingular(field, value, check)}`);
        }
      }
      setOwn(record2, key, toLocalValue(value));
    }
  };
}
var tokenIgnoredUnknownEnum = /* @__PURE__ */ Symbol();
function compileEnumConverter(desc) {
  const zero = desc.values[0].number;
  const numbers = /* @__PURE__ */ new Map();
  for (const value of desc.values) {
    numbers.set(value.jsonName, value.number);
  }
  for (const value of desc.values) {
    numbers.set(value.name, value.number);
  }
  return (json2, ignoreUnknownFields) => {
    if (json2 === null) {
      return zero;
    }
    switch (typeof json2) {
      case "number":
        if (Number.isInteger(json2)) {
          return json2;
        }
        break;
      case "string": {
        const number3 = numbers.get(json2);
        if (number3 !== void 0) {
          return number3;
        }
        if (ignoreUnknownFields) {
          return tokenIgnoredUnknownEnum;
        }
        break;
      }
    }
    throw new Error(`cannot decode ${desc} from JSON: ${formatVal(json2)}`);
  };
}
function compileEnumCheck(desc) {
  if (desc.open) {
    return checkScalarValue(ScalarType.INT32);
  }
  const values = desc.values;
  return (value) => values.some((v) => v.number === value);
}
function compileScalarConverter(field) {
  const parseScalar = compileScalarParse(field);
  const checkValue = checkScalarValue(field.scalar);
  const toLocal = compileScalarToLocal(field);
  return (json2) => {
    const value = parseScalar(json2);
    const check = checkValue(value);
    if (check !== true) {
      throw new FieldError(field, reasonSingular(field, value, check));
    }
    return toLocal(value);
  };
}
function compileScalarParse(field) {
  switch (field.scalar) {
    // float, double: JSON value will be a number or one of the special string values "NaN", "Infinity", and "-Infinity".
    // Either numbers or strings are accepted. Exponent notation is also accepted.
    case ScalarType.DOUBLE:
    case ScalarType.FLOAT:
      return (json2) => {
        if (json2 === "NaN")
          return NaN;
        if (json2 === "Infinity")
          return Number.POSITIVE_INFINITY;
        if (json2 === "-Infinity")
          return Number.NEGATIVE_INFINITY;
        if (typeof json2 == "number") {
          if (Number.isNaN(json2)) {
            throw new FieldError(field, "unexpected NaN number");
          }
          if (!Number.isFinite(json2)) {
            throw new FieldError(field, "unexpected infinite number");
          }
          return json2;
        }
        if (typeof json2 == "string") {
          if (json2 === "") {
            return json2;
          }
          if (json2.trim().length !== json2.length) {
            return json2;
          }
          const float = Number(json2);
          if (!Number.isFinite(float)) {
            return json2;
          }
          return float;
        }
        return json2;
      };
    // int32, fixed32, uint32: JSON value will be a decimal number. Either numbers or strings are accepted.
    case ScalarType.INT32:
    case ScalarType.FIXED32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32:
    case ScalarType.UINT32:
      return int32FromJson;
    // bytes: JSON value will be the data encoded as a string using standard base64 encoding with paddings.
    // Either standard or URL-safe base64 encoding with/without paddings are accepted.
    case ScalarType.BYTES:
      return (json2) => {
        if (typeof json2 == "string") {
          if (json2 === "") {
            return new Uint8Array(0);
          }
          try {
            return base64Decode(json2);
          } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            throw new FieldError(field, message);
          }
        }
        return json2;
      };
    // int64, sfixed64, sint64, fixed64, uint64: The validation step accepts
    // string and number. string, bool: no conversion.
    default:
      return (json2) => json2;
  }
}
function compileScalarToLocal(field) {
  const longAsString = field.fieldKind !== "map" && field.longAsString;
  switch (field.scalar) {
    case ScalarType.INT64:
    case ScalarType.SFIXED64:
    case ScalarType.SINT64:
      if (longAsString) {
        return (value) => String(value);
      }
      return (value) => typeof value == "string" || typeof value == "number" ? protoInt64.parse(value) : value;
    case ScalarType.FIXED64:
    case ScalarType.UINT64:
      if (longAsString) {
        return (value) => String(value);
      }
      return (value) => typeof value == "string" || typeof value == "number" ? protoInt64.uParse(value) : value;
    default:
      return (value) => value;
  }
}
function compileMapKeyParse(type) {
  switch (type) {
    case ScalarType.BOOL:
      return (jsonString) => {
        switch (jsonString) {
          case "true":
            return true;
          case "false":
            return false;
        }
        return jsonString;
      };
    case ScalarType.INT32:
    case ScalarType.FIXED32:
    case ScalarType.UINT32:
    case ScalarType.SFIXED32:
    case ScalarType.SINT32:
      return int32FromJson;
    case ScalarType.INT64:
    case ScalarType.SINT64:
    case ScalarType.SFIXED64:
    case ScalarType.UINT64:
    case ScalarType.FIXED64:
      return (jsonString) => /^-?0+$/.test(jsonString) ? "0" : jsonString.replace(/^(-?)0+(?=\d)/, "$1");
    default:
      return (jsonString) => jsonString;
  }
}
function int32FromJson(json2) {
  if (typeof json2 == "string") {
    if (json2 === "") {
      return json2;
    }
    if (json2.trim().length !== json2.length) {
      return json2;
    }
    const num = Number(json2);
    if (Number.isNaN(num)) {
      return json2;
    }
    return num;
  }
  return json2;
}
function parseJsonString(jsonString, typeName) {
  let json2;
  try {
    json2 = JSON.parse(jsonString);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(
      `cannot decode message ${typeName} from JSON: ${message}`,
      // @ts-expect-error we use the ES2022 error CTOR option "cause" for better stack traces
      { cause: e }
    );
  }
  checkDuplicateKeys(jsonString, typeName);
  return json2;
}
function checkDuplicateKeys(jsonString, typeName) {
  const stack = [];
  let expectKey = false;
  let i = 0;
  while (i < jsonString.length) {
    switch (jsonString[i]) {
      case "{":
        stack.push(/* @__PURE__ */ new Set());
        expectKey = true;
        i++;
        break;
      case "[":
        stack.push(null);
        expectKey = false;
        i++;
        break;
      case "}":
      case "]":
        stack.pop();
        expectKey = false;
        i++;
        break;
      case ",":
        expectKey = stack[stack.length - 1] != null;
        i++;
        break;
      case ":":
        expectKey = false;
        i++;
        break;
      case '"': {
        const open4 = i++;
        let escaped = false;
        while (i < jsonString.length) {
          if (jsonString[i] == "\\") {
            escaped = true;
            i += 2;
            continue;
          }
          if (jsonString[i] == '"') {
            break;
          }
          i++;
        }
        const close = i++;
        const seen = stack[stack.length - 1];
        if (expectKey && seen) {
          const name = escaped ? JSON.parse(jsonString.substring(open4, close + 1)) : jsonString.substring(open4 + 1, close);
          if (seen.has(name)) {
            throw new Error(`cannot decode message ${typeName} from JSON: duplicate object key "${name}"`);
          }
          seen.add(name);
        }
        expectKey = false;
        break;
      }
      default:
        i++;
        break;
    }
  }
}
function anyFromJson(any, json2, ctx) {
  var _a3;
  if (json2 === null || Array.isArray(json2) || typeof json2 != "object") {
    throw new Error(`cannot decode message ${any.$typeName} from JSON: expected object but got ${formatVal(json2)}`);
  }
  if (Object.keys(json2).length == 0) {
    return;
  }
  const typeUrl = json2["@type"];
  if (typeof typeUrl != "string" || typeUrl == "") {
    throw new Error(`cannot decode message ${any.$typeName} from JSON: "@type" is empty`);
  }
  const typeName = typeUrl.includes("/") ? typeUrl.substring(typeUrl.lastIndexOf("/") + 1) : typeUrl;
  if (!typeName.length) {
    throw new Error(`cannot decode message ${any.$typeName} from JSON: "@type" is invalid`);
  }
  const desc = (_a3 = ctx.registry) === null || _a3 === void 0 ? void 0 : _a3.getMessage(typeName);
  if (!desc) {
    throw new Error(`cannot decode message ${any.$typeName} from JSON: ${typeUrl} is not in the type registry`);
  }
  const message = create(desc);
  if (hasCustomJsonRepresentation(desc) && Object.prototype.hasOwnProperty.call(json2, "value")) {
    compiledReader2(desc)(message, json2.value, ctx);
  } else {
    const copy = {};
    for (const key of Object.keys(json2)) {
      if (key !== "@type") {
        setOwn(copy, key, json2[key]);
      }
    }
    compiledReader2(desc)(message, copy, ctx);
  }
  anyPack(desc, message, any);
}
function timestampFromJson(timestamp, json2) {
  if (typeof json2 !== "string") {
    throw new Error(`cannot decode message ${timestamp.$typeName} from JSON: ${formatVal(json2)}`);
  }
  const matches = json2.match(/^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.([0-9]{1,9}))?(?:Z|([+-][0-9][0-9]:[0-9][0-9]))$/);
  if (!matches) {
    throw new Error(`cannot decode message ${timestamp.$typeName} from JSON: invalid RFC 3339 string`);
  }
  const ms = Date.parse(
    // biome-ignore format: want this to read well
    matches[1] + "-" + matches[2] + "-" + matches[3] + "T" + matches[4] + ":" + matches[5] + ":" + matches[6] + (matches[8] ? matches[8] : "Z")
  );
  if (Number.isNaN(ms)) {
    throw new Error(`cannot decode message ${timestamp.$typeName} from JSON: invalid RFC 3339 string`);
  }
  if (ms < timestampMsMin || ms > timestampMsMax) {
    throw new Error(`cannot decode message ${timestamp.$typeName} from JSON: must be from 0001-01-01T00:00:00Z to 9999-12-31T23:59:59Z inclusive`);
  }
  timestamp.seconds = protoInt64.parse(ms / 1e3);
  timestamp.nanos = 0;
  if (matches[7]) {
    timestamp.nanos = parseInt("1" + matches[7] + "0".repeat(9 - matches[7].length)) - 1e9;
  }
}
function durationFromJson(duration2, json2) {
  if (typeof json2 !== "string") {
    throw new Error(`cannot decode message ${duration2.$typeName} from JSON: ${formatVal(json2)}`);
  }
  const match = json2.match(/^(-?[0-9]+)(?:\.([0-9]+))?s/);
  if (match === null) {
    throw new Error(`cannot decode message ${duration2.$typeName} from JSON: ${formatVal(json2)}`);
  }
  const longSeconds = Number(match[1]);
  if (longSeconds > durationSecondsMax || longSeconds < durationSecondsMin) {
    throw new Error(`cannot decode message ${duration2.$typeName} from JSON: ${formatVal(json2)}`);
  }
  duration2.seconds = protoInt64.parse(longSeconds);
  if (typeof match[2] !== "string") {
    return;
  }
  const nanosStr = match[2] + "0".repeat(9 - match[2].length);
  duration2.nanos = parseInt(nanosStr);
  if (longSeconds < 0 || Object.is(longSeconds, -0)) {
    duration2.nanos = -duration2.nanos;
  }
}
function fieldMaskFromJson(fieldMask, json2) {
  if (typeof json2 !== "string") {
    throw new Error(`cannot decode message ${fieldMask.$typeName} from JSON: ${formatVal(json2)}`);
  }
  if (json2 === "") {
    return;
  }
  fieldMask.paths = json2.split(",").map((path) => {
    if (path.includes("_")) {
      throw new Error(`cannot decode message ${fieldMask.$typeName} from JSON: path names must be lowerCamelCase`);
    }
    return protoSnakeCase(path);
  });
}
function structFromJson(struct, json2, ctx) {
  if (typeof json2 != "object" || json2 == null || Array.isArray(json2)) {
    throw new Error(`cannot decode message ${struct.$typeName} from JSON ${formatVal(json2)}`);
  }
  const keys = Object.keys(json2);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const parsedValue = create(ValueSchema);
    valueFromJson(parsedValue, json2[key], ctx);
    setOwn(struct.fields, key, parsedValue);
  }
}
function valueFromJson(value, json2, ctx) {
  if (++ctx.depth > ctx.recursionLimit) {
    throw new Error(`cannot decode ${value.$typeName} from JSON: maximum recursion depth of ${ctx.recursionLimit} reached`);
  }
  switch (typeof json2) {
    case "number":
      value.kind = { case: "numberValue", value: json2 };
      break;
    case "string":
      value.kind = { case: "stringValue", value: json2 };
      break;
    case "boolean":
      value.kind = { case: "boolValue", value: json2 };
      break;
    case "object":
      if (json2 === null) {
        value.kind = { case: "nullValue", value: NullValue.NULL_VALUE };
      } else if (Array.isArray(json2)) {
        const listValue = create(ListValueSchema);
        listValueFromJson(listValue, json2, ctx);
        value.kind = { case: "listValue", value: listValue };
      } else {
        const struct = create(StructSchema);
        structFromJson(struct, json2, ctx);
        value.kind = { case: "structValue", value: struct };
      }
      break;
    default:
      throw new Error(`cannot decode message ${value.$typeName} from JSON ${formatVal(json2)}`);
  }
  ctx.depth--;
  return value;
}
function listValueFromJson(listValue, json2, ctx) {
  if (!Array.isArray(json2)) {
    throw new Error(`cannot decode message ${listValue.$typeName} from JSON ${formatVal(json2)}`);
  }
  for (let i = 0; i < json2.length; i++) {
    const value = create(ValueSchema);
    valueFromJson(value, json2[i], ctx);
    listValue.values.push(value);
  }
}

// ../../../../node_modules/.pnpm/@bufbuild+protobuf@2.17.0/node_modules/@bufbuild/protobuf/dist/esm/codegenv2/service.js
function serviceDesc(file, path, ...paths) {
  if (paths.length > 0) {
    throw new Error();
  }
  return file.services[path];
}

// ../../packages/contracts/dist/proto/luming/studio/v1/whiteboard_scene_pb.js
var file_luming_studio_v1_whiteboard_scene = /* @__PURE__ */ fileDesc("CidsdW1pbmcvc3R1ZGlvL3YxL3doaXRlYm9hcmRfc2NlbmUucHJvdG8SEGx1bWluZy5zdHVkaW8udjEi+wEKCkJvYXJkU2NlbmUSEAoIYm9hcmRfaWQYASABKAkSDQoFdGl0bGUYAiABKAkSGwoOYm9hcmRfcmV2aXNpb24YAyABKARIAIgBARIxCgdvYmplY3RzGAQgAygLMiAubHVtaW5nLnN0dWRpby52MS5PYmplY3RNZXRhZGF0YRItCgZhY2Nlc3MYBSABKAsyHS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkQWNjZXNzEjoKDWN1c3RvbV9jb2xvcnMYBiABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkQ3VzdG9tQ29sb3JzQhEKD19ib2FyZF9yZXZpc2lvbiIjChFCb2FyZEN1c3RvbUNvbG9ycxIOCgZjb2xvcnMYASADKAkiMAoLQm9hcmRBY2Nlc3MSEAoIY2FuX2VkaXQYASABKAgSDwoHdHJhc2hlZBgCIAEoCCLJBAoOT2JqZWN0TWV0YWRhdGESEQoJb2JqZWN0X2lkGAEgASgJEgwKBGtpbmQYAiABKAkSDQoFbGFiZWwYAyABKAkSLAoIZ2VvbWV0cnkYBCABKAsyGi5sdW1pbmcuc3R1ZGlvLnYxLkdlb21ldHJ5Eh0KEGdlb21ldHJ5X3ZlcnNpb24YBSABKARIAYgBARIcCg9wYXlsb2FkX3ZlcnNpb24YBiABKARIAogBARIOCgZsb2NrZWQYByABKAgSFgoJcGFyZW50X2lkGAggASgJSAOIAQESFQoIZ3JvdXBfaWQYCSABKAlIBIgBARI2CgphcHBlYXJhbmNlGAogASgLMiIubHVtaW5nLnN0dWRpby52MS5PYmplY3RBcHBlYXJhbmNlEjAKBXNoYXBlGAsgASgLMh8ubHVtaW5nLnN0dWRpby52MS5TaGFwZUdlb21ldHJ5SAASNAoHc2VjdGlvbhgMIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuU2VjdGlvbkdlb21ldHJ5SAASLAoDaW5rGA0gASgLMh0ubHVtaW5nLnN0dWRpby52MS5JbmtHZW9tZXRyeUgAEjgKCWNvbm5lY3RvchgOIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9yR2VvbWV0cnlIAEIRCg9nZW9tZXRyeV9kZXRhaWxCEwoRX2dlb21ldHJ5X3ZlcnNpb25CEgoQX3BheWxvYWRfdmVyc2lvbkIMCgpfcGFyZW50X2lkQgsKCV9ncm91cF9pZCJRCghHZW9tZXRyeRIJCgF4GAEgASgBEgkKAXkYAiABKAESDQoFd2lkdGgYAyABKAESDgoGaGVpZ2h0GAQgASgBEhAKCHJvdGF0aW9uGAUgASgBIh0KBVBvaW50EgkKAXgYASABKAESCQoBeRgCIAEoASKaAQoQT2JqZWN0QXBwZWFyYW5jZRIRCgRmaWxsGAEgASgJSACIAQESEwoGc3Ryb2tlGAIgASgJSAGIAQESGQoMc3Ryb2tlX3dpZHRoGAMgASgBSAKIAQESDgoGZGFzaGVkGAQgASgIEg4KBmhvbGxvdxgFIAEoCEIHCgVfZmlsbEIJCgdfc3Ryb2tlQg8KDV9zdHJva2Vfd2lkdGgiIAoNU2hhcGVHZW9tZXRyeRIPCgdvdXRsaW5lGAEgASgJIiYKD1NlY3Rpb25HZW9tZXRyeRITCgt0cmFuc3BhcmVudBgBIAEoCCIcCgtJbmtHZW9tZXRyeRINCgV3aWR0aBgBIAEoASLxAgoRQ29ubmVjdG9yR2VvbWV0cnkSMgoFc3RhcnQYASABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkNvbm5lY3RvckVuZHBvaW50EjAKA2VuZBgCIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9yRW5kcG9pbnQSJgoFYmVuZHMYAyADKAsyFy5sdW1pbmcuc3R1ZGlvLnYxLlBvaW50EjcKDnJlbGF0aXZlX2JlbmRzGAQgASgLMh8ubHVtaW5nLnN0dWRpby52MS5SZWxhdGl2ZUJlbmRzEi0KDGxhYmVsX29mZnNldBgFIAEoCzIXLmx1bWluZy5zdHVkaW8udjEuUG9pbnQSMwoKc3RhcnRfaGVhZBgGIAEoDjIfLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9ySGVhZBIxCghlbmRfaGVhZBgHIAEoDjIfLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9ySGVhZCJ2ChFDb25uZWN0b3JFbmRwb2ludBImCgVwb2ludBgBIAEoCzIXLmx1bWluZy5zdHVkaW8udjEuUG9pbnQSOQoKYXR0YWNobWVudBgCIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9yQXR0YWNobWVudCJXChNDb25uZWN0b3JBdHRhY2htZW50EhEKCW9iamVjdF9pZBgBIAEoCRItCgRwb3J0GAIgASgOMh8ubHVtaW5nLnN0dWRpby52MS5Db25uZWN0b3JQb3J0IlAKDVJlbGF0aXZlQmVuZHMSLgoKZmlyc3RfYXhpcxgBIAEoDjIaLmx1bWluZy5zdHVkaW8udjEuQmVuZEF4aXMSDwoHb2Zmc2V0cxgCIAMoASqVAQoNQ29ubmVjdG9yUG9ydBIeChpDT05ORUNUT1JfUE9SVF9VTlNQRUNJRklFRBAAEhYKEkNPTk5FQ1RPUl9QT1JUX1RPUBABEhkKFUNPTk5FQ1RPUl9QT1JUX0JPVFRPTRACEhcKE0NPTk5FQ1RPUl9QT1JUX0xFRlQQAxIYChRDT05ORUNUT1JfUE9SVF9SSUdIVBAEKn0KDUNvbm5lY3RvckhlYWQSHgoaQ09OTkVDVE9SX0hFQURfVU5TUEVDSUZJRUQQABIXChNDT05ORUNUT1JfSEVBRF9OT05FEAESGAoUQ09OTkVDVE9SX0hFQURfQVJST1cQAhIZChVDT05ORUNUT1JfSEVBRF9DSVJDTEUQAypXCghCZW5kQXhpcxIZChVCRU5EX0FYSVNfVU5TUEVDSUZJRUQQABIYChRCRU5EX0FYSVNfSE9SSVpPTlRBTBABEhYKEkJFTkRfQVhJU19WRVJUSUNBTBACYgZwcm90bzM");
var BoardSceneSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_scene, 0);
var ObjectMetadataSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_scene, 3);
var ConnectorPortSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_scene, 0);
var ConnectorPort = /* @__PURE__ */ tsEnum(ConnectorPortSchema);
var ConnectorHeadSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_scene, 1);
var ConnectorHead = /* @__PURE__ */ tsEnum(ConnectorHeadSchema);
var BendAxisSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_scene, 2);
var BendAxis = /* @__PURE__ */ tsEnum(BendAxisSchema);

// ../../packages/contracts/dist/proto/luming/studio/v1/whiteboard_payload_pb.js
var file_luming_studio_v1_whiteboard_payload = /* @__PURE__ */ fileDesc("CilsdW1pbmcvc3R1ZGlvL3YxL3doaXRlYm9hcmRfcGF5bG9hZC5wcm90bxIQbHVtaW5nLnN0dWRpby52MSKdBQoNT2JqZWN0UGF5bG9hZBIcCg9wYXlsb2FkX3ZlcnNpb24YASABKARIAYgBARItCgR0ZXh0GAIgASgLMh0ubHVtaW5nLnN0dWRpby52MS5UZXh0UGF5bG9hZEgAEjUKCGRvY3VtZW50GAMgASgLMiEubHVtaW5nLnN0dWRpby52MS5Eb2N1bWVudFBheWxvYWRIABIzCgVlbWJlZBgEIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuRW1iZWRQYXlsb2FkQgIYAUgAEi0KBHRvZG8YBSABKAsyHS5sdW1pbmcuc3R1ZGlvLnYxLlRvZG9QYXlsb2FkSAASLwoFdGFibGUYBiABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLlRhYmxlUGF5bG9hZEgAEi8KBWltYWdlGAcgASgLMh4ubHVtaW5nLnN0dWRpby52MS5JbWFnZVBheWxvYWRIABIvCgV2aWRlbxgIIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuVmlkZW9QYXlsb2FkSAASLQoEbGluaxgJIAEoCzIdLmx1bWluZy5zdHVkaW8udjEuTGlua1BheWxvYWRIABIzCgdzdGlja2VyGAogASgLMiAubHVtaW5nLnN0dWRpby52MS5TdGlja2VyUGF5bG9hZEgAEisKA2luaxgLIAEoCzIcLmx1bWluZy5zdHVkaW8udjEuSW5rUGF5bG9hZEgAEjcKCWV4dGVuc2lvbhgMIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuRXh0ZW5zaW9uUGF5bG9hZEgAEisKA3N2ZxgNIAEoCzIcLmx1bWluZy5zdHVkaW8udjEuU3ZnUGF5bG9hZEgAQgYKBGJvZHlCEgoQX3BheWxvYWRfdmVyc2lvbiL1AQoLVGV4dFBheWxvYWQSDAoEdGV4dBgBIAEoCRISCgVjb2xvchgCIAEoCUgAiAEBEhgKC2ZvbnRfZmFtaWx5GAMgASgJSAGIAQESFgoJZm9udF9zaXplGAQgASgBSAKIAQESLgoFYWxpZ24YBSABKA4yHy5sdW1pbmcuc3R1ZGlvLnYxLlRleHRBbGlnbm1lbnQSEQoEYm9sZBgGIAEoCEgDiAEBEhMKBml0YWxpYxgHIAEoCEgEiAEBQggKBl9jb2xvckIOCgxfZm9udF9mYW1pbHlCDAoKX2ZvbnRfc2l6ZUIHCgVfYm9sZEIJCgdfaXRhbGljImkKD0RvY3VtZW50UGF5bG9hZBINCgV0aXRsZRgBIAEoCRIWCg5zY2hlbWFfdmVyc2lvbhgCIAEoDRIvCgZibG9ja3MYAyADKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkRvY3VtZW50QmxvY2siswEKDURvY3VtZW50QmxvY2sSEAoIYmxvY2tfaWQYASABKAkSDAoEdHlwZRgCIAEoCRImCgVwcm9wcxgDIAEoCzIXLmdvb2dsZS5wcm90b2J1Zi5TdHJ1Y3QSJwoHY29udGVudBgEIAEoCzIWLmdvb2dsZS5wcm90b2J1Zi5WYWx1ZRIxCghjaGlsZHJlbhgFIAMoCzIfLmx1bWluZy5zdHVkaW8udjEuRG9jdW1lbnRCbG9jayKlAQoMRW1iZWRQYXlsb2FkEhIKBXRpdGxlGAEgASgJSACIAQESEQoEaHRtbBgCIAEoCUgBiAEBEhwKD3NvdXJjZV9yZXZpc2lvbhgDIAEoBEgCiAEBEiUKBXN0YXRlGAQgASgLMhYuZ29vZ2xlLnByb3RvYnVmLlZhbHVlOgIYAUIICgZfdGl0bGVCBwoFX2h0bWxCEgoQX3NvdXJjZV9yZXZpc2lvbiIcCgpTdmdQYXlsb2FkEg4KBnNvdXJjZRgBIAEoCSJHCgtUb2RvUGF5bG9hZBINCgV0aXRsZRgBIAEoCRIpCgVpdGVtcxgCIAMoCzIaLmx1bWluZy5zdHVkaW8udjEuVG9kb0l0ZW0ibwoIVG9kb0l0ZW0SDwoHaXRlbV9pZBgBIAEoCRIMCgR0ZXh0GAIgASgJEg8KB2NoZWNrZWQYAyABKAgSMwoKc291cmNlX3JlZhgEIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuVG9kb1NvdXJjZVJlZiKuAQoNVG9kb1NvdXJjZVJlZhIVCghib2FyZF9pZBgBIAEoCUgAiAEBEhEKCW9iamVjdF9pZBgCIAEoCRIVCghibG9ja19pZBgDIAEoCUgBiAEBEhQKB2l0ZW1faWQYBCABKAlIAogBARIUCgd2ZXJzaW9uGAUgASgESAOIAQFCCwoJX2JvYXJkX2lkQgsKCV9ibG9ja19pZEIKCghfaXRlbV9pZEIKCghfdmVyc2lvbiJVCgxUYWJsZVBheWxvYWQSEQoEdGV4dBgBIAEoCUgAiAEBEikKBGdyaWQYAiABKAsyGy5sdW1pbmcuc3R1ZGlvLnYxLlRhYmxlR3JpZEIHCgVfdGV4dCKNAQoJVGFibGVHcmlkEigKBHJvd3MYASADKAsyGi5sdW1pbmcuc3R1ZGlvLnYxLlRhYmxlUm93Eg8KB3Jvd19pZHMYAiADKAkSEgoKY29sdW1uX2lkcxgDIAMoCRIVCg1jb2x1bW5fd2lkdGhzGAQgAygBEhEKBGhlYWQYBSABKAhIAIgBAUIHCgVfaGVhZCI2CghUYWJsZVJvdxIqCgVjZWxscxgBIAMoCzIbLmx1bWluZy5zdHVkaW8udjEuVGFibGVDZWxsIn4KCVRhYmxlQ2VsbBIOCgR0ZXh0GAEgASgJSAASEAoGbnVtYmVyGAIgASgBSAASFAoKYm9vbF92YWx1ZRgDIAEoCEgAEjAKCm51bGxfdmFsdWUYBCABKA4yGi5nb29nbGUucHJvdG9idWYuTnVsbFZhbHVlSABCBwoFdmFsdWUiogEKDEltYWdlUGF5bG9hZBIQCgNzcmMYASABKAlIAIgBARIRCgRocmVmGAIgASgJSAGIAQESKQoEY3JvcBgDIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuSW1hZ2VDcm9wEjEKDG5hdHVyYWxfc2l6ZRgEIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuSW1hZ2VTaXplQgYKBF9zcmNCBwoFX2hyZWYiLwoJSW1hZ2VDcm9wEgwKBHpvb20YASABKAESCQoBeBgCIAEoARIJCgF5GAMgASgBIioKCUltYWdlU2l6ZRINCgV3aWR0aBgBIAEoDRIOCgZoZWlnaHQYAiABKA0iSAoMVmlkZW9QYXlsb2FkEhAKA3NyYxgBIAEoCUgAiAEBEhMKBnBvc3RlchgCIAEoCUgBiAEBQgYKBF9zcmNCCQoHX3Bvc3RlciIpCgtMaW5rUGF5bG9hZBIRCgRocmVmGAEgASgJSACIAQFCBwoFX2hyZWYiXAoOU3RpY2tlclBheWxvYWQSFwoKc3RpY2tlcl9pZBgBIAEoCUgAiAEBEhUKCGZhbGxiYWNrGAIgASgJSAGIAQFCDQoLX3N0aWNrZXJfaWRCCwoJX2ZhbGxiYWNrIjUKCklua1BheWxvYWQSJwoGcG9pbnRzGAEgAygLMhcubHVtaW5nLnN0dWRpby52MS5Qb2ludCIzChBFeHRlbnNpb25QYXlsb2FkEhEKCXNjaGVtYV9pZBgBIAEoCRIMCgRkYXRhGAIgASgMKn0KDVRleHRBbGlnbm1lbnQSHgoaVEVYVF9BTElHTk1FTlRfVU5TUEVDSUZJRUQQABIXChNURVhUX0FMSUdOTUVOVF9MRUZUEAESGQoVVEVYVF9BTElHTk1FTlRfQ0VOVEVSEAISGAoUVEVYVF9BTElHTk1FTlRfUklHSFQQA2IGcHJvdG8z", [file_google_protobuf_struct, file_luming_studio_v1_whiteboard_scene]);
var ObjectPayloadSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 0);
var TextPayloadSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 1);
var DocumentPayloadSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 2);
var DocumentBlockSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 3);
var TodoItemSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 7);
var TablePayloadSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_payload, 9);
var TextAlignmentSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_payload, 0);
var TextAlignment = /* @__PURE__ */ tsEnum(TextAlignmentSchema);

// ../../packages/contracts/dist/proto/luming/studio/v1/whiteboard_service_pb.js
var file_luming_studio_v1_whiteboard_service = /* @__PURE__ */ fileDesc("CilsdW1pbmcvc3R1ZGlvL3YxL3doaXRlYm9hcmRfc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSKDAQoeR2V0Q29udmVydGVkRW1iZWRTb3VyY2VSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhEKCW9iamVjdF9pZBgCIAEoCRIgChNjb252ZXJzaW9uX3JldmlzaW9uGAMgASgESACIAQE6AhgBQhYKFF9jb252ZXJzaW9uX3JldmlzaW9uIoUCCh9HZXRDb252ZXJ0ZWRFbWJlZFNvdXJjZVJlc3BvbnNlEhEKCW9iamVjdF9pZBgBIAEoCRIgChNjb252ZXJzaW9uX3JldmlzaW9uGAIgASgESACIAQESHAoPcGF5bG9hZF92ZXJzaW9uGAMgASgESAGIAQESHAoPc291cmNlX3JldmlzaW9uGAQgASgESAKIAQESLQoFZW1iZWQYBSABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkVtYmVkUGF5bG9hZDoCGAFCFgoUX2NvbnZlcnNpb25fcmV2aXNpb25CEgoQX3BheWxvYWRfdmVyc2lvbkISChBfc291cmNlX3JldmlzaW9uIuUCChJFeHBvcnRCb2FyZFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSHgoRZXhwZWN0ZWRfcmV2aXNpb24YAiABKARIAYgBARIzCgV3aG9sZRgDIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0V2hvbGVCb2FyZEgAEjsKCXNlbGVjdGlvbhgEIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRTZWxlY3Rpb25IABIzCgZmb3JtYXQYBSABKA4yIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRXhwb3J0Rm9ybWF0EjkKCXJlY3RhbmdsZRgGIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRSZWN0YW5nbGUSEgoFc2NhbGUYByABKAFIAogBAUIHCgVzY29wZUIUChJfZXhwZWN0ZWRfcmV2aXNpb25CCAoGX3NjYWxlIhIKEEV4cG9ydFdob2xlQm9hcmQiKgoURXhwb3J0Qm9hcmRTZWxlY3Rpb24SEgoKb2JqZWN0X2lkcxgBIAMoCSJLChRFeHBvcnRCb2FyZFJlY3RhbmdsZRIJCgF4GAEgASgBEgkKAXkYAiABKAESDQoFd2lkdGgYAyABKAESDgoGaGVpZ2h0GAQgASgBIoICChNFeHBvcnRCb2FyZFJlc3BvbnNlEjEKBGZpbGUYASABKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkRmlsZUgAEjMKBXN0YWxlGAIgASgLMiIubHVtaW5nLnN0dWRpby52MS5FeHBvcnRCb2FyZFN0YWxlSAASOQoIcmVqZWN0ZWQYAyABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkUmVqZWN0ZWRIABI+Cgticm93c2VyX3BuZxgEIAEoCzInLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRCcm93c2VyUG5nSABCCAoGcmVzdWx0IqQBChVFeHBvcnRCb2FyZEJyb3dzZXJQbmcSEAoIZmlsZW5hbWUYASABKAkSEAoIcmV2aXNpb24YAiABKAQSDQoFd2lkdGgYAyABKAESDgoGaGVpZ2h0GAQgASgBEhQKDHN2Z190ZW1wbGF0ZRgFIAEoCRIyCgdyZWdpb25zGAYgAygLMiEubHVtaW5nLnN0dWRpby52MS5FeHBvcnRQbmdSZWdpb24idQoPRXhwb3J0UG5nUmVnaW9uEg0KBWluZGV4GAEgASgNEgwKBGh0bWwYAiABKAkSDQoFd2lkdGgYAyABKAESDgoGaGVpZ2h0GAQgASgBEhkKCHNjcmlwdGVkGAUgASgIQgIYAUgAiAEBQgsKCV9zY3JpcHRlZCJZCg9FeHBvcnRCb2FyZEZpbGUSEAoIZmlsZW5hbWUYASABKAkSEQoJbWltZV90eXBlGAIgASgJEhAKCHJldmlzaW9uGAMgASgEEg8KB2NvbnRlbnQYBCABKAwiJAoQRXhwb3J0Qm9hcmRTdGFsZRIQCghyZXZpc2lvbhgBIAEoBCJTChNFeHBvcnRCb2FyZFJlamVjdGVkEjwKBnJlYXNvbhgBIAEoDjIsLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFeHBvcnRSZWplY3Rpb25SZWFzb24iKAoUR2V0Qm9hcmRTY2VuZVJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkieAoVR2V0Qm9hcmRTY2VuZVJlc3BvbnNlEisKBXNjZW5lGAEgASgLMhwubHVtaW5nLnN0dWRpby52MS5Cb2FyZFNjZW5lEhwKFGJvdW5kZWRfcGF5bG9hZF9yZWFkGAIgASgIEhQKDHN2Z19wcmV2aWV3cxgDIAEoCCJlChBTdmdQcmV2aWV3VGFyZ2V0EhEKCW9iamVjdF9pZBgBIAEoCRIcCg9wYXlsb2FkX3ZlcnNpb24YAiABKARIAIgBARIMCgRlZGdlGAMgASgNQhIKEF9wYXlsb2FkX3ZlcnNpb24iXgoVR2V0U3ZnUHJldmlld3NSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEjMKB3RhcmdldHMYAiADKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLlN2Z1ByZXZpZXdUYXJnZXQibAoKU3ZnUHJldmlldxIRCglvYmplY3RfaWQYASABKAkSHAoPcGF5bG9hZF92ZXJzaW9uGAIgASgESACIAQESDAoEZWRnZRgDIAEoDRILCgNwbmcYBCABKAxCEgoQX3BheWxvYWRfdmVyc2lvbiJzChZHZXRTdmdQcmV2aWV3c1Jlc3BvbnNlEhAKCGJvYXJkX2lkGAEgASgJEi4KCHByZXZpZXdzGAIgAygLMhwubHVtaW5nLnN0dWRpby52MS5TdmdQcmV2aWV3EhcKD3Byb2Nlc3NlZF9jb3VudBgDIAEoDSKAAQoYR2V0T2JqZWN0UGF5bG9hZHNSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhIKCm9iamVjdF9pZHMYAiADKAkSIwoWbWF4X3BheWxvYWRfanNvbl9ieXRlcxgDIAEoDUgAiAEBQhkKF19tYXhfcGF5bG9hZF9qc29uX2J5dGVzIoIBChlHZXRPYmplY3RQYXlsb2Fkc1Jlc3BvbnNlEhAKCGJvYXJkX2lkGAEgASgJEjYKB3Jlc3VsdHMYAiADKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLk9iamVjdFBheWxvYWRSZXN1bHQSGwoTZGVmZXJyZWRfb2JqZWN0X2lkcxgDIAMoCSKpAQoTT2JqZWN0UGF5bG9hZFJlc3VsdBIRCglvYmplY3RfaWQYASABKAkSMgoHcGF5bG9hZBgCIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0UGF5bG9hZEgAEkEKC3VuYXZhaWxhYmxlGAMgASgLMioubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkVW5hdmFpbGFibGVIAEIICgZyZXN1bHQiXAoYT2JqZWN0UGF5bG9hZFVuYXZhaWxhYmxlEkAKBnJlYXNvbhgBIAEoDjIwLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0UGF5bG9hZFVuYXZhaWxhYmxlUmVhc29uIpUBChJNb3ZlT2JqZWN0c1JlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIqCgVkZWx0YRgDIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuTW92ZURlbHRhEi0KB3RhcmdldHMYBCADKAsyHC5sdW1pbmcuc3R1ZGlvLnYxLk1vdmVUYXJnZXQiIwoJTW92ZURlbHRhEgoKAmR4GAEgASgBEgoKAmR5GAIgASgBImUKCk1vdmVUYXJnZXQSEQoJb2JqZWN0X2lkGAEgASgJEiYKGWV4cGVjdGVkX2dlb21ldHJ5X3ZlcnNpb24YAiABKARIAIgBAUIcChpfZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbiJIChNNb3ZlT2JqZWN0c1Jlc3BvbnNlEjEKB3JlY2VpcHQYASABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkNvbW1hbmRSZWNlaXB0ItsBCg5Db21tYW5kUmVjZWlwdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEjAKB2FwcGxpZWQYAyABKAsyHS5sdW1pbmcuc3R1ZGlvLnYxLk1vdmVBcHBsaWVkSAASMgoIY29uZmxpY3QYBCABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLk1vdmVDb25mbGljdEgAEjIKCHJlamVjdGVkGAUgASgLMh4ubHVtaW5nLnN0dWRpby52MS5Nb3ZlUmVqZWN0ZWRIAEIJCgdvdXRjb21lInAKC01vdmVBcHBsaWVkEhsKDmJvYXJkX3JldmlzaW9uGAEgASgESACIAQESMQoHb2JqZWN0cxgCIAMoCzIgLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0TWV0YWRhdGFCEQoPX2JvYXJkX3JldmlzaW9uIssBCgxNb3ZlQ29uZmxpY3QSNAoGcmVhc29uGAEgASgOMiQubHVtaW5nLnN0dWRpby52MS5Nb3ZlQ29uZmxpY3RSZWFzb24SGwoOYm9hcmRfcmV2aXNpb24YAiABKARIAIgBARI5Cg9jdXJyZW50X29iamVjdHMYAyADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLk9iamVjdE1ldGFkYXRhEhoKEm1pc3Npbmdfb2JqZWN0X2lkcxgEIAMoCUIRCg9fYm9hcmRfcmV2aXNpb24iRQoMTW92ZVJlamVjdGVkEjUKBnJlYXNvbhgBIAEoDjIlLmx1bWluZy5zdHVkaW8udjEuTW92ZVJlamVjdGlvblJlYXNvbiJAChhHZXRDb21tYW5kUmVjZWlwdFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCSKfAQoZR2V0Q29tbWFuZFJlY2VpcHRSZXNwb25zZRIzCgdyZWNlaXB0GAEgASgLMiAubHVtaW5nLnN0dWRpby52MS5Db21tYW5kUmVjZWlwdEgAEkMKDG5vdF9yZWNvcmRlZBgCIAEoCzIrLmx1bWluZy5zdHVkaW8udjEuQ29tbWFuZFJlY2VpcHROb3RSZWNvcmRlZEgAQggKBnJlc3VsdCJBChlDb21tYW5kUmVjZWlwdE5vdFJlY29yZGVkEhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkq9AEKEUJvYXJkRXhwb3J0Rm9ybWF0EiMKH0JPQVJEX0VYUE9SVF9GT1JNQVRfVU5TUEVDSUZJRUQQABIcChhCT0FSRF9FWFBPUlRfRk9STUFUX0pTT04QARIbChdCT0FSRF9FWFBPUlRfRk9STUFUX1NWRxACEhsKF0JPQVJEX0VYUE9SVF9GT1JNQVRfUE5HEAMSHAoYQk9BUkRfRVhQT1JUX0ZPUk1BVF9IVE1MEAQSGwoXQk9BUkRfRVhQT1JUX0ZPUk1BVF9aSVAQBRInCh9CT0FSRF9FWFBPUlRfRk9STUFUX0hUTUxfU09VUkNFEAYaAggBKpECChpCb2FyZEV4cG9ydFJlamVjdGlvblJlYXNvbhItCilCT0FSRF9FWFBPUlRfUkVKRUNUSU9OX1JFQVNPTl9VTlNQRUNJRklFRBAAEjMKL0JPQVJEX0VYUE9SVF9SRUpFQ1RJT05fUkVBU09OX0lOVkFMSURfU0VMRUNUSU9OEAESLQopQk9BUkRfRVhQT1JUX1JFSkVDVElPTl9SRUFTT05fVU5TVVBQT1JURUQQAhIzCi9CT0FSRF9FWFBPUlRfUkVKRUNUSU9OX1JFQVNPTl9BU1NFVF9VTkFWQUlMQUJMRRADEisKJ0JPQVJEX0VYUE9SVF9SRUpFQ1RJT05fUkVBU09OX1RPT19MQVJHRRAEKrwBCh5PYmplY3RQYXlsb2FkVW5hdmFpbGFibGVSZWFzb24SMQotT0JKRUNUX1BBWUxPQURfVU5BVkFJTEFCTEVfUkVBU09OX1VOU1BFQ0lGSUVEEAASLworT0JKRUNUX1BBWUxPQURfVU5BVkFJTEFCTEVfUkVBU09OX05PVF9GT1VORBABEjYKMk9CSkVDVF9QQVlMT0FEX1VOQVZBSUxBQkxFX1JFQVNPTl9VTlNVUFBPUlRFRF9LSU5EEAIqlwEKEk1vdmVDb25mbGljdFJlYXNvbhIkCiBNT1ZFX0NPTkZMSUNUX1JFQVNPTl9VTlNQRUNJRklFRBAAEjEKLU1PVkVfQ09ORkxJQ1RfUkVBU09OX0dFT01FVFJZX1ZFUlNJT05fQ0hBTkdFRBABEigKJE1PVkVfQ09ORkxJQ1RfUkVBU09OX1RBUkdFVFNfQ0hBTkdFRBACKuABChNNb3ZlUmVqZWN0aW9uUmVhc29uEiUKIU1PVkVfUkVKRUNUSU9OX1JFQVNPTl9VTlNQRUNJRklFRBAAEiMKH01PVkVfUkVKRUNUSU9OX1JFQVNPTl9GT1JCSURERU4QARIpCiVNT1ZFX1JFSkVDVElPTl9SRUFTT05fR0VPTUVUUllfTE9DS0VEEAISJgoiTU9WRV9SRUpFQ1RJT05fUkVBU09OX0lOVkFMSURfTU9WRRADEioKJk1PVkVfUkVKRUNUSU9OX1JFQVNPTl9DT01NQU5EX0lEX1JFVVNFEAQy9AUKEVdoaXRlYm9hcmRTZXJ2aWNlEmAKDUdldEJvYXJkU2NlbmUSJi5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkU2NlbmVSZXF1ZXN0GicubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFNjZW5lUmVzcG9uc2USbAoRR2V0T2JqZWN0UGF5bG9hZHMSKi5sdW1pbmcuc3R1ZGlvLnYxLkdldE9iamVjdFBheWxvYWRzUmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuR2V0T2JqZWN0UGF5bG9hZHNSZXNwb25zZRJaCgtNb3ZlT2JqZWN0cxIkLmx1bWluZy5zdHVkaW8udjEuTW92ZU9iamVjdHNSZXF1ZXN0GiUubHVtaW5nLnN0dWRpby52MS5Nb3ZlT2JqZWN0c1Jlc3BvbnNlEmwKEUdldENvbW1hbmRSZWNlaXB0EioubHVtaW5nLnN0dWRpby52MS5HZXRDb21tYW5kUmVjZWlwdFJlcXVlc3QaKy5sdW1pbmcuc3R1ZGlvLnYxLkdldENvbW1hbmRSZWNlaXB0UmVzcG9uc2USWgoLRXhwb3J0Qm9hcmQSJC5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkUmVxdWVzdBolLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRSZXNwb25zZRKDAQoXR2V0Q29udmVydGVkRW1iZWRTb3VyY2USMC5sdW1pbmcuc3R1ZGlvLnYxLkdldENvbnZlcnRlZEVtYmVkU291cmNlUmVxdWVzdBoxLmx1bWluZy5zdHVkaW8udjEuR2V0Q29udmVydGVkRW1iZWRTb3VyY2VSZXNwb25zZSIDiAIBEmMKDkdldFN2Z1ByZXZpZXdzEicubHVtaW5nLnN0dWRpby52MS5HZXRTdmdQcmV2aWV3c1JlcXVlc3QaKC5sdW1pbmcuc3R1ZGlvLnYxLkdldFN2Z1ByZXZpZXdzUmVzcG9uc2ViBnByb3RvMw", [file_luming_studio_v1_whiteboard_payload, file_luming_studio_v1_whiteboard_scene]);
var ObjectPayloadResultSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_service, 20);
var CommandReceiptSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_whiteboard_service, 26);
var BoardExportFormatSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_service, 0);
var BoardExportFormat = /* @__PURE__ */ tsEnum(BoardExportFormatSchema);
var BoardExportRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_service, 1);
var BoardExportRejectionReason = /* @__PURE__ */ tsEnum(BoardExportRejectionReasonSchema);
var ObjectPayloadUnavailableReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_service, 2);
var ObjectPayloadUnavailableReason = /* @__PURE__ */ tsEnum(ObjectPayloadUnavailableReasonSchema);
var MoveConflictReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_service, 3);
var MoveConflictReason = /* @__PURE__ */ tsEnum(MoveConflictReasonSchema);
var MoveRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_service, 4);
var MoveRejectionReason = /* @__PURE__ */ tsEnum(MoveRejectionReasonSchema);
var WhiteboardService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_whiteboard_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/whiteboard_edits_pb.js
var file_luming_studio_v1_whiteboard_edits = /* @__PURE__ */ fileDesc("CidsdW1pbmcvc3R1ZGlvL3YxL3doaXRlYm9hcmRfZWRpdHMucHJvdG8SEGx1bWluZy5zdHVkaW8udjEi2gYKGEVkaXRCb2FyZEdlb21ldHJ5UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEjUKBmNyZWF0ZRgDIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlQm9hcmRPYmplY3RIABI8Cgl0cmFuc2Zvcm0YBCABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLlRyYW5zZm9ybUJvYXJkT2JqZWN0c0gAEj4KC2NoYW5nZV9sb2NrGAUgASgLMicubHVtaW5nLnN0dWRpby52MS5DaGFuZ2VCb2FyZE9iamVjdExvY2tIABI2CgZkZWxldGUYBiABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUJvYXJkT2JqZWN0c0gAEjgKB3Jlb3JkZXIYByABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLlJlb3JkZXJCb2FyZE9iamVjdHNIABI8CglkdXBsaWNhdGUYCCABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkR1cGxpY2F0ZUJvYXJkT2JqZWN0c0gAEjQKBWdyb3VwGAkgASgLMiMubHVtaW5nLnN0dWRpby52MS5Hcm91cEJvYXJkT2JqZWN0c0gAEjgKB3VuZ3JvdXAYCiABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLlVuZ3JvdXBCb2FyZE9iamVjdHNIABJCCg5jcmVhdGVfc2VjdGlvbhgLIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlU2VsZWN0aW9uU2VjdGlvbkgAEjgKB2FycmFuZ2UYDCABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkFycmFuZ2VCb2FyZE9iamVjdHNIABI5CgVzdHlsZRgNIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuQ2hhbmdlQm9hcmRPYmplY3RTdHlsZUgAEjQKBXBhc3RlGA4gASgLMiMubHVtaW5nLnN0dWRpby52MS5QYXN0ZUJvYXJkT2JqZWN0c0gAEkcKE3JlbW92ZV9jdXN0b21fY29sb3IYDyABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLlJlbW92ZUJvYXJkQ3VzdG9tQ29sb3JIAEILCglvcGVyYXRpb24ivgEKEUNyZWF0ZUJvYXJkT2JqZWN0EjAKBm9iamVjdBgBIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0TWV0YWRhdGESOAoPaW5pdGlhbF9wYXlsb2FkGAIgASgLMh8ubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkEj0KCmF0dGFjaG1lbnQYAyABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkQ3JlYXRpb25BdHRhY2htZW50IpoCChdCb2FyZENyZWF0aW9uQXR0YWNobWVudBIxCgZzb3VyY2UYASABKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZFRhcmdldBI0Cgtzb3VyY2VfcG9ydBgCIAEoDjIfLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9yUG9ydBI0Cgt0YXJnZXRfcG9ydBgDIAEoDjIfLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9yUG9ydBIUCgxjb25uZWN0b3JfaWQYBCABKAkSEwoGc3Ryb2tlGAUgASgJSACIAQESGQoMc3Ryb2tlX3dpZHRoGAYgASgBSAGIAQFCCQoHX3N0cm9rZUIPCg1fc3Ryb2tlX3dpZHRoImoKD0VkaXRCb2FyZFRhcmdldBIRCglvYmplY3RfaWQYASABKAkSJgoZZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbhgCIAEoBEgAiAEBQhwKGl9leHBlY3RlZF9nZW9tZXRyeV92ZXJzaW9uItoBChRUcmFuc2Zvcm1Cb2FyZE9iamVjdBIxCgZ0YXJnZXQYASABKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZFRhcmdldBIsCghnZW9tZXRyeRgCIAEoCzIaLmx1bWluZy5zdHVkaW8udjEuR2VvbWV0cnkSNgoJY29ubmVjdG9yGAMgASgLMiMubHVtaW5nLnN0dWRpby52MS5Db25uZWN0b3JHZW9tZXRyeRIpCgNpbmsYBCABKAsyHC5sdW1pbmcuc3R1ZGlvLnYxLklua1BheWxvYWQihAEKFVRyYW5zZm9ybUJvYXJkT2JqZWN0cxIyCgRraW5kGAEgASgOMiQubHVtaW5nLnN0dWRpby52MS5Cb2FyZFRyYW5zZm9ybUtpbmQSNwoHb2JqZWN0cxgCIAMoCzImLmx1bWluZy5zdHVkaW8udjEuVHJhbnNmb3JtQm9hcmRPYmplY3QiWwoVQ2hhbmdlQm9hcmRPYmplY3RMb2NrEjIKB3RhcmdldHMYASADKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZFRhcmdldBIOCgZsb2NrZWQYAiABKAgiSAoSRGVsZXRlQm9hcmRPYmplY3RzEjIKB3RhcmdldHMYASADKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZFRhcmdldCLFAQoTUmVvcmRlckJvYXJkT2JqZWN0cxIyCgd0YXJnZXRzGAEgAygLMiEubHVtaW5nLnN0dWRpby52MS5FZGl0Qm9hcmRUYXJnZXQSOAoJZGlyZWN0aW9uGAIgASgOMiUubHVtaW5nLnN0dWRpby52MS5Cb2FyZExheWVyRGlyZWN0aW9uEiQKF2V4cGVjdGVkX2JvYXJkX3JldmlzaW9uGAMgASgESACIAQFCGgoYX2V4cGVjdGVkX2JvYXJkX3JldmlzaW9uImAKFER1cGxpY2F0ZUJvYXJkT2JqZWN0EjEKBnNvdXJjZRgBIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuRWRpdEJvYXJkVGFyZ2V0EhUKDW5ld19vYmplY3RfaWQYAiABKAkifAoVRHVwbGljYXRlQm9hcmRPYmplY3RzEjcKB3RhcmdldHMYASADKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkR1cGxpY2F0ZUJvYXJkT2JqZWN0EioKBWRlbHRhGAIgASgLMhsubHVtaW5nLnN0dWRpby52MS5Nb3ZlRGVsdGEiWQoRR3JvdXBCb2FyZE9iamVjdHMSMgoHdGFyZ2V0cxgBIAMoCzIhLmx1bWluZy5zdHVkaW8udjEuRWRpdEJvYXJkVGFyZ2V0EhAKCGdyb3VwX2lkGAIgASgJIkkKE1VuZ3JvdXBCb2FyZE9iamVjdHMSMgoHdGFyZ2V0cxgBIAMoCzIhLmx1bWluZy5zdHVkaW8udjEuRWRpdEJvYXJkVGFyZ2V0In4KFkNyZWF0ZVNlbGVjdGlvblNlY3Rpb24SMgoHdGFyZ2V0cxgBIAMoCzIhLmx1bWluZy5zdHVkaW8udjEuRWRpdEJvYXJkVGFyZ2V0EhIKCnNlY3Rpb25faWQYAiABKAkSEgoFdGl0bGUYAyABKAlIAIgBAUIICgZfdGl0bGUifwoTQXJyYW5nZUJvYXJkT2JqZWN0cxIyCgd0YXJnZXRzGAEgAygLMiEubHVtaW5nLnN0dWRpby52MS5FZGl0Qm9hcmRUYXJnZXQSNAoGcHJlc2V0GAIgASgOMiQubHVtaW5nLnN0dWRpby52MS5Cb2FyZEFycmFuZ2VQcmVzZXQijwEKFkJvYXJkT2JqZWN0U3R5bGVUYXJnZXQSMQoGdGFyZ2V0GAEgASgLMiEubHVtaW5nLnN0dWRpby52MS5FZGl0Qm9hcmRUYXJnZXQSJQoYZXhwZWN0ZWRfcGF5bG9hZF92ZXJzaW9uGAIgASgESACIAQFCGwoZX2V4cGVjdGVkX3BheWxvYWRfdmVyc2lvbiKQBQoVQm9hcmRPYmplY3RTdHlsZVBhdGNoEhEKBGZpbGwYASABKAlIAIgBARITCgZzdHJva2UYAiABKAlIAYgBARIZCgxzdHJva2Vfd2lkdGgYAyABKAFIAogBARITCgZkYXNoZWQYBCABKAhIA4gBARITCgZob2xsb3cYBSABKAhIBIgBARIXCgp0ZXh0X2NvbG9yGAYgASgJSAWIAQESGAoLZm9udF9mYW1pbHkYByABKAlIBogBARIWCglmb250X3NpemUYCCABKAFIB4gBARI4Cgp0ZXh0X2FsaWduGAkgASgOMh8ubHVtaW5nLnN0dWRpby52MS5UZXh0QWxpZ25tZW50SAiIAQESFwoKc2hhcGVfZm9ybRgKIAEoCUgJiAEBEjgKCnN0YXJ0X2hlYWQYCyABKA4yHy5sdW1pbmcuc3R1ZGlvLnYxLkNvbm5lY3RvckhlYWRICogBARI2CghlbmRfaGVhZBgMIAEoDjIfLmx1bWluZy5zdHVkaW8udjEuQ29ubmVjdG9ySGVhZEgLiAEBEhIKBWxhYmVsGA0gASgJSAyIAQESEQoEYm9sZBgOIAEoCEgNiAEBEhMKBml0YWxpYxgPIAEoCEgOiAEBQgcKBV9maWxsQgkKB19zdHJva2VCDwoNX3N0cm9rZV93aWR0aEIJCgdfZGFzaGVkQgkKB19ob2xsb3dCDQoLX3RleHRfY29sb3JCDgoMX2ZvbnRfZmFtaWx5QgwKCl9mb250X3NpemVCDQoLX3RleHRfYWxpZ25CDQoLX3NoYXBlX2Zvcm1CDQoLX3N0YXJ0X2hlYWRCCwoJX2VuZF9oZWFkQggKBl9sYWJlbEIHCgVfYm9sZEIJCgdfaXRhbGljIrsBChZDaGFuZ2VCb2FyZE9iamVjdFN0eWxlEjkKB3RhcmdldHMYASADKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkT2JqZWN0U3R5bGVUYXJnZXQSNgoFcGF0Y2gYAiABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkT2JqZWN0U3R5bGVQYXRjaBIbCg5yZW1lbWJlcl9jb2xvchgDIAEoCUgAiAEBQhEKD19yZW1lbWJlcl9jb2xvciInChZSZW1vdmVCb2FyZEN1c3RvbUNvbG9yEg0KBWNvbG9yGAEgASgJIj8KEFBhc3RlQm9hcmRPYmplY3QSGAoQc291cmNlX29iamVjdF9pZBgBIAEoCRIRCglvYmplY3RfaWQYAiABKAkivwEKEVBhc3RlQm9hcmRPYmplY3RzEhcKD3NvdXJjZV9ib2FyZF9pZBgBIAEoCRIcCg9zb3VyY2VfcmV2aXNpb24YAiABKARIAIgBARIzCgd0YXJnZXRzGAMgAygLMiIubHVtaW5nLnN0dWRpby52MS5QYXN0ZUJvYXJkT2JqZWN0EioKBWRlbHRhGAQgASgLMhsubHVtaW5nLnN0dWRpby52MS5Nb3ZlRGVsdGFCEgoQX3NvdXJjZV9yZXZpc2lvbiJQChlFZGl0Qm9hcmRHZW9tZXRyeVJlc3BvbnNlEjMKB3JlY2VpcHQYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlY2VpcHQitAYKGEVkaXRPYmplY3RDb250ZW50UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEhEKCW9iamVjdF9pZBgDIAEoCRIlChhleHBlY3RlZF9wYXlsb2FkX3ZlcnNpb24YBCABKARIAYgBARI1Cghkb2N1bWVudBgFIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuRG9jdW1lbnRQYXlsb2FkSAASKwoEdG9kbxgGIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuVG9kb0VkaXRzSAASLQoEdGV4dBgHIAEoCzIdLmx1bWluZy5zdHVkaW8udjEuVGV4dFBheWxvYWRIABIzCgV0YWJsZRgIIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuU2F2ZVRhYmxlQ29udGVudEgAEj0KDGVtYmVkX3NvdXJjZRgJIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuU2F2ZUVtYmVkU291cmNlQgIYAUgAEjsKC2VtYmVkX3N0YXRlGAogASgLMiAubHVtaW5nLnN0dWRpby52MS5TYXZlRW1iZWRTdGF0ZUICGAFIABI5CgdzdGlja2VyGAsgASgLMiYubHVtaW5nLnN0dWRpby52MS5TZWxlY3RTdGlja2VyQ29udGVudEgAEjAKBGNyb3AYDCABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkNyb3BCb2FyZEltYWdlSAASLwoEbGluaxgNIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuU2F2ZUJvYXJkTGlua0gAEjIKCnN2Z19zb3VyY2UYDyABKAsyHC5sdW1pbmcuc3R1ZGlvLnYxLlN2Z1BheWxvYWRIABJHChRjb252ZXJ0X2VtYmVkX3RvX3N2ZxgQIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQ29udmVydEVtYmVkVG9TdmdCAhgBSAASHgoRZGVsZXRlX2VtcHR5X3RleHQYDiABKAhIAogBAUIGCgRlZGl0QhsKGV9leHBlY3RlZF9wYXlsb2FkX3ZlcnNpb25CFAoSX2RlbGV0ZV9lbXB0eV90ZXh0IrEBChFDb252ZXJ0RW1iZWRUb1N2ZxIOCgZzb3VyY2UYASABKAkSJgoZZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbhgCIAEoBEgAiAEBEiUKGGV4cGVjdGVkX3NvdXJjZV9yZXZpc2lvbhgDIAEoBEgBiAEBOgIYAUIcChpfZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbkIbChlfZXhwZWN0ZWRfc291cmNlX3JldmlzaW9uIiwKDVNhdmVCb2FyZExpbmsSDQoFdGl0bGUYASABKAkSDAoEaHJlZhgCIAEoCSJ7ChBTYXZlVGFibGVDb250ZW50Ei0KBXRhYmxlGAEgASgLMh4ubHVtaW5nLnN0dWRpby52MS5UYWJsZVBheWxvYWQSOAoMd2lkdGhfY2hhbmdlGAIgASgLMiIubHVtaW5nLnN0dWRpby52MS5UYWJsZVdpZHRoQ2hhbmdlIjkKEFRhYmxlV2lkdGhDaGFuZ2USFgoOZXhwZWN0ZWRfd2lkdGgYASABKAESDQoFd2lkdGgYAiABKAEidgoPU2F2ZUVtYmVkU291cmNlEg0KBXRpdGxlGAEgASgJEgwKBGh0bWwYAiABKAkSJQoYZXhwZWN0ZWRfc291cmNlX3JldmlzaW9uGAMgASgESACIAQE6AhgBQhsKGV9leHBlY3RlZF9zb3VyY2VfcmV2aXNpb24iOwoOU2F2ZUVtYmVkU3RhdGUSJQoFc3RhdGUYASABKAsyFi5nb29nbGUucHJvdG9idWYuVmFsdWU6AhgBIk4KFFNlbGVjdFN0aWNrZXJDb250ZW50EhIKCnN0aWNrZXJfaWQYASABKAkSFQoIZmFsbGJhY2sYAiABKAlIAIgBAUILCglfZmFsbGJhY2sibgoOQ3JvcEJvYXJkSW1hZ2USKQoEY3JvcBgBIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuSW1hZ2VDcm9wEjEKDG5hdHVyYWxfc2l6ZRgCIAEoCzIbLmx1bWluZy5zdHVkaW8udjEuSW1hZ2VTaXplIjYKCVRvZG9FZGl0cxIpCgVlZGl0cxgBIAMoCzIaLmx1bWluZy5zdHVkaW8udjEuVG9kb0VkaXQi2wEKCFRvZG9FZGl0EhAKBnJlbmFtZRgBIAEoCUgAEjIKBmluc2VydBgCIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuSW5zZXJ0VG9kb0l0ZW1IABIyCgZ1cGRhdGUYAyABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLlVwZGF0ZVRvZG9JdGVtSAASGAoOZGVsZXRlX2l0ZW1faWQYBCABKAlIABIuCgRtb3ZlGAUgASgLMh4ubHVtaW5nLnN0dWRpby52MS5Nb3ZlVG9kb0l0ZW1IAEILCglvcGVyYXRpb24iVwoNVG9kb1BsYWNlbWVudBIPCgVmaXJzdBgBIAEoCEgAEhAKBmFwcGVuZBgCIAEoCEgAEhcKDWFmdGVyX2l0ZW1faWQYAyABKAlIAEIKCghwb3NpdGlvbiJuCg5JbnNlcnRUb2RvSXRlbRIoCgRpdGVtGAEgASgLMhoubHVtaW5nLnN0dWRpby52MS5Ub2RvSXRlbRIyCglwbGFjZW1lbnQYAiABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLlRvZG9QbGFjZW1lbnQivwEKDlVwZGF0ZVRvZG9JdGVtEg8KB2l0ZW1faWQYASABKAkSEQoEdGV4dBgCIAEoCUgBiAEBEhQKB2NoZWNrZWQYAyABKAhIAogBARI1Cgpzb3VyY2VfcmVmGAQgASgLMh8ubHVtaW5nLnN0dWRpby52MS5Ub2RvU291cmNlUmVmSAASFgoMY2xlYXJfc291cmNlGAUgASgISABCDwoNc291cmNlX2NoYW5nZUIHCgVfdGV4dEIKCghfY2hlY2tlZCJTCgxNb3ZlVG9kb0l0ZW0SDwoHaXRlbV9pZBgBIAEoCRIyCglwbGFjZW1lbnQYAiABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLlRvZG9QbGFjZW1lbnQiUAoZRWRpdE9iamVjdENvbnRlbnRSZXNwb25zZRIzCgdyZWNlaXB0GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZEVkaXRSZWNlaXB0IqcBChdBdHRhY2hCb2FyZEltYWdlUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEhEKCW9iamVjdF9pZBgDIAEoCRIUCgxkaXNwbGF5X25hbWUYBCABKAkSLAoIZ2VvbWV0cnkYBSABKAsyGi5sdW1pbmcuc3R1ZGlvLnYxLkdlb21ldHJ5Eg8KB2NvbnRlbnQYBiABKAwiTwoYQXR0YWNoQm9hcmRJbWFnZVJlc3BvbnNlEjMKB3JlY2VpcHQYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlY2VpcHQiuwEKF0F0dGFjaEJvYXJkVmlkZW9SZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSEQoJb2JqZWN0X2lkGAMgASgJEhQKDGRpc3BsYXlfbmFtZRgEIAEoCRIsCghnZW9tZXRyeRgFIAEoCzIaLmx1bWluZy5zdHVkaW8udjEuR2VvbWV0cnkSDwoHY29udGVudBgGIAEoDBISCgptZWRpYV90eXBlGAcgASgJIk8KGEF0dGFjaEJvYXJkVmlkZW9SZXNwb25zZRIzCgdyZWNlaXB0GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZEVkaXRSZWNlaXB0ImsKH1VwbG9hZEJvYXJkRG9jdW1lbnRJbWFnZVJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIRCglvYmplY3RfaWQYAyABKAkSDwoHY29udGVudBgEIAEoDCJ9CiBVcGxvYWRCb2FyZERvY3VtZW50SW1hZ2VSZXNwb25zZRIzCgdyZWNlaXB0GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZEVkaXRSZWNlaXB0EhYKCWFzc2V0X3VybBgCIAEoCUgAiAEBQgwKCl9hc3NldF91cmwifwoXUmV2ZXJzZUJvYXJkRWRpdFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIZCg9lZGl0X2NvbW1hbmRfaWQYAyABKAlIABIZCg9tb3ZlX2NvbW1hbmRfaWQYBCABKAlIAEIICgZzb3VyY2UiTwoYUmV2ZXJzZUJvYXJkRWRpdFJlc3BvbnNlEjMKB3JlY2VpcHQYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlY2VpcHQi7AEKEEJvYXJkRWRpdFJlY2VpcHQSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRI1CgdhcHBsaWVkGAMgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZEVkaXRBcHBsaWVkSAASNwoIY29uZmxpY3QYBCABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdENvbmZsaWN0SAASNwoIcmVqZWN0ZWQYBSABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlamVjdGVkSABCCQoHb3V0Y29tZSLFAgoQQm9hcmRFZGl0QXBwbGllZBIbCg5ib2FyZF9yZXZpc2lvbhgBIAEoBEgAiAEBEjkKD2NoYW5nZWRfb2JqZWN0cxgCIAMoCzIgLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0TWV0YWRhdGESGgoScmVtb3ZlZF9vYmplY3RfaWRzGAMgAygJEhQKDG9iamVjdF9vcmRlchgEIAMoCRI/ChBjaGFuZ2VkX3BheWxvYWRzGAUgAygLMiUubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkUmVzdWx0EhcKD2RldGFpbHNfZXhwaXJlZBgGIAEoCBI6Cg1jdXN0b21fY29sb3JzGAcgASgLMiMubHVtaW5nLnN0dWRpby52MS5Cb2FyZEN1c3RvbUNvbG9yc0IRCg9fYm9hcmRfcmV2aXNpb24ivwEKEUJvYXJkRWRpdENvbmZsaWN0EhsKDmJvYXJkX3JldmlzaW9uGAEgASgESACIAQESOQoPY3VycmVudF9vYmplY3RzGAIgAygLMiAubHVtaW5nLnN0dWRpby52MS5PYmplY3RNZXRhZGF0YRI/ChBjdXJyZW50X3BheWxvYWRzGAMgAygLMiUubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkUmVzdWx0QhEKD19ib2FyZF9yZXZpc2lvbiJPChFCb2FyZEVkaXRSZWplY3RlZBI6CgZyZWFzb24YASABKA4yKi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlamVjdGlvblJlYXNvbiJCChpHZXRCb2FyZEVkaXRSZWNlaXB0UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJIlIKG0dldEJvYXJkRWRpdFJlY2VpcHRSZXNwb25zZRIzCgdyZWNlaXB0GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZEVkaXRSZWNlaXB0Kp4BChJCb2FyZFRyYW5zZm9ybUtpbmQSJAogQk9BUkRfVFJBTlNGT1JNX0tJTkRfVU5TUEVDSUZJRUQQABIfChtCT0FSRF9UUkFOU0ZPUk1fS0lORF9SRVNJWkUQARIfChtCT0FSRF9UUkFOU0ZPUk1fS0lORF9ST1RBVEUQAhIgChxCT0FSRF9UUkFOU0ZPUk1fS0lORF9DT05ORUNUEAMqxAEKE0JvYXJkTGF5ZXJEaXJlY3Rpb24SJQohQk9BUkRfTEFZRVJfRElSRUNUSU9OX1VOU1BFQ0lGSUVEEAASIQodQk9BUkRfTEFZRVJfRElSRUNUSU9OX0ZPUldBUkQQARIiCh5CT0FSRF9MQVlFUl9ESVJFQ1RJT05fQkFDS1dBUkQQAhIfChtCT0FSRF9MQVlFUl9ESVJFQ1RJT05fRlJPTlQQAxIeChpCT0FSRF9MQVlFUl9ESVJFQ1RJT05fQkFDSxAEKpsCChJCb2FyZEFycmFuZ2VQcmVzZXQSJAogQk9BUkRfQVJSQU5HRV9QUkVTRVRfVU5TUEVDSUZJRUQQABIdChlCT0FSRF9BUlJBTkdFX1BSRVNFVF9USURZEAESHQoZQk9BUkRfQVJSQU5HRV9QUkVTRVRfTEVGVBACEiAKHEJPQVJEX0FSUkFOR0VfUFJFU0VUX0hDRU5URVIQAxIeChpCT0FSRF9BUlJBTkdFX1BSRVNFVF9SSUdIVBAEEhwKGEJPQVJEX0FSUkFOR0VfUFJFU0VUX1RPUBAFEiAKHEJPQVJEX0FSUkFOR0VfUFJFU0VUX1ZDRU5URVIQBhIfChtCT0FSRF9BUlJBTkdFX1BSRVNFVF9CT1RUT00QByrfBAoYQm9hcmRFZGl0UmVqZWN0aW9uUmVhc29uEisKJ0JPQVJEX0VESVRfUkVKRUNUSU9OX1JFQVNPTl9VTlNQRUNJRklFRBAAEikKJUJPQVJEX0VESVRfUkVKRUNUSU9OX1JFQVNPTl9GT1JCSURERU4QARIsCihCT0FSRF9FRElUX1JFSkVDVElPTl9SRUFTT05fSU5WQUxJRF9FRElUEAISMAosQk9BUkRfRURJVF9SRUpFQ1RJT05fUkVBU09OX09CSkVDVF9OT1RfRk9VTkQQAxIvCitCT0FSRF9FRElUX1JFSkVDVElPTl9SRUFTT05fR0VPTUVUUllfTE9DS0VEEAQSMAosQk9BUkRfRURJVF9SRUpFQ1RJT05fUkVBU09OX0NPTU1BTkRfSURfUkVVU0UQBRIwCixCT0FSRF9FRElUX1JFSkVDVElPTl9SRUFTT05fVU5TVVBQT1JURURfS0lORBAGEjMKL0JPQVJEX0VESVRfUkVKRUNUSU9OX1JFQVNPTl9WRVJTSU9OX1VOQVZBSUxBQkxFEAcSKQolQk9BUkRfRURJVF9SRUpFQ1RJT05fUkVBU09OX1RPT19MQVJHRRAIEi0KKUJPQVJEX0VESVRfUkVKRUNUSU9OX1JFQVNPTl9JTlZBTElEX0lNQUdFEAkSLQopQk9BUkRfRURJVF9SRUpFQ1RJT05fUkVBU09OX0lOVkFMSURfVklERU8QChI4CjBCT0FSRF9FRElUX1JFSkVDVElPTl9SRUFTT05fSU5MSU5FX0hUTUxfUkVTT1VSQ0UQCxoCCAEypwYKEEJvYXJkRWRpdFNlcnZpY2USbAoRRWRpdEJvYXJkR2VvbWV0cnkSKi5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZEdlb21ldHJ5UmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuRWRpdEJvYXJkR2VvbWV0cnlSZXNwb25zZRJsChFFZGl0T2JqZWN0Q29udGVudBIqLmx1bWluZy5zdHVkaW8udjEuRWRpdE9iamVjdENvbnRlbnRSZXF1ZXN0GisubHVtaW5nLnN0dWRpby52MS5FZGl0T2JqZWN0Q29udGVudFJlc3BvbnNlEmkKEEF0dGFjaEJvYXJkSW1hZ2USKS5sdW1pbmcuc3R1ZGlvLnYxLkF0dGFjaEJvYXJkSW1hZ2VSZXF1ZXN0GioubHVtaW5nLnN0dWRpby52MS5BdHRhY2hCb2FyZEltYWdlUmVzcG9uc2USaQoQQXR0YWNoQm9hcmRWaWRlbxIpLmx1bWluZy5zdHVkaW8udjEuQXR0YWNoQm9hcmRWaWRlb1JlcXVlc3QaKi5sdW1pbmcuc3R1ZGlvLnYxLkF0dGFjaEJvYXJkVmlkZW9SZXNwb25zZRKBAQoYVXBsb2FkQm9hcmREb2N1bWVudEltYWdlEjEubHVtaW5nLnN0dWRpby52MS5VcGxvYWRCb2FyZERvY3VtZW50SW1hZ2VSZXF1ZXN0GjIubHVtaW5nLnN0dWRpby52MS5VcGxvYWRCb2FyZERvY3VtZW50SW1hZ2VSZXNwb25zZRJpChBSZXZlcnNlQm9hcmRFZGl0EikubHVtaW5nLnN0dWRpby52MS5SZXZlcnNlQm9hcmRFZGl0UmVxdWVzdBoqLmx1bWluZy5zdHVkaW8udjEuUmV2ZXJzZUJvYXJkRWRpdFJlc3BvbnNlEnIKE0dldEJvYXJkRWRpdFJlY2VpcHQSLC5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkRWRpdFJlY2VpcHRSZXF1ZXN0Gi0ubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZEVkaXRSZWNlaXB0UmVzcG9uc2ViBnByb3RvMw", [file_google_protobuf_struct, file_luming_studio_v1_whiteboard_payload, file_luming_studio_v1_whiteboard_scene, file_luming_studio_v1_whiteboard_service]);
var BoardTransformKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_edits, 0);
var BoardTransformKind = /* @__PURE__ */ tsEnum(BoardTransformKindSchema);
var BoardLayerDirectionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_edits, 1);
var BoardLayerDirection = /* @__PURE__ */ tsEnum(BoardLayerDirectionSchema);
var BoardArrangePresetSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_edits, 2);
var BoardArrangePreset = /* @__PURE__ */ tsEnum(BoardArrangePresetSchema);
var BoardEditRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_edits, 3);
var BoardEditRejectionReason = /* @__PURE__ */ tsEnum(BoardEditRejectionReasonSchema);
var BoardEditService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_whiteboard_edits, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/board_suggestion_service_pb.js
var file_luming_studio_v1_board_suggestion_service = /* @__PURE__ */ fileDesc("Ci9sdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX3N1Z2dlc3Rpb25fc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSIqChRCb2FyZFJldmlld1NlbGVjdGlvbhISCgpvYmplY3RfaWRzGAEgAygJIu0BCh5DcmVhdGVCb2FyZFJldmlld1NvdXJjZVJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRI7CglzZWxlY3Rpb24YAyABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUmV2aWV3U2VsZWN0aW9uSAASHAoSZmVlZGJhY2tfdGhyZWFkX2lkGAQgASgJSAASJAoXZXhwZWN0ZWRfYm9hcmRfcmV2aXNpb24YBSABKARIAYgBAUIICgZvcmlnaW5CGgoYX2V4cGVjdGVkX2JvYXJkX3JldmlzaW9uIrwCChFCb2FyZFJldmlld1NvdXJjZRIRCglzb3VyY2VfaWQYASABKAkSEAoIYm9hcmRfaWQYAiABKAkSJAoXY2FwdHVyZWRfYm9hcmRfcmV2aXNpb24YAyABKARIAIgBARISCgpvYmplY3RfaWRzGAQgAygJEh8KEmZlZWRiYWNrX3RocmVhZF9pZBgFIAEoCUgBiAEBEjQKB3RhcmdldHMYBiADKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUmV2aWV3VGFyZ2V0EiMKFnRhcmdldHNfYm9hcmRfcmV2aXNpb24YByABKARIAogBAUIaChhfY2FwdHVyZWRfYm9hcmRfcmV2aXNpb25CFQoTX2ZlZWRiYWNrX3RocmVhZF9pZEIZChdfdGFyZ2V0c19ib2FyZF9yZXZpc2lvbiLIAQoRQm9hcmRSZXZpZXdUYXJnZXQSEQoJb2JqZWN0X2lkGAEgASgJEgwKBGtpbmQYAiABKAkSHQoQZ2VvbWV0cnlfdmVyc2lvbhgDIAEoBEgAiAEBEhwKD3BheWxvYWRfdmVyc2lvbhgEIAEoBEgBiAEBEiwKCGdlb21ldHJ5GAUgASgLMhoubHVtaW5nLnN0dWRpby52MS5HZW9tZXRyeUITChFfZ2VvbWV0cnlfdmVyc2lvbkISChBfcGF5bG9hZF92ZXJzaW9uIlYKH0NyZWF0ZUJvYXJkUmV2aWV3U291cmNlUmVzcG9uc2USMwoGc291cmNlGAEgASgLMiMubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJldmlld1NvdXJjZSKvAgoaQm9hcmRTdWdnZXN0aW9uT3B0aW9uSW5wdXQSEQoJb3B0aW9uX2lkGAEgASgJEg0KBWxhYmVsGAIgASgJEhgKC2Rlc2NyaXB0aW9uGAMgASgJSAGIAQESPgoIZ2VvbWV0cnkYBCABKAsyKi5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRCb2FyZEdlb21ldHJ5UmVxdWVzdEgAEj0KB2NvbnRlbnQYBSABKAsyKi5sdW1pbmcuc3R1ZGlvLnYxLkVkaXRPYmplY3RDb250ZW50UmVxdWVzdEgAEj4KCm9wZXJhdGlvbnMYBiADKAsyKi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbkVkaXRJbnB1dEIGCgRlZGl0Qg4KDF9kZXNjcmlwdGlvbiKhAQoYQm9hcmRTdWdnZXN0aW9uRWRpdElucHV0Ej4KCGdlb21ldHJ5GAEgASgLMioubHVtaW5nLnN0dWRpby52MS5FZGl0Qm9hcmRHZW9tZXRyeVJlcXVlc3RIABI9Cgdjb250ZW50GAIgASgLMioubHVtaW5nLnN0dWRpby52MS5FZGl0T2JqZWN0Q29udGVudFJlcXVlc3RIAEIGCgRlZGl0IqsBChxTdWJtaXRCb2FyZFN1Z2dlc3Rpb25SZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSEQoJc291cmNlX2lkGAMgASgJEhMKC29ic2VydmF0aW9uGAQgASgJEj0KB29wdGlvbnMYBSADKAsyLC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbk9wdGlvbklucHV0ImMKFUJvYXJkU3VnZ2VzdGlvbk9wdGlvbhIRCglvcHRpb25faWQYASABKAkSDQoFbGFiZWwYAiABKAkSGAoLZGVzY3JpcHRpb24YAyABKAlIAIgBAUIOCgxfZGVzY3JpcHRpb24i/gIKD0JvYXJkU3VnZ2VzdGlvbhITCgtwcm9wb3NhbF9pZBgBIAEoCRIRCglzb3VyY2VfaWQYAiABKAkSEwoLb2JzZXJ2YXRpb24YAyABKAkSHQoQcHJvcG9zYWxfdmVyc2lvbhgEIAEoBEgAiAEBEhkKEWV4cGlyZXNfYXRfbWlsbGlzGAUgASgEEjgKB29wdGlvbnMYBiADKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbk9wdGlvbhIfChJhY2NlcHRlZF9vcHRpb25faWQYByABKAlIAYgBARIkChdhY2NlcHRlZF9ib2FyZF9yZXZpc2lvbhgIIAEoBEgCiAEBEhAKCHJlamVjdGVkGAkgASgIEhkKEWFjdGl2ZV9vcHRpb25faWRzGAogAygJQhMKEV9wcm9wb3NhbF92ZXJzaW9uQhUKE19hY2NlcHRlZF9vcHRpb25faWRCGgoYX2FjY2VwdGVkX2JvYXJkX3JldmlzaW9uIlYKHVN1Ym1pdEJvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEjUKCnN1Z2dlc3Rpb24YASABKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbiJ2ChtMaXN0Qm9hcmRTdWdnZXN0aW9uc1JlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSDQoFbGltaXQYAiABKA0SHwoSYmVmb3JlX3Byb3Bvc2FsX2lkGAMgASgJSACIAQFCFQoTX2JlZm9yZV9wcm9wb3NhbF9pZCKWAQocTGlzdEJvYXJkU3VnZ2VzdGlvbnNSZXNwb25zZRI0Cglwcm9wb3NhbHMYASADKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbhIkChduZXh0X2JlZm9yZV9wcm9wb3NhbF9pZBgCIAEoCUgAiAEBQhoKGF9uZXh0X2JlZm9yZV9wcm9wb3NhbF9pZCKfAQodUHJldmlld0JvYXJkU3VnZ2VzdGlvblJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEwoLcHJvcG9zYWxfaWQYAiABKAkSEQoJb3B0aW9uX2lkGAMgASgJEiYKGWV4cGVjdGVkX3Byb3Bvc2FsX3ZlcnNpb24YBCABKARIAIgBAUIcChpfZXhwZWN0ZWRfcHJvcG9zYWxfdmVyc2lvbiL2AQoWQm9hcmRTdWdnZXN0aW9uUHJldmlldxIbCg5ib2FyZF9yZXZpc2lvbhgBIAEoBEgAiAEBEjkKD2NoYW5nZWRfb2JqZWN0cxgCIAMoCzIgLmx1bWluZy5zdHVkaW8udjEuT2JqZWN0TWV0YWRhdGESGgoScmVtb3ZlZF9vYmplY3RfaWRzGAMgAygJEhQKDG9iamVjdF9vcmRlchgEIAMoCRI/ChBjaGFuZ2VkX3BheWxvYWRzGAUgAygLMiUubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkUmVzdWx0QhEKD19ib2FyZF9yZXZpc2lvbiLZAQoeUHJldmlld0JvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEjsKB3ByZXZpZXcYASABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvblByZXZpZXdIABI3Cghjb25mbGljdBgCIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFZGl0Q29uZmxpY3RIABI3CghyZWplY3RlZBgDIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFZGl0UmVqZWN0ZWRIAEIICgZyZXN1bHQisgEKHEFjY2VwdEJvYXJkU3VnZ2VzdGlvblJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEwoLcHJvcG9zYWxfaWQYAiABKAkSEQoJb3B0aW9uX2lkGAMgASgJEiYKGWV4cGVjdGVkX3Byb3Bvc2FsX3ZlcnNpb24YBCABKARIAIgBARISCgpjb21tYW5kX2lkGAUgASgJQhwKGl9leHBlY3RlZF9wcm9wb3NhbF92ZXJzaW9uIlQKHUFjY2VwdEJvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEjMKB3JlY2VpcHQYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlY2VpcHQi7gEKIUNob29zZUFnZW50Qm9hcmRTdWdnZXN0aW9uUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIQCghhZ2VudF9pZBgCIAEoCRIPCgd0YXNrX2lkGAMgASgJEhIKCmdlbmVyYXRpb24YBCABKAkSEgoKY29tbWFuZF9pZBgFIAEoCRITCgtwcm9wb3NhbF9pZBgGIAEoCRIRCglvcHRpb25faWQYByABKAkSJgoZZXhwZWN0ZWRfcHJvcG9zYWxfdmVyc2lvbhgIIAEoBEgAiAEBQhwKGl9leHBlY3RlZF9wcm9wb3NhbF92ZXJzaW9uIlkKIkNob29zZUFnZW50Qm9hcmRTdWdnZXN0aW9uUmVzcG9uc2USMwoHcmVjZWlwdBgBIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFZGl0UmVjZWlwdCKfAQocUmVqZWN0Qm9hcmRTdWdnZXN0aW9uUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRITCgtwcm9wb3NhbF9pZBgCIAEoCRImChlleHBlY3RlZF9wcm9wb3NhbF92ZXJzaW9uGAMgASgESACIAQESEgoKY29tbWFuZF9pZBgEIAEoCUIcChpfZXhwZWN0ZWRfcHJvcG9zYWxfdmVyc2lvbiJWCh1SZWplY3RCb2FyZFN1Z2dlc3Rpb25SZXNwb25zZRI1CgpzdWdnZXN0aW9uGAEgASgLMiEubHVtaW5nLnN0dWRpby52MS5Cb2FyZFN1Z2dlc3Rpb24yhAcKFkJvYXJkU3VnZ2VzdGlvblNlcnZpY2USfgoXQ3JlYXRlQm9hcmRSZXZpZXdTb3VyY2USMC5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZUJvYXJkUmV2aWV3U291cmNlUmVxdWVzdBoxLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlQm9hcmRSZXZpZXdTb3VyY2VSZXNwb25zZRJ4ChVTdWJtaXRCb2FyZFN1Z2dlc3Rpb24SLi5sdW1pbmcuc3R1ZGlvLnYxLlN1Ym1pdEJvYXJkU3VnZ2VzdGlvblJlcXVlc3QaLy5sdW1pbmcuc3R1ZGlvLnYxLlN1Ym1pdEJvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEnUKFExpc3RCb2FyZFN1Z2dlc3Rpb25zEi0ubHVtaW5nLnN0dWRpby52MS5MaXN0Qm9hcmRTdWdnZXN0aW9uc1JlcXVlc3QaLi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RCb2FyZFN1Z2dlc3Rpb25zUmVzcG9uc2USewoWUHJldmlld0JvYXJkU3VnZ2VzdGlvbhIvLmx1bWluZy5zdHVkaW8udjEuUHJldmlld0JvYXJkU3VnZ2VzdGlvblJlcXVlc3QaMC5sdW1pbmcuc3R1ZGlvLnYxLlByZXZpZXdCb2FyZFN1Z2dlc3Rpb25SZXNwb25zZRJ4ChVBY2NlcHRCb2FyZFN1Z2dlc3Rpb24SLi5sdW1pbmcuc3R1ZGlvLnYxLkFjY2VwdEJvYXJkU3VnZ2VzdGlvblJlcXVlc3QaLy5sdW1pbmcuc3R1ZGlvLnYxLkFjY2VwdEJvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEocBChpDaG9vc2VBZ2VudEJvYXJkU3VnZ2VzdGlvbhIzLmx1bWluZy5zdHVkaW8udjEuQ2hvb3NlQWdlbnRCb2FyZFN1Z2dlc3Rpb25SZXF1ZXN0GjQubHVtaW5nLnN0dWRpby52MS5DaG9vc2VBZ2VudEJvYXJkU3VnZ2VzdGlvblJlc3BvbnNlEngKFVJlamVjdEJvYXJkU3VnZ2VzdGlvbhIuLmx1bWluZy5zdHVkaW8udjEuUmVqZWN0Qm9hcmRTdWdnZXN0aW9uUmVxdWVzdBovLmx1bWluZy5zdHVkaW8udjEuUmVqZWN0Qm9hcmRTdWdnZXN0aW9uUmVzcG9uc2ViBnByb3RvMw", [file_luming_studio_v1_whiteboard_edits, file_luming_studio_v1_whiteboard_scene, file_luming_studio_v1_whiteboard_service]);
var BoardSuggestionService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_suggestion_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/feedback_service_pb.js
var file_luming_studio_v1_feedback_service = /* @__PURE__ */ fileDesc("CidsdW1pbmcvc3R1ZGlvL3YxL2ZlZWRiYWNrX3NlcnZpY2UucHJvdG8SEGx1bWluZy5zdHVkaW8udjEiJQoNRmVlZGJhY2tQb2ludBIJCgF4GAEgASgBEgkKAXkYAiABKAEicgoTRmVlZGJhY2tPYmplY3RQb2ludBIRCglvYmplY3RfaWQYASABKAkSCQoBdRgCIAEoARIJCgF2GAMgASgBEh0KEGdlb21ldHJ5X3ZlcnNpb24YBCABKARIAIgBAUITChFfZ2VvbWV0cnlfdmVyc2lvbiKPAQoURmVlZGJhY2tTb3VyY2VPYmplY3QSEQoJb2JqZWN0X2lkGAEgASgJEh0KEGdlb21ldHJ5X3ZlcnNpb24YAiABKARIAIgBARIcCg9wYXlsb2FkX3ZlcnNpb24YAyABKARIAYgBAUITChFfZ2VvbWV0cnlfdmVyc2lvbkISChBfcGF5bG9hZF92ZXJzaW9uIkUKDkZlZWRiYWNrQm91bmRzEgkKAXgYASABKAESCQoBeRgCIAEoARINCgV3aWR0aBgDIAEoARIOCgZoZWlnaHQYBCABKAEi9QEKFkZlZWRiYWNrU2VsZWN0aW9uUG9pbnQSLgoFcG9pbnQYASABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrUG9pbnQSMAoGYm91bmRzGAIgASgLMiAubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0JvdW5kcxI3CgdvYmplY3RzGAMgAygLMiYubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1NvdXJjZU9iamVjdBIkChdleHBlY3RlZF9ib2FyZF9yZXZpc2lvbhgEIAEoBEgAiAEBQhoKGF9leHBlY3RlZF9ib2FyZF9yZXZpc2lvbiIrChZGZWVkYmFja0RvY3VtZW50QW5jaG9yEhEKCWJsb2NrX2lkcxgBIAMoCSJcChJGZWVkYmFja0h0bWxBbmNob3ISEAoIbm9kZV9pZHMYASADKAkSHAoPc291cmNlX3JldmlzaW9uGAIgASgESACIAQE6AhgBQhIKEF9zb3VyY2VfcmV2aXNpb24iwAIKFEZlZWRiYWNrQ29udGVudFBvaW50EhEKCW9iamVjdF9pZBgBIAEoCRIJCgF1GAIgASgBEgkKAXYYAyABKAESHQoQZ2VvbWV0cnlfdmVyc2lvbhgEIAEoBEgBiAEBEhwKD3BheWxvYWRfdmVyc2lvbhgFIAEoBEgCiAEBEjwKCGRvY3VtZW50GAYgASgLMigubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0RvY3VtZW50QW5jaG9ySAASFgoMdG9kb19pdGVtX2lkGAcgASgJSAASOAoEaHRtbBgIIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tIdG1sQW5jaG9yQgIYAUgAQgkKB2NvbnRlbnRCEwoRX2dlb21ldHJ5X3ZlcnNpb25CEgoQX3BheWxvYWRfdmVyc2lvbiKXAgoURmVlZGJhY2tBbmNob3JUYXJnZXQSNgoLYm9hcmRfcG9pbnQYASABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrUG9pbnRIABI9CgxvYmplY3RfcG9pbnQYAiABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrT2JqZWN0UG9pbnRIABI/Cg1jb250ZW50X3BvaW50GAMgASgLMiYubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0NvbnRlbnRQb2ludEgAEj0KCXNlbGVjdGlvbhgEIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tTZWxlY3Rpb25Qb2ludEgAQggKBnRhcmdldCJ6ChRGZWVkYmFja0Zyb3plbk9iamVjdBIMCgRraW5kGAEgASgJEg0KBWxhYmVsGAIgASgJEgkKAXgYAyABKAESCQoBeRgEIAEoARINCgV3aWR0aBgFIAEoARIOCgZoZWlnaHQYBiABKAESEAoIcm90YXRpb24YByABKAEiiQEKFEZlZWRiYWNrRnJvemVuVGFyZ2V0EjkKCXJlZmVyZW5jZRgBIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tTb3VyY2VPYmplY3QSNgoGb2JqZWN0GAIgASgLMiYubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0Zyb3plbk9iamVjdCLlAgoORmVlZGJhY2tBbmNob3ISNgoGdGFyZ2V0GAEgASgLMiYubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0FuY2hvclRhcmdldBIdChVzb3VyY2VfYm9hcmRfcmV2aXNpb24YAiABKAQSNQoMZnJvemVuX3BvaW50GAMgASgLMh8ubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1BvaW50Ej0KDWZyb3plbl9vYmplY3QYBCABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrRnJvemVuT2JqZWN0EhYKDnRhcmdldF9taXNzaW5nGAUgASgIEhsKDmZyb3plbl9leGNlcnB0GAYgASgJSACIAQESPgoOZnJvemVuX3RhcmdldHMYByADKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrRnJvemVuVGFyZ2V0QhEKD19mcm96ZW5fZXhjZXJwdCLrAQoPRmVlZGJhY2tNZXNzYWdlEhIKCm1lc3NhZ2VfaWQYASABKAkSFwoPYXV0aG9yX2FjdG9yX2lkGAIgASgJEhoKEmF1dGhvcmVkX2J5X3ZpZXdlchgDIAEoCBIMCgR0ZXh0GAQgASgJEhkKEWNyZWF0ZWRfYXRfbWlsbGlzGAUgASgEEhkKEXVwZGF0ZWRfYXRfbWlsbGlzGAYgASgEEg8KB3ZlcnNpb24YByABKAQSEAoIY2FuX2VkaXQYCCABKAgSGAoLYXV0aG9yX25hbWUYCSABKAlIAIgBAUIOCgxfYXV0aG9yX25hbWUi4wIKDkZlZWRiYWNrVGhyZWFkEhEKCXRocmVhZF9pZBgBIAEoCRI2CgZzdGF0dXMYAiABKA4yJi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrVGhyZWFkU3RhdHVzEjAKBmFuY2hvchgDIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tBbmNob3ISMAoFZmlyc3QYBCABKAsyIS5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrTWVzc2FnZRIPCgd2ZXJzaW9uGAUgASgEEhkKEXVwZGF0ZWRfYXRfbWlsbGlzGAYgASgEEhMKC3JlcGx5X2NvdW50GAcgASgNEhMKC2Nhbl9yZXNvbHZlGAggASgIEhIKCmNhbl9kZWxldGUYCSABKAgSOAoKYXR0YWNobWVudBgKIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tBdHRhY2htZW50InoKEkZlZWRiYWNrQXR0YWNobWVudBISCgpyZXF1ZXN0X2lkGAEgASgJEjgKBXN0YXRlGAIgASgOMikubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0F0dGFjaG1lbnRTdGF0ZRIWCg50aHJlYWRfdmVyc2lvbhgDIAEoBCL7AQoSTGlzdFRocmVhZHNSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhEKCXBhZ2Vfc2l6ZRgCIAEoDRITCgZjdXJzb3IYAyABKAlIAIgBARI2CgZzdGF0dXMYBCABKA4yJi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrVGhyZWFkU3RhdHVzEhwKD2F1dGhvcl9hY3Rvcl9pZBgFIAEoCUgBiAEBEhoKEmF1dGhvcmVkX2J5X3ZpZXdlchgGIAEoCBIaChJwZW5kaW5nX2F0dGFjaG1lbnQYByABKAhCCQoHX2N1cnNvckISChBfYXV0aG9yX2FjdG9yX2lkIoUBChNMaXN0VGhyZWFkc1Jlc3BvbnNlEjEKB3RocmVhZHMYASADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrVGhyZWFkEhgKC25leHRfY3Vyc29yGAIgASgJSACIAQESEQoJY2FuX3dyaXRlGAMgASgIQg4KDF9uZXh0X2N1cnNvciJqChBHZXRUaHJlYWRSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhEKCXRocmVhZF9pZBgCIAEoCRIRCglwYWdlX3NpemUYAyABKA0SEwoGY3Vyc29yGAQgASgJSACIAQFCCQoHX2N1cnNvciK2AQoRR2V0VGhyZWFkUmVzcG9uc2USMAoGdGhyZWFkGAEgASgLMiAubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1RocmVhZBIyCgdyZXBsaWVzGAIgAygLMiEubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja01lc3NhZ2USGAoLbmV4dF9jdXJzb3IYAyABKAlIAIgBARIRCgljYW5fd3JpdGUYBCABKAhCDgoMX25leHRfY3Vyc29yIlYKDkZlZWRiYWNrQ3JlYXRlEjYKBmFuY2hvchgBIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tBbmNob3JUYXJnZXQSDAoEdGV4dBgCIAEoCSIwCg1GZWVkYmFja1JlcGx5EhEKCXRocmVhZF9pZBgBIAEoCRIMCgR0ZXh0GAIgASgJIocBCgxGZWVkYmFja0VkaXQSEQoJdGhyZWFkX2lkGAEgASgJEhIKCm1lc3NhZ2VfaWQYAiABKAkSJQoYZXhwZWN0ZWRfbWVzc2FnZV92ZXJzaW9uGAMgASgESACIAQESDAoEdGV4dBgEIAEoCUIbChlfZXhwZWN0ZWRfbWVzc2FnZV92ZXJzaW9uImsKFEZlZWRiYWNrVGhyZWFkQ2hhbmdlEhEKCXRocmVhZF9pZBgBIAEoCRIkChdleHBlY3RlZF90aHJlYWRfdmVyc2lvbhgCIAEoBEgAiAEBQhoKGF9leHBlY3RlZF90aHJlYWRfdmVyc2lvbiJwChlGZWVkYmFja1JlcXVlc3RBdHRhY2htZW50EhEKCXRocmVhZF9pZBgBIAEoCRIkChdleHBlY3RlZF90aHJlYWRfdmVyc2lvbhgCIAEoBEgAiAEBQhoKGF9leHBlY3RlZF90aHJlYWRfdmVyc2lvbiJkChdGZWVkYmFja0F0dGFjaG1lbnRDbGFpbRIRCgl0aHJlYWRfaWQYASABKAkSEgoKcmVxdWVzdF9pZBgCIAEoCRIVCghjbGFpbV9pZBgDIAEoCUgAiAEBQgsKCV9jbGFpbV9pZCJUChlGZWVkYmFja0F0dGFjaG1lbnRDb25maXJtEhEKCXRocmVhZF9pZBgBIAEoCRISCgpyZXF1ZXN0X2lkGAIgASgJEhAKCGNsYWltX2lkGAMgASgJIrgFChRBcHBseUZlZWRiYWNrUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEjIKBmNyZWF0ZRgDIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tDcmVhdGVIABIwCgVyZXBseRgEIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tSZXBseUgAEi4KBGVkaXQYBSABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrRWRpdEgAEjkKB3Jlc29sdmUYBiABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrVGhyZWFkQ2hhbmdlSAASOAoGcmVvcGVuGAcgASgLMiYubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1RocmVhZENoYW5nZUgAEjgKBmRlbGV0ZRgIIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tUaHJlYWRDaGFuZ2VIABJJChJyZXF1ZXN0X2F0dGFjaG1lbnQYCSABKAsyKy5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrUmVxdWVzdEF0dGFjaG1lbnRIABJFChBjbGFpbV9hdHRhY2htZW50GAogASgLMikubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja0F0dGFjaG1lbnRDbGFpbUgAEkkKEmNvbmZpcm1fYXR0YWNobWVudBgLIAEoCzIrLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tBdHRhY2htZW50Q29uZmlybUgAEksKFnJlc2V0X2F0dGFjaG1lbnRfY2xhaW0YDCABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrQXR0YWNobWVudENsYWltSABCCwoJb3BlcmF0aW9uIksKFUFwcGx5RmVlZGJhY2tSZXNwb25zZRIyCgdyZWNlaXB0GAEgASgLMiEubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1JlY2VpcHQipwEKD0ZlZWRiYWNrQXBwbGllZBIRCgl0aHJlYWRfaWQYASABKAkSFgoOdGhyZWFkX3ZlcnNpb24YAiABKAQSFwoKbWVzc2FnZV9pZBgDIAEoCUgAiAEBEhwKD21lc3NhZ2VfdmVyc2lvbhgEIAEoBEgBiAEBEg8KB2RlbGV0ZWQYBSABKAhCDQoLX21lc3NhZ2VfaWRCEgoQX21lc3NhZ2VfdmVyc2lvbiJ/ChBGZWVkYmFja1JlamVjdGVkEjkKBnJlYXNvbhgBIAEoDjIpLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tSZWplY3Rpb25SZWFzb24SHAoPY3VycmVudF92ZXJzaW9uGAIgASgESACIAQFCEgoQX2N1cnJlbnRfdmVyc2lvbiKwAQoPRmVlZGJhY2tSZWNlaXB0EhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSNAoHYXBwbGllZBgDIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuRmVlZGJhY2tBcHBsaWVkSAASNgoIcmVqZWN0ZWQYBCABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrUmVqZWN0ZWRIAEIJCgdvdXRjb21lIkEKGUdldEZlZWRiYWNrUmVjZWlwdFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCSIwChpGZWVkYmFja1JlY2VpcHROb3RSZWNvcmRlZBISCgpjb21tYW5kX2lkGAEgASgJIqIBChpHZXRGZWVkYmFja1JlY2VpcHRSZXNwb25zZRI0CgdyZWNlaXB0GAEgASgLMiEubHVtaW5nLnN0dWRpby52MS5GZWVkYmFja1JlY2VpcHRIABJECgxub3RfcmVjb3JkZWQYAiABKAsyLC5sdW1pbmcuc3R1ZGlvLnYxLkZlZWRiYWNrUmVjZWlwdE5vdFJlY29yZGVkSABCCAoGcmVzdWx0KoQBChRGZWVkYmFja1RocmVhZFN0YXR1cxImCiJGRUVEQkFDS19USFJFQURfU1RBVFVTX1VOU1BFQ0lGSUVEEAASHwobRkVFREJBQ0tfVEhSRUFEX1NUQVRVU19PUEVOEAESIwofRkVFREJBQ0tfVEhSRUFEX1NUQVRVU19SRVNPTFZFRBACKroBChdGZWVkYmFja0F0dGFjaG1lbnRTdGF0ZRIpCiVGRUVEQkFDS19BVFRBQ0hNRU5UX1NUQVRFX1VOU1BFQ0lGSUVEEAASJQohRkVFREJBQ0tfQVRUQUNITUVOVF9TVEFURV9QRU5ESU5HEAESJQohRkVFREJBQ0tfQVRUQUNITUVOVF9TVEFURV9DTEFJTUVEEAISJgoiRkVFREJBQ0tfQVRUQUNITUVOVF9TVEFURV9BVFRBQ0hFRBADKq8DChdGZWVkYmFja1JlamVjdGlvblJlYXNvbhIpCiVGRUVEQkFDS19SRUpFQ1RJT05fUkVBU09OX1VOU1BFQ0lGSUVEEAASKgomRkVFREJBQ0tfUkVKRUNUSU9OX1JFQVNPTl9JTlZBTElEX1RFWFQQARIsCihGRUVEQkFDS19SRUpFQ1RJT05fUkVBU09OX0lOVkFMSURfQU5DSE9SEAISLAooRkVFREJBQ0tfUkVKRUNUSU9OX1JFQVNPTl9UQVJHRVRfQ0hBTkdFRBADEicKI0ZFRURCQUNLX1JFSkVDVElPTl9SRUFTT05fTk9UX0ZPVU5EEAQSJwojRkVFREJBQ0tfUkVKRUNUSU9OX1JFQVNPTl9GT1JCSURERU4QBRItCilGRUVEQkFDS19SRUpFQ1RJT05fUkVBU09OX1ZFUlNJT05fQ0hBTkdFRBAGEi4KKkZFRURCQUNLX1JFSkVDVElPTl9SRUFTT05fQ09NTUFORF9JRF9SRVVTRRAHEjAKLEZFRURCQUNLX1JFSkVDVElPTl9SRUFTT05fQVRUQUNITUVOVF9DTEFJTUVEEAgylgMKD0ZlZWRiYWNrU2VydmljZRJaCgtMaXN0VGhyZWFkcxIkLmx1bWluZy5zdHVkaW8udjEuTGlzdFRocmVhZHNSZXF1ZXN0GiUubHVtaW5nLnN0dWRpby52MS5MaXN0VGhyZWFkc1Jlc3BvbnNlElQKCUdldFRocmVhZBIiLmx1bWluZy5zdHVkaW8udjEuR2V0VGhyZWFkUmVxdWVzdBojLmx1bWluZy5zdHVkaW8udjEuR2V0VGhyZWFkUmVzcG9uc2USYAoNQXBwbHlGZWVkYmFjaxImLmx1bWluZy5zdHVkaW8udjEuQXBwbHlGZWVkYmFja1JlcXVlc3QaJy5sdW1pbmcuc3R1ZGlvLnYxLkFwcGx5RmVlZGJhY2tSZXNwb25zZRJvChJHZXRGZWVkYmFja1JlY2VpcHQSKy5sdW1pbmcuc3R1ZGlvLnYxLkdldEZlZWRiYWNrUmVjZWlwdFJlcXVlc3QaLC5sdW1pbmcuc3R1ZGlvLnYxLkdldEZlZWRiYWNrUmVjZWlwdFJlc3BvbnNlYgZwcm90bzM");
var FeedbackAnchorSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_feedback_service, 11);
var FeedbackThreadStatusSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_feedback_service, 0);
var FeedbackThreadStatus = /* @__PURE__ */ tsEnum(FeedbackThreadStatusSchema);
var FeedbackAttachmentStateSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_feedback_service, 1);
var FeedbackAttachmentState = /* @__PURE__ */ tsEnum(FeedbackAttachmentStateSchema);
var FeedbackRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_feedback_service, 2);
var FeedbackRejectionReason = /* @__PURE__ */ tsEnum(FeedbackRejectionReasonSchema);
var FeedbackService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_feedback_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/board_room_service_pb.js
var file_luming_studio_v1_board_room_service = /* @__PURE__ */ fileDesc("CilsdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX3Jvb21fc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSInChNHZXRCb2FyZFJvb21SZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJIkcKFEdldEJvYXJkUm9vbVJlc3BvbnNlEi8KBWV2ZW50GAEgASgLMiAubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21FdmVudCJPCg9Cb2FyZFJvb21DdXJzb3ISGAoQcm9vbV9pbnN0YW5jZV9pZBgBIAEoCRIVCghzZXF1ZW5jZRgCIAEoBEgAiAEBQgsKCV9zZXF1ZW5jZSJxChpXYWl0Qm9hcmRSb29tRXZlbnRzUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIPCgd2aWV3X2lkGAIgASgJEjAKBWFmdGVyGAMgASgLMiEubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21DdXJzb3IiTwobV2FpdEJvYXJkUm9vbUV2ZW50c1Jlc3BvbnNlEjAKBmV2ZW50cxgBIAMoCzIgLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tRXZlbnQicwocU3RyZWFtQm9hcmRSb29tRXZlbnRzUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIPCgd2aWV3X2lkGAIgASgJEjAKBWFmdGVyGAMgASgLMiEubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21DdXJzb3IiUAodU3RyZWFtQm9hcmRSb29tRXZlbnRzUmVzcG9uc2USLwoFZXZlbnQYASABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbUV2ZW50ImQKEUJvYXJkUm9vbVZpZXdwb3J0EhAKCGNlbnRlcl94GAEgASgBEhAKCGNlbnRlcl95GAIgASgBEgwKBHpvb20YAyABKAESDQoFd2lkdGgYBCABKAESDgoGaGVpZ2h0GAUgASgBIjwKF0JvYXJkUm9vbVBhcnRpY2lwYW50S2V5EhAKCGFjdG9yX2lkGAEgASgJEg8KB3ZpZXdfaWQYAiABKAkioQEKGEJvYXJkUm9vbUdlc3R1cmVHZW9tZXRyeRIRCglvYmplY3RfaWQYASABKAkSJgoZZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbhgCIAEoBEgAiAEBEiwKCGdlb21ldHJ5GAMgASgLMhoubHVtaW5nLnN0dWRpby52MS5HZW9tZXRyeUIcChpfZXhwZWN0ZWRfZ2VvbWV0cnlfdmVyc2lvbiKMAQoXQm9hcmRSb29tR2VzdHVyZVByZXZpZXcSNAoEa2luZBgBIAEoDjImLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tR2VzdHVyZUtpbmQSOwoHY2hhbmdlcxgCIAMoCzIqLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tR2VzdHVyZUdlb21ldHJ5IpsEChRCb2FyZFJvb21QYXJ0aWNpcGFudBI2CgNrZXkYASABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbVBhcnRpY2lwYW50S2V5EhQKDGRpc3BsYXlfbmFtZRgCIAEoCRIMCgRyb2xlGAMgASgJEhUKCHNlcXVlbmNlGAQgASgESACIAQESHwoSZXhwaXJlc19hdF91bml4X21zGAUgASgESAGIAQESJwoGY3Vyc29yGAYgASgLMhcubHVtaW5nLnN0dWRpby52MS5Qb2ludBI1Cgh2aWV3cG9ydBgHIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tVmlld3BvcnQSEQoJZm9sbG93aW5nGAggASgIEjoKB2dlc3R1cmUYCSABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbUdlc3R1cmVQcmV2aWV3EicKGmdlc3R1cmVfZXhwaXJlc19hdF91bml4X21zGAogASgESAKIAQESIAoTYWN0aXZpdHlfYXRfdW5peF9tcxgLIAEoBEgDiAEBEhoKEmVkaXRpbmdfb2JqZWN0X2lkcxgMIAMoCUILCglfc2VxdWVuY2VCFQoTX2V4cGlyZXNfYXRfdW5peF9tc0IdChtfZ2VzdHVyZV9leHBpcmVzX2F0X3VuaXhfbXNCFgoUX2FjdGl2aXR5X2F0X3VuaXhfbXMirgIKGlVwZGF0ZUJvYXJkUHJlc2VuY2VSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEg8KB3ZpZXdfaWQYAiABKAkSFQoIc2VxdWVuY2UYAyABKARIAIgBARInCgZjdXJzb3IYBCABKAsyFy5sdW1pbmcuc3R1ZGlvLnYxLlBvaW50EjUKCHZpZXdwb3J0GAUgASgLMiMubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21WaWV3cG9ydBIRCglmb2xsb3dpbmcYBiABKAgSOgoHZ2VzdHVyZRgHIAEoCzIpLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tR2VzdHVyZVByZXZpZXcSGgoSZWRpdGluZ19vYmplY3RfaWRzGAggAygJQgsKCV9zZXF1ZW5jZSIvChtVcGRhdGVCb2FyZFByZXNlbmNlUmVzcG9uc2USEAoIYWNjZXB0ZWQYASABKAgiYgoZTGVhdmVCb2FyZFByZXNlbmNlUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIPCgd2aWV3X2lkGAIgASgJEhUKCHNlcXVlbmNlGAMgASgESACIAQFCCwoJX3NlcXVlbmNlIi4KGkxlYXZlQm9hcmRQcmVzZW5jZVJlc3BvbnNlEhAKCGFjY2VwdGVkGAEgASgIIo0EChFCb2FyZFJvb21TbmFwc2hvdBIQCghhY3Rvcl9pZBgBIAEoCRIQCghjYW5fZWRpdBgCIAEoCBIbCg5ib2FyZF9yZXZpc2lvbhgDIAEoBEgAiAEBEjwKDHBhcnRpY2lwYW50cxgEIAMoCzImLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tUGFydGljaXBhbnQSLwoFdGltZXIYBSABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbVRpbWVyEj4KEGFnZW50X3dvcmtzcGFjZXMYBiADKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLlJvb21BZ2VudFdvcmtzcGFjZRIiChpjYW5fcmVsZWFzZV9hZ2VudF9hY3Rpdml0eRgHIAEoCBIdChBmZWVkYmFja192ZXJzaW9uGAggASgESAGIAQESIAoTc3VnZ2VzdGlvbnNfdmVyc2lvbhgJIAEoBEgCiAEBEjkKDW9ubGluZV9hZ2VudHMYCiABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLlJvb21PbmxpbmVBZ2VudHMSGAoLYm9hcmRfdGl0bGUYCyABKAlIA4gBAUIRCg9fYm9hcmRfcmV2aXNpb25CEwoRX2ZlZWRiYWNrX3ZlcnNpb25CFgoUX3N1Z2dlc3Rpb25zX3ZlcnNpb25CDgoMX2JvYXJkX3RpdGxlIo0BChVCb2FyZFJvb21QYXJ0aWNpcGFudHMSNwoHdXBzZXJ0cxgBIAMoCzImLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tUGFydGljaXBhbnQSOwoIcmVtb3ZhbHMYAiADKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbVBhcnRpY2lwYW50S2V5Iv0BChdCb2FyZFJvb21Db250ZW50Q2hhbmdlZBIbCg5ib2FyZF9yZXZpc2lvbhgBIAEoBEgAiAEBEhoKEmNoYW5nZWRfb2JqZWN0X2lkcxgCIAMoCRIaChJyZW1vdmVkX29iamVjdF9pZHMYAyADKAkSFQoNcmVmcmVzaF9zY2VuZRgEIAEoCBI5Cg9jaGFuZ2VkX29iamVjdHMYBSADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLk9iamVjdE1ldGFkYXRhEhgKC2JvYXJkX3RpdGxlGAYgASgJSAGIAQFCEQoPX2JvYXJkX3JldmlzaW9uQg4KDF9ib2FyZF90aXRsZSIVChNCb2FyZFJvb21BY2Nlc3NMb3N0Ij4KGkJvYXJkUm9vbURpc2N1c3Npb25DaGFuZ2VkEhQKB3ZlcnNpb24YASABKARIAIgBAUIKCghfdmVyc2lvbiKzBQoOQm9hcmRSb29tRXZlbnQSEAoIYm9hcmRfaWQYASABKAkSGAoQcm9vbV9pbnN0YW5jZV9pZBgCIAEoCRIVCghzZXF1ZW5jZRgDIAEoBEgBiAEBEiAKE3NlcnZlcl90aW1lX3VuaXhfbXMYBCABKARIAogBARI3CghzbmFwc2hvdBgFIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tU25hcHNob3RIABI/CgxwYXJ0aWNpcGFudHMYBiABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbVBhcnRpY2lwYW50c0gAEjEKBXRpbWVyGAcgASgLMiAubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21UaW1lckgAEkQKD2NvbnRlbnRfY2hhbmdlZBgIIAEoCzIpLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tQ29udGVudENoYW5nZWRIABI8CgthY2Nlc3NfbG9zdBgJIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tQWNjZXNzTG9zdEgAEkQKEGFnZW50X3dvcmtzcGFjZXMYCiABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLlJvb21BZ2VudFdvcmtzcGFjZUxpc3RIABJIChBmZWVkYmFja19jaGFuZ2VkGAsgASgLMiwubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21EaXNjdXNzaW9uQ2hhbmdlZEgAEksKE3N1Z2dlc3Rpb25zX2NoYW5nZWQYDCABKAsyLC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkUm9vbURpc2N1c3Npb25DaGFuZ2VkSABCCQoHcGF5bG9hZEILCglfc2VxdWVuY2VCFgoUX3NlcnZlcl90aW1lX3VuaXhfbXMixwEKDkJvYXJkUm9vbVRpbWVyEhQKB3ZlcnNpb24YASABKARIAIgBARI0CgVwaGFzZRgCIAEoDjIlLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tVGltZXJQaGFzZRITCgtkdXJhdGlvbl9tcxgDIAEoDRIdChBkZWFkbGluZV91bml4X21zGAQgASgESAGIAQESFAoMcmVtYWluaW5nX21zGAUgASgNQgoKCF92ZXJzaW9uQhMKEV9kZWFkbGluZV91bml4X21zIhIKEEJvYXJkVGltZXJBY3Rpb24iiwMKF0NoYW5nZUJvYXJkVGltZXJSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSHQoQZXhwZWN0ZWRfdmVyc2lvbhgDIAEoBEgBiAEBEjMKBXN0YXJ0GAQgASgLMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZFRpbWVyQWN0aW9uSAASMwoFcGF1c2UYBSABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGltZXJBY3Rpb25IABI0CgZyZXN1bWUYBiABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGltZXJBY3Rpb25IABIzCgVyZXNldBgHIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuQm9hcmRUaW1lckFjdGlvbkgAEhkKD3NldF9kdXJhdGlvbl9tcxgIIAEoDUgAEhwKEmFkanVzdF9kdXJhdGlvbl9tcxgJIAEoEUgAQggKBmFjdGlvbkITChFfZXhwZWN0ZWRfdmVyc2lvbiJEChFCb2FyZFRpbWVyQXBwbGllZBIvCgV0aW1lchgBIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuQm9hcmRSb29tVGltZXIiRQoSQm9hcmRUaW1lckNvbmZsaWN0Ei8KBXRpbWVyGAEgASgLMiAubHVtaW5nLnN0dWRpby52MS5Cb2FyZFJvb21UaW1lciJLChJCb2FyZFRpbWVyUmVqZWN0ZWQSNQoGcmVhc29uGAEgASgOMiUubHVtaW5nLnN0dWRpby52MS5Cb2FyZFRpbWVyUmVqZWN0aW9uIvABChFCb2FyZFRpbWVyUmVjZWlwdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEjYKB2FwcGxpZWQYAyABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGltZXJBcHBsaWVkSAASOAoIY29uZmxpY3QYBCABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGltZXJDb25mbGljdEgAEjgKCHJlamVjdGVkGAUgASgLMiQubHVtaW5nLnN0dWRpby52MS5Cb2FyZFRpbWVyUmVqZWN0ZWRIAEIJCgdvdXRjb21lIooBChhDaGFuZ2VCb2FyZFRpbWVyUmVzcG9uc2USNAoHcmVjZWlwdBgBIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQm9hcmRUaW1lclJlY2VpcHQSIAoTc2VydmVyX3RpbWVfdW5peF9tcxgCIAEoBEgAiAEBQhYKFF9zZXJ2ZXJfdGltZV91bml4X21zIkMKG0dldEJvYXJkVGltZXJSZWNlaXB0UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJIo4BChxHZXRCb2FyZFRpbWVyUmVjZWlwdFJlc3BvbnNlEjQKB3JlY2VpcHQYASABKAsyIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGltZXJSZWNlaXB0EiAKE3NlcnZlcl90aW1lX3VuaXhfbXMYAiABKARIAIgBAUIWChRfc2VydmVyX3RpbWVfdW5peF9tcyJKChNBZ2VudEFjdGl2aXR5Qm91bmRzEgkKAXgYASABKAESCQoBeRgCIAEoARINCgV3aWR0aBgDIAEoARIOCgZoZWlnaHQYBCABKAEiLgoYQWdlbnRBY3Rpdml0eU9iamVjdFNjb3BlEhIKCm9iamVjdF9pZHMYASADKAkilAEKEkFnZW50QWN0aXZpdHlTY29wZRI9CgdvYmplY3RzGAEgASgLMioubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5T2JqZWN0U2NvcGVIABI1CgRhcmVhGAIgASgLMiUubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5Qm91bmRzSABCCAoGdGFyZ2V0InUKEkFnZW50QWN0aXZpdHlCZWdpbhIzCgVzY29wZRgBIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuQWdlbnRBY3Rpdml0eVNjb3BlEg0KBWxhYmVsGAIgASgJEhsKE3ByZXZpb3VzX2dlbmVyYXRpb24YAyABKAkieQoTQWdlbnRBY3Rpdml0eVVwZGF0ZRISCgpnZW5lcmF0aW9uGAEgASgJEjMKBXBoYXNlGAIgASgOMiQubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5UGhhc2USGQoRYWN0aXZlX29iamVjdF9pZHMYAyADKAkiJgoQQWdlbnRBY3Rpdml0eUVuZBISCgpnZW5lcmF0aW9uGAEgASgJIhUKE0FnZW50QWN0aXZpdHlTdGF0dXMiKgoUQWdlbnRBY3Rpdml0eVJlbGVhc2USEgoKZ2VuZXJhdGlvbhgBIAEoCSIZChdBZ2VudEFjdGl2aXR5RGlzY29ubmVjdCI5ChFBZ2VudFJlYWRQcmVzZW5jZRITCgthY3Rpdml0eV9pZBgBIAEoCRIPCgdyZWFkaW5nGAIgASgIIvEDChpDaGFuZ2VBZ2VudEFjdGl2aXR5UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIQCghhZ2VudF9pZBgCIAEoCRIPCgd0YXNrX2lkGAMgASgJEjUKBWJlZ2luGAQgASgLMiQubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5QmVnaW5IABI3CgZ1cGRhdGUYBSABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlVcGRhdGVIABIxCgNlbmQYBiABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlFbmRIABI3CgZzdGF0dXMYByABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlTdGF0dXNIABI5CgdyZWxlYXNlGAggASgLMiYubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5UmVsZWFzZUgAEj8KCmRpc2Nvbm5lY3QYCSABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlEaXNjb25uZWN0SAASPAoNcmVhZF9wcmVzZW5jZRgKIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQWdlbnRSZWFkUHJlc2VuY2VIAEIICgZhY3Rpb24iawoWUm9vbUFnZW50V29ya3NwYWNlQXJlYRIKCgJpZBgBIAEoCRI1CgZib3VuZHMYAiABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlCb3VuZHMSDgoGYWN0aXZlGAMgASgIIusDChJSb29tQWdlbnRXb3Jrc3BhY2USEAoIYWdlbnRfaWQYASABKAkSDwoHdGFza19pZBgCIAEoCRISCgpnZW5lcmF0aW9uGAMgASgJEg0KBWxhYmVsGAQgASgJEjMKBXBoYXNlGAUgASgOMiQubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5UGhhc2USNwoFYXJlYXMYBiADKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLlJvb21BZ2VudFdvcmtzcGFjZUFyZWESHwoSZXhwaXJlc19hdF91bml4X21zGAcgASgESACIAQESMwoFc2NvcGUYCCABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlTY29wZRIlChhsYXN0X3Byb2dyZXNzX2F0X3VuaXhfbXMYCSABKARIAYgBARIdChBlbmRlZF9hdF91bml4X21zGAogASgESAKIAQESPAoKZW5kX3JlYXNvbhgLIAEoDjIoLmx1bWluZy5zdHVkaW8udjEuQWdlbnRBY3Rpdml0eUVuZFJlYXNvbkIVChNfZXhwaXJlc19hdF91bml4X21zQhsKGV9sYXN0X3Byb2dyZXNzX2F0X3VuaXhfbXNCEwoRX2VuZGVkX2F0X3VuaXhfbXMijQEKFlJvb21BZ2VudFdvcmtzcGFjZUxpc3QSOAoKd29ya3NwYWNlcxgBIAMoCzIkLmx1bWluZy5zdHVkaW8udjEuUm9vbUFnZW50V29ya3NwYWNlEjkKDW9ubGluZV9hZ2VudHMYAiABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLlJvb21PbmxpbmVBZ2VudHMiQAoQUm9vbU9ubGluZUFnZW50cxIRCglhZ2VudF9pZHMYASADKAkSGQoRcmVhZGluZ19hZ2VudF9pZHMYAiADKAkiYgoSQWdlbnRBY3Rpdml0eUVuZGVkEhIKCmdlbmVyYXRpb24YASABKAkSOAoGcmVhc29uGAIgASgOMigubHVtaW5nLnN0dWRpby52MS5BZ2VudEFjdGl2aXR5RW5kUmVhc29uItgCChtDaGFuZ2VBZ2VudEFjdGl2aXR5UmVzcG9uc2USOQoJd29ya3NwYWNlGAEgASgLMiQubHVtaW5nLnN0dWRpby52MS5Sb29tQWdlbnRXb3Jrc3BhY2VIABI1CgVlbmRlZBgCIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuQWdlbnRBY3Rpdml0eUVuZGVkSAASPAoIcmVqZWN0ZWQYAyABKA4yKC5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlSZWplY3Rpb25IABJBCgxkaXNjb25uZWN0ZWQYBCABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkFnZW50QWN0aXZpdHlEaXNjb25uZWN0SAASPAoNcmVhZF9wcmVzZW5jZRgFIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuQWdlbnRSZWFkUHJlc2VuY2VIAEIICgZyZXN1bHQiNAoOTWNwUGFuZWxDYW1lcmESCQoBeBgBIAEoARIJCgF5GAIgASgBEgwKBHpvb20YAyABKAEi8wEKDE1jcFBhbmVsVmlldxIQCghib2FyZF9pZBgBIAEoCRIUCgxzZWxlY3RlZF9pZHMYAiADKAkSFgoOc2VsZWN0ZWRfY291bnQYAyABKA0SMgoIdmlld3BvcnQYBCABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLk1jcFBhbmVsQ2FtZXJhEh4KEWZvY3VzZWRfb2JqZWN0X2lkGAUgASgJSACIAQESOQoPcmV0dXJuX3ZpZXdwb3J0GAYgASgLMiAubHVtaW5nLnN0dWRpby52MS5NY3BQYW5lbENhbWVyYUIUChJfZm9jdXNlZF9vYmplY3RfaWQivgEKFlVwZGF0ZVBhbmVsVmlld1JlcXVlc3QSEgoKc2Vzc2lvbl9pZBgBIAEoCRIPCgd2aWV3X2lkGAIgASgJEhAKCHNlcXVlbmNlGAMgASgEEiEKGXNlc3Npb25fZXhwaXJlc19hdF9taWxsaXMYBCABKAQSLwoFc3RhdGUYBSABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLk1jcFBhbmVsVmlld0gAEg8KBWNsZWFyGAYgASgISABCCAoGdXBkYXRlIhkKF1VwZGF0ZVBhbmVsVmlld1Jlc3BvbnNlIjkKFFJlYWRQYW5lbFZpZXdSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEg8KB3ZpZXdfaWQYAiABKAkifAoVUmVhZFBhbmVsVmlld1Jlc3BvbnNlEi0KBXN0YXRlGAEgASgLMh4ubHVtaW5nLnN0dWRpby52MS5NY3BQYW5lbFZpZXcSHgoRdXBkYXRlZF9hdF9taWxsaXMYAiABKARIAIgBAUIUChJfdXBkYXRlZF9hdF9taWxsaXMqqQEKFEJvYXJkUm9vbUdlc3R1cmVLaW5kEicKI0JPQVJEX1JPT01fR0VTVFVSRV9LSU5EX1VOU1BFQ0lGSUVEEAASIAocQk9BUkRfUk9PTV9HRVNUVVJFX0tJTkRfTU9WRRABEiIKHkJPQVJEX1JPT01fR0VTVFVSRV9LSU5EX1JFU0laRRACEiIKHkJPQVJEX1JPT01fR0VTVFVSRV9LSU5EX1JPVEFURRADKscBChNCb2FyZFJvb21UaW1lclBoYXNlEiYKIkJPQVJEX1JPT01fVElNRVJfUEhBU0VfVU5TUEVDSUZJRUQQABIfChtCT0FSRF9ST09NX1RJTUVSX1BIQVNFX0lETEUQARIiCh5CT0FSRF9ST09NX1RJTUVSX1BIQVNFX1JVTk5JTkcQAhIhCh1CT0FSRF9ST09NX1RJTUVSX1BIQVNFX1BBVVNFRBADEiAKHEJPQVJEX1JPT01fVElNRVJfUEhBU0VfRU5ERUQQBCq3AQoTQm9hcmRUaW1lclJlamVjdGlvbhIlCiFCT0FSRF9USU1FUl9SRUpFQ1RJT05fVU5TUEVDSUZJRUQQABIjCh9CT0FSRF9USU1FUl9SRUpFQ1RJT05fRk9SQklEREVOEAESKAokQk9BUkRfVElNRVJfUkVKRUNUSU9OX0lOVkFMSURfQUNUSU9OEAISKgomQk9BUkRfVElNRVJfUkVKRUNUSU9OX0NPTU1BTkRfSURfUkVVU0UQAyqkAQoSQWdlbnRBY3Rpdml0eVBoYXNlEiQKIEFHRU5UX0FDVElWSVRZX1BIQVNFX1VOU1BFQ0lGSUVEEAASIgoeQUdFTlRfQUNUSVZJVFlfUEhBU0VfUFJFUEFSSU5HEAESIAocQUdFTlRfQUNUSVZJVFlfUEhBU0VfV1JJVElORxACEiIKHkFHRU5UX0FDVElWSVRZX1BIQVNFX1ZFUklGWUlORxADKr8CChZBZ2VudEFjdGl2aXR5UmVqZWN0aW9uEigKJEFHRU5UX0FDVElWSVRZX1JFSkVDVElPTl9VTlNQRUNJRklFRBAAEiQKIEFHRU5UX0FDVElWSVRZX1JFSkVDVElPTl9JTlZBTElEEAESJAogQUdFTlRfQUNUSVZJVFlfUkVKRUNUSU9OX09WRVJMQVAQAhIlCiFBR0VOVF9BQ1RJVklUWV9SRUpFQ1RJT05fQ0FQQUNJVFkQAxImCiJBR0VOVF9BQ1RJVklUWV9SRUpFQ1RJT05fTk9UX0ZPVU5EEAQSLworQUdFTlRfQUNUSVZJVFlfUkVKRUNUSU9OX0dFTkVSQVRJT05fQ0hBTkdFRBAFEi8KK0FHRU5UX0FDVElWSVRZX1JFSkVDVElPTl9XT1JLU1BBQ0VfUkVMRUFTRUQQBiq7AQoWQWdlbnRBY3Rpdml0eUVuZFJlYXNvbhIpCiVBR0VOVF9BQ1RJVklUWV9FTkRfUkVBU09OX1VOU1BFQ0lGSUVEEAASJwojQUdFTlRfQUNUSVZJVFlfRU5EX1JFQVNPTl9DT01QTEVURUQQARImCiJBR0VOVF9BQ1RJVklUWV9FTkRfUkVBU09OX1JFTEVBU0VEEAISJQohQUdFTlRfQUNUSVZJVFlfRU5EX1JFQVNPTl9FWFBJUkVEEAMynAcKEEJvYXJkUm9vbVNlcnZpY2USXQoMR2V0Qm9hcmRSb29tEiUubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFJvb21SZXF1ZXN0GiYubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFJvb21SZXNwb25zZRJyChNXYWl0Qm9hcmRSb29tRXZlbnRzEiwubHVtaW5nLnN0dWRpby52MS5XYWl0Qm9hcmRSb29tRXZlbnRzUmVxdWVzdBotLmx1bWluZy5zdHVkaW8udjEuV2FpdEJvYXJkUm9vbUV2ZW50c1Jlc3BvbnNlEnoKFVN0cmVhbUJvYXJkUm9vbUV2ZW50cxIuLmx1bWluZy5zdHVkaW8udjEuU3RyZWFtQm9hcmRSb29tRXZlbnRzUmVxdWVzdBovLmx1bWluZy5zdHVkaW8udjEuU3RyZWFtQm9hcmRSb29tRXZlbnRzUmVzcG9uc2UwARJyChNVcGRhdGVCb2FyZFByZXNlbmNlEiwubHVtaW5nLnN0dWRpby52MS5VcGRhdGVCb2FyZFByZXNlbmNlUmVxdWVzdBotLmx1bWluZy5zdHVkaW8udjEuVXBkYXRlQm9hcmRQcmVzZW5jZVJlc3BvbnNlEm8KEkxlYXZlQm9hcmRQcmVzZW5jZRIrLmx1bWluZy5zdHVkaW8udjEuTGVhdmVCb2FyZFByZXNlbmNlUmVxdWVzdBosLmx1bWluZy5zdHVkaW8udjEuTGVhdmVCb2FyZFByZXNlbmNlUmVzcG9uc2USaQoQQ2hhbmdlQm9hcmRUaW1lchIpLmx1bWluZy5zdHVkaW8udjEuQ2hhbmdlQm9hcmRUaW1lclJlcXVlc3QaKi5sdW1pbmcuc3R1ZGlvLnYxLkNoYW5nZUJvYXJkVGltZXJSZXNwb25zZRJ1ChRHZXRCb2FyZFRpbWVyUmVjZWlwdBItLmx1bWluZy5zdHVkaW8udjEuR2V0Qm9hcmRUaW1lclJlY2VpcHRSZXF1ZXN0Gi4ubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFRpbWVyUmVjZWlwdFJlc3BvbnNlEnIKE0NoYW5nZUFnZW50QWN0aXZpdHkSLC5sdW1pbmcuc3R1ZGlvLnYxLkNoYW5nZUFnZW50QWN0aXZpdHlSZXF1ZXN0Gi0ubHVtaW5nLnN0dWRpby52MS5DaGFuZ2VBZ2VudEFjdGl2aXR5UmVzcG9uc2Uy3wEKE01jcFBhbmVsVmlld1NlcnZpY2USZgoPVXBkYXRlUGFuZWxWaWV3EigubHVtaW5nLnN0dWRpby52MS5VcGRhdGVQYW5lbFZpZXdSZXF1ZXN0GikubHVtaW5nLnN0dWRpby52MS5VcGRhdGVQYW5lbFZpZXdSZXNwb25zZRJgCg1SZWFkUGFuZWxWaWV3EiYubHVtaW5nLnN0dWRpby52MS5SZWFkUGFuZWxWaWV3UmVxdWVzdBonLmx1bWluZy5zdHVkaW8udjEuUmVhZFBhbmVsVmlld1Jlc3BvbnNlYgZwcm90bzM", [file_luming_studio_v1_whiteboard_scene]);
var WaitBoardRoomEventsResponseSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_board_room_service, 4);
var BoardRoomEventSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_board_room_service, 21);
var BoardRoomGestureKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 0);
var BoardRoomGestureKind = /* @__PURE__ */ tsEnum(BoardRoomGestureKindSchema);
var BoardRoomTimerPhaseSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 1);
var BoardRoomTimerPhase = /* @__PURE__ */ tsEnum(BoardRoomTimerPhaseSchema);
var BoardTimerRejectionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 2);
var BoardTimerRejection = /* @__PURE__ */ tsEnum(BoardTimerRejectionSchema);
var AgentActivityPhaseSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 3);
var AgentActivityPhase = /* @__PURE__ */ tsEnum(AgentActivityPhaseSchema);
var AgentActivityRejectionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 4);
var AgentActivityRejection = /* @__PURE__ */ tsEnum(AgentActivityRejectionSchema);
var AgentActivityEndReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_room_service, 5);
var AgentActivityEndReason = /* @__PURE__ */ tsEnum(AgentActivityEndReasonSchema);
var BoardRoomService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_room_service, 0);
var McpPanelViewService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_room_service, 1);

// ../../packages/contracts/dist/proto/luming/studio/v1/board_agent_write_service_pb.js
var file_luming_studio_v1_board_agent_write_service = /* @__PURE__ */ fileDesc("CjBsdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX2FnZW50X3dyaXRlX3NlcnZpY2UucHJvdG8SEGx1bWluZy5zdHVkaW8udjEiuQEKGkFwcGx5QWdlbnRCb2FyZEVkaXRSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhAKCGFnZW50X2lkGAIgASgJEg8KB3Rhc2tfaWQYAyABKAkSEgoKZ2VuZXJhdGlvbhgEIAEoCRISCgpjb21tYW5kX2lkGAUgASgJEj4KCm9wZXJhdGlvbnMYBiADKAsyKi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VnZ2VzdGlvbkVkaXRJbnB1dCJrChtBcHBseUFnZW50Qm9hcmRFZGl0UmVzcG9uc2USMwoHcmVjZWlwdBgBIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFZGl0UmVjZWlwdBIXCg9kZXRhaWxzX29taXR0ZWQYAiABKAgiYQofR2V0QWdlbnRCb2FyZEVkaXRSZWNlaXB0UmVxdWVzdBI+CghvcmlnaW5hbBgBIAEoCzIsLmx1bWluZy5zdHVkaW8udjEuQXBwbHlBZ2VudEJvYXJkRWRpdFJlcXVlc3QicAogR2V0QWdlbnRCb2FyZEVkaXRSZWNlaXB0UmVzcG9uc2USMwoHcmVjZWlwdBgBIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuQm9hcmRFZGl0UmVjZWlwdBIXCg9kZXRhaWxzX29taXR0ZWQYAiABKAgykAIKFkJvYXJkQWdlbnRXcml0ZVNlcnZpY2UScgoTQXBwbHlBZ2VudEJvYXJkRWRpdBIsLmx1bWluZy5zdHVkaW8udjEuQXBwbHlBZ2VudEJvYXJkRWRpdFJlcXVlc3QaLS5sdW1pbmcuc3R1ZGlvLnYxLkFwcGx5QWdlbnRCb2FyZEVkaXRSZXNwb25zZRKBAQoYR2V0QWdlbnRCb2FyZEVkaXRSZWNlaXB0EjEubHVtaW5nLnN0dWRpby52MS5HZXRBZ2VudEJvYXJkRWRpdFJlY2VpcHRSZXF1ZXN0GjIubHVtaW5nLnN0dWRpby52MS5HZXRBZ2VudEJvYXJkRWRpdFJlY2VpcHRSZXNwb25zZWIGcHJvdG8z", [file_luming_studio_v1_board_suggestion_service, file_luming_studio_v1_whiteboard_edits]);
var BoardAgentWriteService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_agent_write_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/whiteboard_history_pb.js
var file_luming_studio_v1_whiteboard_history = /* @__PURE__ */ fileDesc("CilsdW1pbmcvc3R1ZGlvL3YxL3doaXRlYm9hcmRfaGlzdG9yeS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSJtChhMaXN0Qm9hcmRWZXJzaW9uc1JlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSHAoPYmVmb3JlX3JldmlzaW9uGAIgASgESACIAQESDQoFbGltaXQYAyABKA1CEgoQX2JlZm9yZV9yZXZpc2lvbiLEAQoZTGlzdEJvYXJkVmVyc2lvbnNSZXNwb25zZRIdChBjdXJyZW50X3JldmlzaW9uGAEgASgESACIAQESNwoIdmVyc2lvbnMYAiADKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVmVyc2lvblN1bW1hcnkSIQoUbmV4dF9iZWZvcmVfcmV2aXNpb24YAyABKARIAYgBAUITChFfY3VycmVudF9yZXZpc2lvbkIXChVfbmV4dF9iZWZvcmVfcmV2aXNpb24i3wIKE0JvYXJkVmVyc2lvblN1bW1hcnkSFQoIcmV2aXNpb24YASABKARIAIgBARINCgV0aXRsZRgCIAEoCRIcCg9zYXZlZF9hdF9taWxsaXMYAyABKARIAYgBARIQCghhY3Rvcl9pZBgEIAEoCRIwCgRraW5kGAUgASgOMiIubHVtaW5nLnN0dWRpby52MS5Cb2FyZFZlcnNpb25LaW5kEhwKFGNoYW5nZWRfb2JqZWN0X2NvdW50GAYgASgNEhwKD3NvdXJjZV9yZXZpc2lvbhgHIAEoBEgCiAEBEjsKCmFjdG9yX2tpbmQYCCABKA4yJy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVmVyc2lvbkFjdG9yS2luZBISCgphY3Rvcl9uYW1lGAkgASgJQgsKCV9yZXZpc2lvbkISChBfc2F2ZWRfYXRfbWlsbGlzQhIKEF9zb3VyY2VfcmV2aXNpb24iUwobR2V0Qm9hcmRWZXJzaW9uU2NlbmVSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhUKCHJldmlzaW9uGAIgASgESACIAQFCCwoJX3JldmlzaW9uIksKHEdldEJvYXJkVmVyc2lvblNjZW5lUmVzcG9uc2USKwoFc2NlbmUYASABKAsyHC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU2NlbmUiagoeR2V0Qm9hcmRWZXJzaW9uUGF5bG9hZHNSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhUKCHJldmlzaW9uGAIgASgESACIAQESEgoKb2JqZWN0X2lkcxgDIAMoCUILCglfcmV2aXNpb24ipAEKH0dldEJvYXJkVmVyc2lvblBheWxvYWRzUmVzcG9uc2USEAoIYm9hcmRfaWQYASABKAkSFQoIcmV2aXNpb24YAiABKARIAIgBARI2CgdyZXN1bHRzGAMgAygLMiUubHVtaW5nLnN0dWRpby52MS5PYmplY3RQYXlsb2FkUmVzdWx0EhMKC3VuYXZhaWxhYmxlGAQgASgIQgsKCV9yZXZpc2lvbiKnAgoaUmVzdG9yZUJvYXJkVmVyc2lvblJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIVCghyZXZpc2lvbhgDIAEoBEgBiAEBEiYKGWV4cGVjdGVkX2N1cnJlbnRfcmV2aXNpb24YBCABKARIAogBARIzCgV3aG9sZRgFIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0V2hvbGVCb2FyZEgAEjsKCXNlbGVjdGlvbhgGIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRTZWxlY3Rpb25IAEIHCgVzY29wZUILCglfcmV2aXNpb25CHAoaX2V4cGVjdGVkX2N1cnJlbnRfcmV2aXNpb24iUgobUmVzdG9yZUJvYXJkVmVyc2lvblJlc3BvbnNlEjMKB3JlY2VpcHQYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRWRpdFJlY2VpcHQi2gIKGUV4cG9ydEJvYXJkVmVyc2lvblJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSFQoIcmV2aXNpb24YAiABKARIAYgBARIzCgV3aG9sZRgDIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0V2hvbGVCb2FyZEgAEjsKCXNlbGVjdGlvbhgEIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRTZWxlY3Rpb25IABIzCgZmb3JtYXQYBSABKA4yIy5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkRXhwb3J0Rm9ybWF0EjkKCXJlY3RhbmdsZRgGIAEoCzImLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRSZWN0YW5nbGUSEgoFc2NhbGUYByABKAFIAogBAUIHCgVzY29wZUILCglfcmV2aXNpb25CCAoGX3NjYWxlIusBChpFeHBvcnRCb2FyZFZlcnNpb25SZXNwb25zZRIxCgRmaWxlGAEgASgLMiEubHVtaW5nLnN0dWRpby52MS5FeHBvcnRCb2FyZEZpbGVIABI5CghyZWplY3RlZBgCIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0Qm9hcmRSZWplY3RlZEgAEhUKC3VuYXZhaWxhYmxlGAMgASgISAASPgoLYnJvd3Nlcl9wbmcYBCABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkQnJvd3NlclBuZ0gAQggKBnJlc3VsdCplChVCb2FyZFZlcnNpb25BY3RvcktpbmQSKAokQk9BUkRfVkVSU0lPTl9BQ1RPUl9LSU5EX1VOU1BFQ0lGSUVEEAASIgoeQk9BUkRfVkVSU0lPTl9BQ1RPUl9LSU5EX0FHRU5UEAEqmgIKEEJvYXJkVmVyc2lvbktpbmQSIgoeQk9BUkRfVkVSU0lPTl9LSU5EX1VOU1BFQ0lGSUVEEAASHwobQk9BUkRfVkVSU0lPTl9LSU5EX0JBU0VMSU5FEAESHwobQk9BUkRfVkVSU0lPTl9LSU5EX0dFT01FVFJZEAISHgoaQk9BUkRfVkVSU0lPTl9LSU5EX0NPTlRFTlQQAxIcChhCT0FSRF9WRVJTSU9OX0tJTkRfSU1BR0UQBBIeChpCT0FSRF9WRVJTSU9OX0tJTkRfUkVTVE9SRRAFEhwKGEJPQVJEX1ZFUlNJT05fS0lORF9UUkFTSBAGEiQKIEJPQVJEX1ZFUlNJT05fS0lORF9SRVNUT1JFX1RSQVNIEAcy3wQKE0JvYXJkSGlzdG9yeVNlcnZpY2USbAoRTGlzdEJvYXJkVmVyc2lvbnMSKi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RCb2FyZFZlcnNpb25zUmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuTGlzdEJvYXJkVmVyc2lvbnNSZXNwb25zZRJ1ChRHZXRCb2FyZFZlcnNpb25TY2VuZRItLmx1bWluZy5zdHVkaW8udjEuR2V0Qm9hcmRWZXJzaW9uU2NlbmVSZXF1ZXN0Gi4ubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFZlcnNpb25TY2VuZVJlc3BvbnNlEn4KF0dldEJvYXJkVmVyc2lvblBheWxvYWRzEjAubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFZlcnNpb25QYXlsb2Fkc1JlcXVlc3QaMS5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkVmVyc2lvblBheWxvYWRzUmVzcG9uc2UScgoTUmVzdG9yZUJvYXJkVmVyc2lvbhIsLmx1bWluZy5zdHVkaW8udjEuUmVzdG9yZUJvYXJkVmVyc2lvblJlcXVlc3QaLS5sdW1pbmcuc3R1ZGlvLnYxLlJlc3RvcmVCb2FyZFZlcnNpb25SZXNwb25zZRJvChJFeHBvcnRCb2FyZFZlcnNpb24SKy5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkVmVyc2lvblJlcXVlc3QaLC5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydEJvYXJkVmVyc2lvblJlc3BvbnNlYgZwcm90bzM", [file_luming_studio_v1_whiteboard_edits, file_luming_studio_v1_whiteboard_scene, file_luming_studio_v1_whiteboard_service]);
var BoardVersionActorKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_history, 0);
var BoardVersionActorKind = /* @__PURE__ */ tsEnum(BoardVersionActorKindSchema);
var BoardVersionKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_whiteboard_history, 1);
var BoardVersionKind = /* @__PURE__ */ tsEnum(BoardVersionKindSchema);
var BoardHistoryService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_whiteboard_history, 0);

// ../../packages/contracts/src/workbook-address.ts
var reference = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,4})$/u;
var maxRow = 10001;
var maxColumn = 128;
function indexOfColumn(text) {
  let index = 0;
  for (const letter of text.toUpperCase()) {
    index = index * 26 + letter.charCodeAt(0) - 64;
  }
  return index - 1;
}
function coordinate(text) {
  const parts = text?.match(reference);
  if (!parts?.[1] || !parts[2]) {
    return void 0;
  }
  const row = Number(parts[2]) - 1;
  const column = indexOfColumn(parts[1]);
  return row < maxRow && column < maxColumn ? { row, column } : void 0;
}
function addressBounds(address) {
  const [left, right, extra] = address.split(":");
  if (extra !== void 0) {
    return void 0;
  }
  const first = coordinate(left);
  const last = coordinate(right ?? left);
  if (!first || !last) {
    return void 0;
  }
  if (first.row > last.row || first.column > last.column) {
    return void 0;
  }
  return {
    startRow: first.row,
    endRow: last.row,
    startColumn: first.column,
    endColumn: last.column
  };
}
function cellAddress(row, column) {
  let letters = "";
  for (let remaining = column + 1; remaining > 0; remaining = Math.floor((remaining - 1) / 26)) {
    letters = String.fromCharCode(65 + (remaining - 1) % 26) + letters;
  }
  return letters + String(row + 1);
}
function rangeAddress(bounds) {
  const first = cellAddress(bounds.startRow, bounds.startColumn);
  const last = cellAddress(bounds.endRow, bounds.endColumn);
  return first === last ? first : first + ":" + last;
}

// ../../packages/contracts/src/raster-image.ts
var maximumDimension = 16384;
var maximumPixels = 32 * 1024 * 1024;
var pngSignatureStart = 2303741511;
var pngSignatureEnd = 218765834;
var pngHeaderSize = 13;
var pngHeaderOffset = 8;
var pngFirstDataOffset = 33;
var pngChunkOverhead = 12;
var pngBitDepths = /* @__PURE__ */ new Map([
  [0, [1, 2, 4, 8, 16]],
  [2, [8, 16]],
  [3, [1, 2, 4, 8]],
  [4, [8, 16]],
  [6, [8, 16]]
]);
var jpegStart = 65496;
var jpegMarkerPrefix = 255;
var jpegEnd = 217;
var jpegScan = 218;
var jpegFrameMarkers = /* @__PURE__ */ new Set([192, 193, 194]);
function fourCc(view, offset) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}
function validDimensions({ width, height }) {
  const withinDimensions = [width, height].every(
    (dimension) => dimension > 0 && dimension <= maximumDimension
  );
  return withinDimensions && width * height <= maximumPixels;
}
function hasPngSignature(view) {
  return view.byteLength >= pngFirstDataOffset && view.getUint32(0) === pngSignatureStart && view.getUint32(4) === pngSignatureEnd;
}
function hasValidPngHeader(view) {
  if (view.getUint32(pngHeaderOffset) !== pngHeaderSize || fourCc(view, 12) !== "IHDR") {
    return false;
  }
  const depths = pngBitDepths.get(view.getUint8(25));
  const validMethods = view.getUint8(26) === 0 && view.getUint8(27) === 0;
  return Boolean(depths?.includes(view.getUint8(24)) && validMethods && view.getUint8(28) <= 1);
}
function hasCompletePngData(view) {
  let hasImageData = false;
  const needsPalette = view.getUint8(25) === 3;
  let hasPalette = false;
  let imageDataClosed = false;
  for (let offset = pngFirstDataOffset; offset + pngChunkOverhead <= view.byteLength; ) {
    const length = view.getUint32(offset);
    const type = fourCc(view, offset + 4);
    const end = offset + pngChunkOverhead + length;
    if (end > view.byteLength || type === "IHDR" || type === "acTL") {
      return false;
    }
    if (type === "IEND") {
      return hasImageData && length === 0 && end === view.byteLength;
    }
    if (type === "PLTE") {
      if (hasPalette || hasImageData || length === 0) {
        return false;
      }
      hasPalette = length <= 768 && length % 3 === 0;
      if (!hasPalette) {
        return false;
      }
    }
    if (type === "IDAT") {
      const paletteMissing = needsPalette && !hasPalette;
      if (imageDataClosed || paletteMissing) {
        return false;
      }
      hasImageData ||= length > 0;
    } else {
      imageDataClosed ||= hasImageData;
    }
    offset = end;
  }
  return false;
}
function readPngSize(view) {
  if (!hasValidPngHeader(view)) {
    return void 0;
  }
  const size = { width: view.getUint32(16), height: view.getUint32(20) };
  return validDimensions(size) && hasCompletePngData(view) ? size : void 0;
}
function jpegMarkerOffset(bytes, prefix) {
  let offset = prefix + 1;
  while (bytes[offset] === jpegMarkerPrefix) {
    offset += 1;
  }
  return offset;
}
function isRestartMarker(marker) {
  return marker >= 208 && marker <= 215;
}
function findJpegScanEnd(bytes, start) {
  let prefix = bytes.indexOf(jpegMarkerPrefix, start);
  while (prefix !== -1) {
    const offset = jpegMarkerOffset(bytes, prefix);
    const marker = bytes[offset];
    if (marker === void 0) {
      return -1;
    }
    if (marker !== 0 && !isRestartMarker(marker)) {
      return prefix;
    }
    prefix = bytes.indexOf(jpegMarkerPrefix, offset + 1);
  }
  return -1;
}
function readJpegFrame(view, segment, length) {
  if (length < 8 || view.getUint8(segment + 2) !== 8) {
    return void 0;
  }
  const components = view.getUint8(segment + 7);
  if (![1, 3, 4].includes(components) || length !== 8 + 3 * components) {
    return void 0;
  }
  const size = { width: view.getUint16(segment + 5), height: view.getUint16(segment + 3) };
  return validDimensions(size) ? size : void 0;
}
function validJpegScanHeader(view, segment, length) {
  if (length < 6) {
    return false;
  }
  const components = view.getUint8(segment + 2);
  return components > 0 && components <= 4 && length === 6 + 2 * components;
}
function readJpegSize(view, bytes) {
  let size;
  let hasScan = false;
  for (let offset = 2; bytes[offset] === jpegMarkerPrefix; ) {
    const markerOffset = jpegMarkerOffset(bytes, offset);
    const marker = bytes[markerOffset];
    const segment = markerOffset + 1;
    if (marker === jpegEnd) {
      return hasScan && segment === view.byteLength ? size : void 0;
    }
    const markerOutOfRange = marker === void 0 || marker < 192 || marker === 216;
    if (markerOutOfRange || isRestartMarker(marker) || segment + 2 > view.byteLength) {
      return void 0;
    }
    const length = view.getUint16(segment);
    const end = segment + length;
    if (length < 2 || end > view.byteLength) {
      return void 0;
    }
    if (jpegFrameMarkers.has(marker)) {
      if (size) {
        return void 0;
      }
      size = readJpegFrame(view, segment, length);
      if (!size) {
        return void 0;
      }
    }
    if (marker !== jpegScan) {
      offset = end;
      continue;
    }
    if (!size || !validJpegScanHeader(view, segment, length)) {
      return void 0;
    }
    offset = findJpegScanEnd(bytes, end);
    if (offset <= end) {
      return void 0;
    }
    hasScan = true;
  }
  return void 0;
}
function inspectRasterImage(content) {
  const view = new DataView(content.buffer, content.byteOffset, content.byteLength);
  if (hasPngSignature(view)) {
    return { mimeType: "image/png", size: readPngSize(view) };
  }
  if (view.byteLength >= 2 && view.getUint16(0) === jpegStart) {
    return { mimeType: "image/jpeg", size: readJpegSize(view, content) };
  }
  return void 0;
}

// ../../packages/contracts/src/svg-image.ts
var maximumElements = 4096;
var maximumAttributes = 256;
var maximumDepth = 128;
var maximumSide = 16384;
var maximumPixels2 = 32e6;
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
  let elements = 0;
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
    elements += 1;
    if (!parameters || elements > maximumElements || stack.length >= maximumDepth) {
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
  return validWidth && validHeight && width * height <= maximumPixels2 ? { width, height } : void 0;
}
function looksLikeSvgImage(bytes) {
  const head = new TextDecoder().decode(bytes.subarray(0, 4096)).trimStart();
  return !head || head.startsWith("<");
}
function readSafeSvgImage(bytes) {
  let decoded;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error2) {
    if (!(error2 instanceof TypeError)) {
      throw error2;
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
function encodeSafeSvgImage(image, maximumBytes) {
  const encoder2 = new TextEncoder();
  const bytes = encoder2.encode(image.markup);
  return bytes.byteLength > maximumBytes && image.originalDimensionsMarkup ? encoder2.encode(image.originalDimensionsMarkup) : bytes;
}

// ../../packages/contracts/src/document-model.ts
var identifierPattern = /^[\p{L}\p{N}_-]{1,128}$/u;
var revisionPattern = /^(?:0|[1-9][0-9]{0,19})$/u;
var maxRevision = 18446744073709551615n;
var encoder = new TextEncoder();
var maxDocumentImageBytes = 768 * 1024;
var maxTaskAcceptanceLength = 240;
var maxDocumentImageBase64 = Math.ceil(maxDocumentImageBytes / 3) * 4;
function fields(value, label) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Invalid document ${label}`);
  }
  return value;
}
function items(value, label) {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid document ${label}`);
  }
  return value;
}
function stringValue(value, label) {
  if (typeof value !== "string" || value.includes("\0")) {
    throw new Error(`Invalid document ${label}`);
  }
  return value;
}
function matchingString(value, label, pattern) {
  const result = stringValue(value, label);
  if (!pattern.test(result)) {
    throw new Error(`Invalid document ${label}`);
  }
  return result;
}
function identifier(value) {
  return matchingString(value, "identifier", identifierPattern);
}
function sourceRevision(value) {
  const revision = matchingString(value, "revision", revisionPattern);
  if (BigInt(revision) > maxRevision) {
    throw new Error("Invalid document source revision");
  }
  return revision;
}
function workbookAddress(value) {
  const bounds = addressBounds(stringValue(value, "workbook address").trim());
  if (!bounds) {
    throw new Error("Invalid document workbook address");
  }
  return rangeAddress(bounds);
}
function parseSource(input) {
  const value = fields(input, "reference source");
  const revision = sourceRevision(value.revision);
  switch (value.kind) {
    case "workbook":
      return {
        kind: value.kind,
        revision,
        workbookId: identifier(value.workbookId),
        sheetId: identifier(value.sheetId),
        address: workbookAddress(value.address)
      };
    case "whiteboard":
      return {
        kind: value.kind,
        revision,
        boardId: identifier(value.boardId),
        regionId: identifier(value.regionId)
      };
    case "html":
      return {
        kind: value.kind,
        revision,
        pageId: identifier(value.pageId),
        selector: matchingString(value.selector, "HTML element selector", /\S/u),
        ...value.reproduction !== void 0 ? { reproduction: stringValue(value.reproduction, "reproduction steps") } : {}
      };
    default:
      throw new Error("Invalid document reference source kind");
  }
}
function parseHeading(id, value) {
  const level = value.level;
  if (level !== 1 && level !== 2 && level !== 3) {
    throw new Error("Invalid document heading level");
  }
  return { id, kind: "heading", level, text: stringValue(value.text, "heading text") };
}
function parseTable(id, value) {
  const headers = items(value.headers, "table headers").map((cell) => stringValue(cell, "table header"));
  const rows = items(value.rows, "table rows").map(
    (row) => items(row, "table row").map((cell) => stringValue(cell, "table cell"))
  );
  if (!headers.length || rows.some((row) => row.length !== headers.length)) {
    throw new Error("Document table data must match its columns");
  }
  return { id, kind: "table", headers, rows };
}
function parseFigure(id, value) {
  const svg = stringValue(value.svg, "figure SVG");
  if (!readSafeSvgImage(encoder.encode(svg))) {
    throw new Error("Invalid document SVG figure");
  }
  return { id, kind: "figure", svg, caption: stringValue(value.caption, "figure caption") };
}
function decodeDocumentImage(image) {
  if (image.base64.length > maxDocumentImageBase64 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(image.base64)) {
    throw new Error("Invalid or oversized document image");
  }
  const binary = atob(image.base64);
  if (binary.length > maxDocumentImageBytes || btoa(binary) !== image.base64) {
    throw new Error("Invalid or oversized document image");
  }
  const data = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    data[index] = binary.charCodeAt(index);
  }
  const raster = inspectRasterImage(data);
  if (raster?.mimeType !== image.mimeType || !raster.size) {
    throw new Error("Invalid PNG or JPEG document image");
  }
  return { data, ...raster.size };
}
function parseImage(id, value) {
  const mimeType = value.mimeType;
  if (mimeType !== "image/png" && mimeType !== "image/jpeg") {
    throw new Error("Invalid document image format");
  }
  const image = {
    id,
    kind: "image",
    mimeType,
    caption: stringValue(value.caption, "image caption"),
    base64: stringValue(value.base64, "image data")
  };
  decodeDocumentImage(image);
  return image;
}
function parseTask(id, value) {
  const { relatedBlockIds, dependsOn, acceptanceSummary } = value;
  const summary = acceptanceSummary === void 0 ? void 0 : matchingString(acceptanceSummary, "task acceptance summary", /\S/u);
  if (summary !== void 0 && summary.length > maxTaskAcceptanceLength) {
    throw new Error(`\u4EFB\u52A1 ${id} \u7684\u9A8C\u6536\u6458\u8981\u4E0D\u80FD\u8D85\u8FC7 ${maxTaskAcceptanceLength} \u4E2A\u5B57\u7B26\u3002`);
  }
  return {
    id,
    kind: "task",
    title: stringValue(value.title, "task title"),
    markdown: stringValue(value.markdown, "task Markdown"),
    ...relatedBlockIds === void 0 ? {} : { relatedBlockIds: items(relatedBlockIds, "related blocks").map(identifier) },
    ...dependsOn === void 0 ? {} : { dependsOn: items(dependsOn, "task prerequisites").map(identifier) },
    ...summary === void 0 ? {} : { acceptanceSummary: summary }
  };
}
function parseBlock(input) {
  const value = fields(input, "block");
  const id = identifier(value.id);
  switch (value.kind) {
    case "heading":
      return parseHeading(id, value);
    case "text":
      return { id, kind: value.kind, markdown: stringValue(value.markdown, "Markdown") };
    case "table":
      return parseTable(id, value);
    case "figure":
      return parseFigure(id, value);
    case "image":
      return parseImage(id, value);
    case "reference":
      return { id, kind: value.kind, label: stringValue(value.label, "reference label"), source: parseSource(value.source) };
    case "task":
      return parseTask(id, value);
    default:
      throw new Error("Invalid document block kind");
  }
}
function indexDependents(tasks) {
  const dependents = /* @__PURE__ */ new Map();
  for (const task of tasks) {
    for (const id of task.dependsOn ?? []) {
      const list = dependents.get(id);
      if (list) {
        list.push(task.id);
      } else {
        dependents.set(id, [task.id]);
      }
    }
  }
  return dependents;
}
function validateTaskDependencies(tasks) {
  if (!tasks.some((task) => task.dependsOn?.length)) {
    return;
  }
  const remaining = new Map(tasks.map((task) => [task.id, task.dependsOn?.length ?? 0]));
  const ready = [];
  for (const { id, dependsOn } of tasks) {
    if (!dependsOn?.length) {
      ready.push(id);
      continue;
    }
    if (dependsOn.includes(id) || new Set(dependsOn).size !== dependsOn.length) {
      throw new Error(`\u4EFB\u52A1 ${id} \u7684\u524D\u7F6E\u4EFB\u52A1\u4E0D\u80FD\u91CD\u590D\u6216\u5305\u542B\u81EA\u8EAB\u3002`);
    }
    for (const prerequisite of dependsOn) {
      if (!remaining.has(prerequisite)) {
        throw new Error(`\u4EFB\u52A1 ${id} \u7684\u524D\u7F6E\u4EFB\u52A1 ${prerequisite} \u5FC5\u987B\u662F\u672C\u6587\u6863\u4E2D\u7684\u4EFB\u52A1\u3002`);
      }
    }
  }
  const dependents = indexDependents(tasks);
  for (const id of ready) {
    for (const next of dependents.get(id) ?? []) {
      const count = remaining.get(next) - 1;
      remaining.set(next, count);
      if (count === 0) {
        ready.push(next);
      }
    }
  }
  if (ready.length !== tasks.length) {
    throw new Error("\u524D\u7F6E\u4EFB\u52A1\u4E4B\u95F4\u5B58\u5728\u5FAA\u73AF\u4F9D\u8D56\u3002");
  }
}
function validateBlockLinks(blocks) {
  const blockIds = new Set(blocks.map((block) => block.id));
  if (blockIds.size !== blocks.length) {
    throw new Error("Document block identifiers must be unique");
  }
  const tasks = blocks.filter((block) => block.kind === "task");
  validateTaskDependencies(tasks);
  for (const block of tasks) {
    if (!block.relatedBlockIds) {
      continue;
    }
    const relatedIds = new Set(block.relatedBlockIds);
    if (relatedIds.size !== block.relatedBlockIds.length || relatedIds.has(block.id)) {
      throw new Error(`Invalid related block identifiers for task ${block.id}`);
    }
    if (block.relatedBlockIds.some((id) => !blockIds.has(id))) {
      throw new Error(`Missing related block for task ${block.id}`);
    }
  }
}
function parseDocumentContent(input) {
  const content = fields(input, "content");
  const blocks = items(content.blocks, "blocks").map(parseBlock);
  validateBlockLinks(blocks);
  return { blocks };
}
var DocumentSelectionError = class extends Error {
};
function blockIndex(blocks, id) {
  const index = blocks.findIndex((block) => block.id === id);
  if (index < 0) {
    throw new DocumentSelectionError(`Document block ${id} was not found`);
  }
  return index;
}
function sectionBlocks(blocks, id) {
  const index = blockIndex(blocks, id);
  const heading = blocks[index];
  if (heading?.kind !== "heading") {
    throw new DocumentSelectionError(`Document block ${id} is not a heading`);
  }
  const nextHeading = blocks.findIndex(
    (block, position) => position > index && block.kind === "heading" && block.level <= heading.level
  );
  return blocks.slice(index, nextHeading < 0 ? void 0 : nextHeading);
}
function blockText(block) {
  if (block.kind === "heading") {
    return block.text;
  }
  if (block.kind === "text") {
    return block.markdown;
  }
  throw new DocumentSelectionError(`Document block ${block.id} does not support character offsets`);
}
function validOffset(source, offset) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > source.length) {
    return false;
  }
  const previous = source.charCodeAt(offset - 1);
  const next = source.charCodeAt(offset);
  return !(previous >= 55296 && previous <= 56319 && next >= 56320 && next <= 57343);
}
function sliceBlock(block, start, end) {
  if (start === void 0 && end === void 0) {
    return [block];
  }
  const source = blockText(block);
  const first = start ?? 0;
  const last = end ?? source.length;
  if (!validOffset(source, first) || !validOffset(source, last) || first > last) {
    throw new DocumentSelectionError(`Invalid selection offset in document block ${block.id}`);
  }
  if (first === last) {
    return [];
  }
  const selected = source.slice(first, last);
  return block.kind === "heading" ? [{ ...block, text: selected }] : [{ id: block.id, kind: "text", markdown: selected }];
}
function rangeBlocks(blocks, range) {
  const start = blockIndex(blocks, range.startBlockId);
  const end = blockIndex(blocks, range.endBlockId);
  if (end < start) {
    throw new DocumentSelectionError("Document selection end precedes its start");
  }
  const selected = blocks.slice(start, end + 1).flatMap(
    (block, index) => sliceBlock(block, index === 0 ? range.startOffset : void 0, index === end - start ? range.endOffset : void 0)
  );
  if (selected.length === 0) {
    throw new DocumentSelectionError("Document selection is empty");
  }
  return selected;
}
function selectDocumentBlocks(content, selection) {
  const blocks = content.blocks;
  if (selection === void 0) {
    return blocks;
  }
  if ("sectionId" in selection) {
    return sectionBlocks(blocks, selection.sectionId);
  }
  if ("taskId" in selection) {
    return selectDocumentTaskBlocks(content, selection.taskId);
  }
  if ("range" in selection) {
    return rangeBlocks(blocks, selection.range);
  }
  const ids = new Set(selection.blockIds);
  if (ids.size === 0 || ids.size !== selection.blockIds.length) {
    throw new DocumentSelectionError("Invalid document block selection");
  }
  const selected = blocks.filter((block) => ids.has(block.id));
  if (selected.length !== ids.size) {
    throw new DocumentSelectionError("One or more selected document blocks were not found");
  }
  return selected;
}
function selectDocumentTaskBlocks(content, taskId) {
  const task = content.blocks.find((block) => block.id === taskId);
  if (task?.kind !== "task") {
    throw new DocumentSelectionError(`Document task ${taskId} was not found`);
  }
  return selectDocumentBlocks(content, { blockIds: [...task.relatedBlockIds ?? [], taskId] });
}
function documentOutline(blocks) {
  return blocks.filter((block) => block.kind === "heading");
}
function markdownText(text) {
  return text.replace(/[<>]/gu, (character) => character === "<" ? "&lt;" : "&gt;").replace(/([\\`*_\[\]~|])/gu, "\\$1").replace(/\r?\n|\r/gu, " ");
}
function markdownTable(table) {
  const row = (cells) => "| " + cells.map(markdownText).join(" | ") + " |";
  return [row(table.headers), row(table.headers.map(() => "---")), ...table.rows.map(row)].join("\n");
}
function markdownReference(reference2) {
  const source = reference2.source;
  const label = markdownText(reference2.label);
  switch (source.kind) {
    case "workbook":
      return `\u5F15\u7528\u300C${label}\u300D \xB7 \u5DE5\u4F5C\u7C3F \`${source.workbookId}\` \xB7 \u5DE5\u4F5C\u8868 \`${source.sheetId}\` \xB7 \`${source.address}\` \xB7 r${source.revision}`;
    case "whiteboard":
      return `\u5F15\u7528\u300C${label}\u300D \xB7 \u767D\u677F \`${source.boardId}\` \xB7 \u5206\u533A \`${source.regionId}\` \xB7 r${source.revision}`;
    case "html": {
      const locator = markdownText(source.selector);
      const steps = source.reproduction ? "\n\n" + source.reproduction : "";
      return `\u5F15\u7528\u300C${label}\u300D \xB7 HTML \u539F\u578B \`${source.pageId}\` \xB7 \u5143\u7D20 ${locator} \xB7 r${source.revision}${steps}`;
    }
  }
}
function documentTaskBodyMarkdown(task) {
  const parts = [];
  if (task.dependsOn !== void 0) {
    parts.push("\u524D\u7F6E\u4EFB\u52A1\uFF1A" + (task.dependsOn.map(markdownText).join("\u3001") || "\u65E0"));
  }
  if (task.acceptanceSummary !== void 0) {
    parts.push("\u9A8C\u6536\u6458\u8981\uFF1A" + markdownText(task.acceptanceSummary));
  }
  parts.push(task.markdown);
  return parts.join("\n\n");
}
function blockMarkdown(block, options) {
  switch (block.kind) {
    case "heading":
      return "#".repeat(block.level) + " " + markdownText(block.text);
    case "text":
      return block.markdown.trimEnd();
    case "table":
      return markdownTable(block);
    case "figure": {
      const caption = markdownText(block.caption || "\u63D2\u56FE");
      return options.figurePath ? `![${caption}](${options.figurePath(block)})` : `${caption} \xB7 SVG \`${block.id}\``;
    }
    case "image": {
      const caption = markdownText(block.caption || "\u63D2\u56FE");
      return options.imagePath ? `![${caption}](${options.imagePath(block)})` : `${caption} \xB7 \u56FE\u7247 \`${block.id}\``;
    }
    case "reference":
      return markdownReference(block);
    case "task":
      return `**${markdownText(block.id)} ${markdownText(block.title)}**

${documentTaskBodyMarkdown(block)}`.trimEnd();
  }
}
function documentMarkdown(blocks, options = {}) {
  return blocks.map((block) => blockMarkdown(block, options)).filter((markdown) => markdown.length > 0).join("\n\n");
}

// ../../packages/contracts/dist/proto/luming/studio/v1/board_catalog_service_pb.js
var file_luming_studio_v1_board_catalog_service = /* @__PURE__ */ fileDesc("CixsdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX2NhdGFsb2dfc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSJ+ChRXb3JrYmVuY2hQcmVmZXJlbmNlcxITCgZsYXlvdXQYASABKAlIAIgBARISCgV0aGVtZRgCIAEoCUgBiAEBEhgKC3Bpbm5lZF9vbmx5GAMgASgISAKIAQFCCQoHX2xheW91dEIICgZfdGhlbWVCDgoMX3Bpbm5lZF9vbmx5IiAKHkdldFdvcmtiZW5jaFByZWZlcmVuY2VzUmVxdWVzdCJeCh9HZXRXb3JrYmVuY2hQcmVmZXJlbmNlc1Jlc3BvbnNlEjsKC3ByZWZlcmVuY2VzGAEgASgLMiYubHVtaW5nLnN0dWRpby52MS5Xb3JrYmVuY2hQcmVmZXJlbmNlcyJcCiFVcGRhdGVXb3JrYmVuY2hQcmVmZXJlbmNlc1JlcXVlc3QSNwoHY2hhbmdlcxgBIAEoCzImLmx1bWluZy5zdHVkaW8udjEuV29ya2JlbmNoUHJlZmVyZW5jZXMiJAoiVXBkYXRlV29ya2JlbmNoUHJlZmVyZW5jZXNSZXNwb25zZSLLAwoMQm9hcmRTdW1tYXJ5EhAKCGJvYXJkX2lkGAEgASgJEg0KBXRpdGxlGAIgASgJEh4KEXVwZGF0ZWRfYXRfbWlsbGlzGAMgASgESACIAQESDgoGcGlubmVkGAQgASgIEhoKDWVudHJ5X3ZlcnNpb24YBSABKARIAYgBARISCgpjYW5fbWFuYWdlGAYgASgIEh0KEHByZXZpZXdfcmV2aXNpb24YByABKARIAogBARIWCglmb2xkZXJfaWQYCCABKAlIA4gBARIXCgpwcm9qZWN0X2lkGAkgASgJSASIAQESGQoMcHJvamVjdF9uYW1lGAogASgJSAWIAQESMgoIcHVycG9zZXMYCyADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dQdXJwb3NlEhwKD25leHRfdGFnX29mZnNldBgMIAEoDUgGiAEBQhQKEl91cGRhdGVkX2F0X21pbGxpc0IQCg5fZW50cnlfdmVyc2lvbkITChFfcHJldmlld19yZXZpc2lvbkIMCgpfZm9sZGVyX2lkQg0KC19wcm9qZWN0X2lkQg8KDV9wcm9qZWN0X25hbWVCEgoQX25leHRfdGFnX29mZnNldCLOAwoWQ2F0YWxvZ0h0bWxQYWdlU3VtbWFyeRIPCgdwYWdlX2lkGAEgASgJEg0KBXRpdGxlGAIgASgJEh4KEXVwZGF0ZWRfYXRfbWlsbGlzGAMgASgESACIAQESDgoGcGlubmVkGAQgASgIEhoKDWVudHJ5X3ZlcnNpb24YBSABKARIAYgBARISCgpjYW5fbWFuYWdlGAYgASgIEhYKCWZvbGRlcl9pZBgHIAEoCUgCiAEBEhoKDWhlYWRfcmV2aXNpb24YCCABKARIA4gBARIXCgpwcm9qZWN0X2lkGAkgASgJSASIAQESGQoMcHJvamVjdF9uYW1lGAogASgJSAWIAQESMgoIcHVycG9zZXMYCyADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dQdXJwb3NlEhwKD25leHRfdGFnX29mZnNldBgMIAEoDUgGiAEBQhQKEl91cGRhdGVkX2F0X21pbGxpc0IQCg5fZW50cnlfdmVyc2lvbkIMCgpfZm9sZGVyX2lkQhAKDl9oZWFkX3JldmlzaW9uQg0KC19wcm9qZWN0X2lkQg8KDV9wcm9qZWN0X25hbWVCEgoQX25leHRfdGFnX29mZnNldCKNBAoWQ2F0YWxvZ1dvcmtib29rU3VtbWFyeRITCgt3b3JrYm9va19pZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIeChF1cGRhdGVkX2F0X21pbGxpcxgDIAEoBEgAiAEBEg4KBnBpbm5lZBgEIAEoCBIaCg1lbnRyeV92ZXJzaW9uGAUgASgESAGIAQESEgoKY2FuX21hbmFnZRgGIAEoCBIWCglmb2xkZXJfaWQYByABKAlIAogBARIaCg1oZWFkX3JldmlzaW9uGAggASgESAOIAQESFwoKcHJvamVjdF9pZBgJIAEoCUgEiAEBEhkKDHByb2plY3RfbmFtZRgKIAEoCUgFiAEBEjIKCHB1cnBvc2VzGAsgAygLMiAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nUHVycG9zZRIcCg9uZXh0X3RhZ19vZmZzZXQYDCABKA1IBogBARI5CgdwcmV2aWV3GA0gASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nV29ya2Jvb2tQcmV2aWV3QhQKEl91cGRhdGVkX2F0X21pbGxpc0IQCg5fZW50cnlfdmVyc2lvbkIMCgpfZm9sZGVyX2lkQhAKDl9oZWFkX3JldmlzaW9uQg0KC19wcm9qZWN0X2lkQg8KDV9wcm9qZWN0X25hbWVCEgoQX25leHRfdGFnX29mZnNldCKNBAoWQ2F0YWxvZ0RvY3VtZW50U3VtbWFyeRITCgtkb2N1bWVudF9pZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIeChF1cGRhdGVkX2F0X21pbGxpcxgDIAEoBEgAiAEBEg4KBnBpbm5lZBgEIAEoCBIaCg1lbnRyeV92ZXJzaW9uGAUgASgESAGIAQESEgoKY2FuX21hbmFnZRgGIAEoCBIWCglmb2xkZXJfaWQYByABKAlIAogBARIaCg1oZWFkX3JldmlzaW9uGAggASgESAOIAQESFwoKcHJvamVjdF9pZBgJIAEoCUgEiAEBEhkKDHByb2plY3RfbmFtZRgKIAEoCUgFiAEBEjIKCHB1cnBvc2VzGAsgAygLMiAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nUHVycG9zZRIcCg9uZXh0X3RhZ19vZmZzZXQYDCABKA1IBogBARI5CgdwcmV2aWV3GA0gASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRG9jdW1lbnRQcmV2aWV3QhQKEl91cGRhdGVkX2F0X21pbGxpc0IQCg5fZW50cnlfdmVyc2lvbkIMCgpfZm9sZGVyX2lkQhAKDl9oZWFkX3JldmlzaW9uQg0KC19wcm9qZWN0X2lkQg8KDV9wcm9qZWN0X25hbWVCEgoQX25leHRfdGFnX29mZnNldCJVChZDYXRhbG9nRG9jdW1lbnRQcmV2aWV3EjsKBWxpbmVzGAEgAygLMiwubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRG9jdW1lbnRQcmV2aWV3TGluZSJqChpDYXRhbG9nRG9jdW1lbnRQcmV2aWV3TGluZRI+CgRraW5kGAEgASgOMjAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRG9jdW1lbnRQcmV2aWV3TGluZUtpbmQSDAoEdGV4dBgCIAEoCSJ4ChZDYXRhbG9nV29ya2Jvb2tQcmV2aWV3EhIKCnNoZWV0X25hbWUYASABKAkSDwoHY29sdW1ucxgCIAMoCRI5CgRyb3dzGAMgAygLMisubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nV29ya2Jvb2tQcmV2aWV3Um93IisKGUNhdGFsb2dXb3JrYm9va1ByZXZpZXdSb3cSDgoGdmFsdWVzGAEgAygJIlgKDUNhdGFsb2dGb2xkZXISEQoJZm9sZGVyX2lkGAEgASgJEgwKBG5hbWUYAiABKAkSFwoKcHJvamVjdF9pZBgDIAEoCUgAiAEBQg0KC19wcm9qZWN0X2lkIvACChFDYXRhbG9nRm9sZGVySXRlbRIxCgZmb2xkZXIYASABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dGb2xkZXJIABIvCgVib2FyZBgCIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuQm9hcmRTdW1tYXJ5SAASPQoJaHRtbF9wYWdlGAMgASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nSHRtbFBhZ2VTdW1tYXJ5SAASPAoId29ya2Jvb2sYBSABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dXb3JrYm9va1N1bW1hcnlIABI8Cghkb2N1bWVudBgGIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0RvY3VtZW50U3VtbWFyeUgAEh4KEWhhc19jaGlsZF9mb2xkZXJzGAQgASgISAGIAQFCBgoEaXRlbUIUChJfaGFzX2NoaWxkX2ZvbGRlcnMiiQIKEUxpc3RGb2xkZXJSZXF1ZXN0EhYKCWZvbGRlcl9pZBgBIAEoCUgAiAEBEhEKCXBhZ2Vfc2l6ZRgCIAEoDRITCgZvZmZzZXQYAyABKA1IAYgBARIaChJpbmNsdWRlX2h0bWxfcGFnZXMYBCABKAgSFwoKcHJvamVjdF9pZBgFIAEoCUgCiAEBEhkKEWluY2x1ZGVfd29ya2Jvb2tzGAYgASgIEiEKGWluY2x1ZGVfd29ya2Jvb2tfcHJldmlld3MYByABKAgSGQoRaW5jbHVkZV9kb2N1bWVudHMYCCABKAhCDAoKX2ZvbGRlcl9pZEIJCgdfb2Zmc2V0Qg0KC19wcm9qZWN0X2lkIqEBChJMaXN0Rm9sZGVyUmVzcG9uc2USLQoEcGF0aBgBIAMoCzIfLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0ZvbGRlchIyCgVpdGVtcxgCIAMoCzIjLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0ZvbGRlckl0ZW0SGAoLbmV4dF9vZmZzZXQYAyABKA1IAIgBAUIOCgxfbmV4dF9vZmZzZXQikgEKE0NyZWF0ZUZvbGRlclJlcXVlc3QSEQoJZm9sZGVyX2lkGAEgASgJEh0KEHBhcmVudF9mb2xkZXJfaWQYAiABKAlIAIgBARIMCgRuYW1lGAMgASgJEhcKCnByb2plY3RfaWQYBCABKAlIAYgBAUITChFfcGFyZW50X2ZvbGRlcl9pZEINCgtfcHJvamVjdF9pZCJHChRDcmVhdGVGb2xkZXJSZXNwb25zZRIvCgZmb2xkZXIYASABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dGb2xkZXIiNgoTUmVuYW1lRm9sZGVyUmVxdWVzdBIRCglmb2xkZXJfaWQYASABKAkSDAoEbmFtZRgCIAEoCSJHChRSZW5hbWVGb2xkZXJSZXNwb25zZRIvCgZmb2xkZXIYASABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dGb2xkZXIitQEKGE1vdmVCb2FyZFRvRm9sZGVyUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIWCglmb2xkZXJfaWQYAiABKAlIAIgBARIXCgpwcm9qZWN0X2lkGAMgASgJSAGIAQESOQoIaG9zdF9yZWYYBCABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dIb3N0UHJvamVjdFJlZkIMCgpfZm9sZGVyX2lkQg0KC19wcm9qZWN0X2lkInsKGU1vdmVCb2FyZFRvRm9sZGVyUmVzcG9uc2USEAoIYm9hcmRfaWQYASABKAkSFgoJZm9sZGVyX2lkGAIgASgJSACIAQESFwoKcHJvamVjdF9pZBgDIAEoCUgBiAEBQgwKCl9mb2xkZXJfaWRCDQoLX3Byb2plY3RfaWQi+QEKEUxpc3RCb2FyZHNSZXF1ZXN0Eg0KBXF1ZXJ5GAEgASgJEi8KBW9yZGVyGAIgASgOMiAubHVtaW5nLnN0dWRpby52MS5Cb2FyZFNvcnRPcmRlchIRCglwYWdlX3NpemUYAyABKA0SEwoGY3Vyc29yGAQgASgJSACIAQESEwoLcGlubmVkX29ubHkYBSABKAgSEwoGb2Zmc2V0GAYgASgNSAGIAQESIgoVbWF4X3B1cnBvc2VzX3Blcl93b3JrGAcgASgNSAKIAQFCCQoHX2N1cnNvckIJCgdfb2Zmc2V0QhgKFl9tYXhfcHVycG9zZXNfcGVyX3dvcmsihgEKEkxpc3RCb2FyZHNSZXNwb25zZRIuCgZib2FyZHMYASADKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VtbWFyeRIYCgtuZXh0X2N1cnNvchgCIAEoCUgAiAEBEhYKDmNhdGFsb2dfY3Vyc29yGAMgASgJQg4KDF9uZXh0X2N1cnNvciLlBAoQTGlzdFdvcmtzUmVxdWVzdBINCgVxdWVyeRgBIAEoCRIvCgVvcmRlchgCIAEoDjIgLmx1bWluZy5zdHVkaW8udjEuQm9hcmRTb3J0T3JkZXISEQoJcGFnZV9zaXplGAMgASgNEhMKBmN1cnNvchgEIAEoCUgAiAEBEhMKC3Bpbm5lZF9vbmx5GAUgASgIEhMKBm9mZnNldBgGIAEoDUgBiAEBEg8KB3RyYXNoZWQYByABKAgSFwoKcHJvamVjdF9pZBgIIAEoCUgCiAEBEhMKC3B1cnBvc2VfaWRzGAkgAygJEjAKBWtpbmRzGAogAygOMiEubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nV29ya0tpbmQSFwoPdW5hc3NpZ25lZF9vbmx5GAsgASgIEjYKCnRhZ19maWx0ZXIYDCABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dUYWdGaWx0ZXISIgoVbWF4X3B1cnBvc2VzX3Blcl93b3JrGA0gASgNSAOIAQESGQoRaW5jbHVkZV93b3JrYm9va3MYDiABKAgSIQoZaW5jbHVkZV93b3JrYm9va19wcmV2aWV3cxgPIAEoCBIZChFpbmNsdWRlX2RvY3VtZW50cxgQIAEoCBIWCglmb2xkZXJfaWQYESABKAlIBIgBARIbChNpbmNsdWRlX2Rlc2NlbmRhbnRzGBIgASgIQgkKB19jdXJzb3JCCQoHX29mZnNldEINCgtfcHJvamVjdF9pZEIYChZfbWF4X3B1cnBvc2VzX3Blcl93b3JrQgwKCl9mb2xkZXJfaWQiaAoQQ2F0YWxvZ1RhZ0ZpbHRlchILCgNpZHMYASADKAkSMAoFbWF0Y2gYAiABKA4yIS5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dUYWdNYXRjaBIVCg11bnRhZ2dlZF9vbmx5GAMgASgIIrsCCg9DYXRhbG9nV29ya0l0ZW0SLwoFYm9hcmQYASABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VtbWFyeUgAEj0KCWh0bWxfcGFnZRgCIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0h0bWxQYWdlU3VtbWFyeUgAEjwKCHdvcmtib29rGAQgASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nV29ya2Jvb2tTdW1tYXJ5SAASPAoIZG9jdW1lbnQYBSABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dEb2N1bWVudFN1bW1hcnlIABIeChF0cmFzaGVkX2F0X21pbGxpcxgDIAEoBEgBiAEBQgYKBGl0ZW1CFAoSX3RyYXNoZWRfYXRfbWlsbGlzIocBChFMaXN0V29ya3NSZXNwb25zZRIwCgVpdGVtcxgBIAMoCzIhLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1dvcmtJdGVtEhgKC25leHRfY3Vyc29yGAIgASgJSACIAQESFgoOY2F0YWxvZ19jdXJzb3IYAyABKAlCDgoMX25leHRfY3Vyc29yIqMBChNMaXN0V29ya1RhZ3NSZXF1ZXN0EhIKCnByb2plY3RfaWQYASABKAkSNAoJd29ya19raW5kGAIgASgOMiEubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nV29ya0tpbmQSDwoHd29ya19pZBgDIAEoCRIRCglwYWdlX3NpemUYBCABKA0SEwoGb2Zmc2V0GAUgASgNSACIAQFCCQoHX29mZnNldCJwChRMaXN0V29ya1RhZ3NSZXNwb25zZRIuCgR0YWdzGAEgAygLMiAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nUHVycG9zZRIYCgtuZXh0X29mZnNldBgCIAEoDUgAiAEBQg4KDF9uZXh0X29mZnNldCI4CiBXYWl0Rm9yQm9hcmRDYXRhbG9nQ2hhbmdlUmVxdWVzdBIUCgxhZnRlcl9jdXJzb3IYASABKAkiOwohV2FpdEZvckJvYXJkQ2F0YWxvZ0NoYW5nZVJlc3BvbnNlEhYKDmNhdGFsb2dfY3Vyc29yGAEgASgJIl8KE1RyYXNoZWRCb2FyZFN1bW1hcnkSLQoFYm9hcmQYASABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU3VtbWFyeRIZChF0cmFzaGVkX2F0X21pbGxpcxgCIAEoBCKAAgoYTGlzdFRyYXNoZWRCb2FyZHNSZXF1ZXN0Eg0KBXF1ZXJ5GAEgASgJEi8KBW9yZGVyGAIgASgOMiAubHVtaW5nLnN0dWRpby52MS5Cb2FyZFNvcnRPcmRlchIRCglwYWdlX3NpemUYAyABKA0SEwoGY3Vyc29yGAQgASgJSACIAQESEwoLcGlubmVkX29ubHkYBSABKAgSEwoGb2Zmc2V0GAYgASgNSAGIAQESIgoVbWF4X3B1cnBvc2VzX3Blcl93b3JrGAcgASgNSAKIAQFCCQoHX2N1cnNvckIJCgdfb2Zmc2V0QhgKFl9tYXhfcHVycG9zZXNfcGVyX3dvcmsifAoZTGlzdFRyYXNoZWRCb2FyZHNSZXNwb25zZRI1CgZib2FyZHMYASADKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLlRyYXNoZWRCb2FyZFN1bW1hcnkSGAoLbmV4dF9jdXJzb3IYAiABKAlIAIgBAUIOCgxfbmV4dF9jdXJzb3IiYQoYR2V0Qm9hcmRUaHVtYm5haWxSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhUKCHJldmlzaW9uGAIgASgESACIAQESDwoHdHJhc2hlZBgDIAEoCEILCglfcmV2aXNpb24iUAoZR2V0Qm9hcmRUaHVtYm5haWxSZXNwb25zZRIzCgl0aHVtYm5haWwYASABKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkVGh1bWJuYWlsIlgKDkJvYXJkVGh1bWJuYWlsEhUKCHJldmlzaW9uGAEgASgESACIAQESEQoJbWltZV90eXBlGAIgASgJEg8KB2NvbnRlbnQYAyABKAxCCwoJX3JldmlzaW9uIugBChJDcmVhdGVCb2FyZFJlcXVlc3QSEgoKY29tbWFuZF9pZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIWCglmb2xkZXJfaWQYAyABKAlIAIgBARIXCgpwcm9qZWN0X2lkGAQgASgJSAGIAQESOQoIaG9zdF9yZWYYBSABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dIb3N0UHJvamVjdFJlZhIVCg1wdXJwb3NlX25hbWVzGAYgAygJEg8KB3RhZ19pZHMYByADKAlCDAoKX2ZvbGRlcl9pZEINCgtfcHJvamVjdF9pZCJPChNDcmVhdGVCb2FyZFJlc3BvbnNlEjgKB3JlY2VpcHQYASABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dDb21tYW5kUmVjZWlwdCJEChVEdXBsaWNhdGVCb2FyZFJlcXVlc3QSEgoKY29tbWFuZF9pZBgBIAEoCRIXCg9zb3VyY2VfYm9hcmRfaWQYAiABKAkiUgoWRHVwbGljYXRlQm9hcmRSZXNwb25zZRI4CgdyZWNlaXB0GAEgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nQ29tbWFuZFJlY2VpcHQi5wEKEk1hbmFnZUJvYXJkUmVxdWVzdBISCgpjb21tYW5kX2lkGAEgASgJEhAKCGJvYXJkX2lkGAIgASgJEiMKFmV4cGVjdGVkX2VudHJ5X3ZlcnNpb24YAyABKARIAYgBARIPCgV0aXRsZRgEIAEoCUgAEhAKBnBpbm5lZBgFIAEoCEgAEjsKCWxpZmVjeWNsZRgGIAEoDjImLmx1bWluZy5zdHVkaW8udjEuQm9hcmRMaWZlY3ljbGVBY3Rpb25IAEILCglvcGVyYXRpb25CGQoXX2V4cGVjdGVkX2VudHJ5X3ZlcnNpb24iTwoTTWFuYWdlQm9hcmRSZXNwb25zZRI4CgdyZWNlaXB0GAEgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nQ29tbWFuZFJlY2VpcHQiZAoQUHVyZ2VCb2FyZFRhcmdldBIQCghib2FyZF9pZBgBIAEoCRIjChZleHBlY3RlZF9lbnRyeV92ZXJzaW9uGAIgASgESACIAQFCGQoXX2V4cGVjdGVkX2VudHJ5X3ZlcnNpb24iXQoSUHVyZ2VCb2FyZHNSZXF1ZXN0EhIKCmNvbW1hbmRfaWQYASABKAkSMwoHdGFyZ2V0cxgCIAMoCzIiLmx1bWluZy5zdHVkaW8udjEuUHVyZ2VCb2FyZFRhcmdldCJPChNQdXJnZUJvYXJkc1Jlc3BvbnNlEjgKB3JlY2VpcHQYASABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dDb21tYW5kUmVjZWlwdCKAAQoWQ2F0YWxvZ1B1cmdlSXRlbVJlc3VsdBIQCghib2FyZF9pZBgBIAEoCRIRCgdkZWxldGVkGAIgASgISAASNgoIcmVqZWN0ZWQYAyABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dSZWplY3Rpb25IAEIJCgdvdXRjb21lIk0KEkNhdGFsb2dQdXJnZVJlc3VsdBI3CgVpdGVtcxgBIAMoCzIoLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1B1cmdlSXRlbVJlc3VsdCKyAgoVQ2F0YWxvZ0NvbW1hbmRSZWNlaXB0EhIKCmNvbW1hbmRfaWQYASABKAkSMQoHY3JlYXRlZBgCIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuQm9hcmRTdW1tYXJ5SAASNgoIcmVqZWN0ZWQYAyABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dSZWplY3Rpb25IABIxCgdjaGFuZ2VkGAQgASgLMh4ubHVtaW5nLnN0dWRpby52MS5Cb2FyZFN1bW1hcnlIABI2CgZwdXJnZWQYBSABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dQdXJnZVJlc3VsdEgAEhYKCWZvbGRlcl9pZBgGIAEoCUgBiAEBQgkKB291dGNvbWVCDAoKX2ZvbGRlcl9pZCJMChBDYXRhbG9nUmVqZWN0aW9uEjgKBnJlYXNvbhgBIAEoDjIoLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1JlamVjdGlvblJlYXNvbiI1Ch9HZXRDYXRhbG9nQ29tbWFuZFJlY2VpcHRSZXF1ZXN0EhIKCmNvbW1hbmRfaWQYASABKAkiLwoZQ2F0YWxvZ1JlY2VpcHROb3RSZWNvcmRlZBISCgpjb21tYW5kX2lkGAEgASgJIq0BCiBHZXRDYXRhbG9nQ29tbWFuZFJlY2VpcHRSZXNwb25zZRI6CgdyZWNlaXB0GAEgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nQ29tbWFuZFJlY2VpcHRIABJDCgxub3RfcmVjb3JkZWQYAiABKAsyKy5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dSZWNlaXB0Tm90UmVjb3JkZWRIAEIICgZyZXN1bHQiZwoVQ2F0YWxvZ0hvc3RQcm9qZWN0UmVmEg8KB2hvc3RfaWQYASABKAkSEgoKcHJvamVjdF9pZBgCIAEoCRINCgVsYWJlbBgDIAEoCRIRCgRwYXRoGAQgASgJSACIAQFCBwoFX3BhdGgifwoOQ2F0YWxvZ1Byb2plY3QSEgoKcHJvamVjdF9pZBgBIAEoCRIMCgRuYW1lGAIgASgJEjkKCGhvc3RfcmVmGAMgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nSG9zdFByb2plY3RSZWYSEAoIYXJjaGl2ZWQYBCABKAgikwEKDkNhdGFsb2dQdXJwb3NlEhIKCnB1cnBvc2VfaWQYASABKAkSDAoEbmFtZRgCIAEoCRIPCgdyZXRpcmVkGAMgASgIEg8KB3ZlcnNpb24YBCABKAQSDQoFY29sb3IYBSABKAkSGwoOYWZmZWN0ZWRfd29ya3MYBiABKA1IAIgBAUIRCg9fYWZmZWN0ZWRfd29ya3MiYgoTTGlzdFByb2plY3RzUmVxdWVzdBIYChBpbmNsdWRlX2FyY2hpdmVkGAEgASgIEhEKCXBhZ2Vfc2l6ZRgCIAEoDRITCgZvZmZzZXQYAyABKA1IAIgBAUIJCgdfb2Zmc2V0InQKFExpc3RQcm9qZWN0c1Jlc3BvbnNlEjIKCHByb2plY3RzGAEgAygLMiAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nUHJvamVjdBIYCgtuZXh0X29mZnNldBgCIAEoDUgAiAEBQg4KDF9uZXh0X29mZnNldCJ6ChVSZXNvbHZlUHJvamVjdFJlcXVlc3QSFwoKcHJvamVjdF9pZBgBIAEoCUgAiAEBEjkKCGhvc3RfcmVmGAIgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nSG9zdFByb2plY3RSZWZCDQoLX3Byb2plY3RfaWQivQEKFlJlc29sdmVQcm9qZWN0UmVzcG9uc2USMQoHcHJvamVjdBgBIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1Byb2plY3QSMgoIcHVycG9zZXMYAiADKAsyIC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dQdXJwb3NlEiIKFWhvc3RfbWV0YWRhdGFfY2hhbmdlZBgDIAEoCEgAiAEBQhgKFl9ob3N0X21ldGFkYXRhX2NoYW5nZWQiTwoSU3luY1Byb2plY3RSZXF1ZXN0EjkKCGhvc3RfcmVmGAEgASgLMicubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nSG9zdFByb2plY3RSZWYiSAoTU3luY1Byb2plY3RSZXNwb25zZRIxCgdwcm9qZWN0GAEgASgLMiAubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nUHJvamVjdCL4AgoUTWFuYWdlUHVycG9zZVJlcXVlc3QSEgoKcHJvamVjdF9pZBgBIAEoCRI2CgZhY3Rpb24YAiABKA4yJi5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dQdXJwb3NlQWN0aW9uEhcKCnB1cnBvc2VfaWQYAyABKAlIAIgBARIRCgRuYW1lGAQgASgJSAGIAQESFAoHd29ya19pZBgFIAEoCUgCiAEBEjQKCXdvcmtfa2luZBgGIAEoDjIhLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1dvcmtLaW5kEh0KEGV4cGVjdGVkX3ZlcnNpb24YByABKARIA4gBARIXCgpjb21tYW5kX2lkGAggASgJSASIAQESEgoFY29sb3IYCSABKAlIBYgBAUINCgtfcHVycG9zZV9pZEIHCgVfbmFtZUIKCghfd29ya19pZEITChFfZXhwZWN0ZWRfdmVyc2lvbkINCgtfY29tbWFuZF9pZEIICgZfY29sb3Ii6AEKFU1hbmFnZVB1cnBvc2VSZXNwb25zZRIyCghwdXJwb3NlcxgBIAMoCzIgLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1B1cnBvc2USMQoHcHVycG9zZRgCIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ1B1cnBvc2USFgoOYWZmZWN0ZWRfd29ya3MYAyABKA0SFAoHY3JlYXRlZBgEIAEoCEgAiAEBEhsKDmNhdGFsb2dfY3Vyc29yGAUgASgJSAGIAQFCCgoIX2NyZWF0ZWRCEQoPX2NhdGFsb2dfY3Vyc29yIoMBChNGb2xkZXJDb250ZW50Q291bnRzEg8KB2ZvbGRlcnMYASABKA0SDgoGYm9hcmRzGAIgASgNEhIKCmh0bWxfcGFnZXMYAyABKA0SEQoJd29ya2Jvb2tzGAQgASgNEhYKCWRvY3VtZW50cxgFIAEoDUgAiAEBQgwKCl9kb2N1bWVudHMiLwoaUHJldmlld0ZvbGRlckRlbGV0ZVJlcXVlc3QSEQoJZm9sZGVyX2lkGAEgASgJIo8CChNGb2xkZXJEZWxldGVQcmV2aWV3Ei8KBmZvbGRlchgBIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0ZvbGRlchIdChBwYXJlbnRfZm9sZGVyX2lkGAIgASgJSACIAQESNQoGZGlyZWN0GAMgASgLMiUubHVtaW5nLnN0dWRpby52MS5Gb2xkZXJDb250ZW50Q291bnRzEjgKCXJlY3Vyc2l2ZRgEIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuRm9sZGVyQ29udGVudENvdW50cxIPCgd2ZXJzaW9uGAUgASgJEhEKCWNvbmZsaWN0cxgGIAMoCUITChFfcGFyZW50X2ZvbGRlcl9pZCJVChtQcmV2aWV3Rm9sZGVyRGVsZXRlUmVzcG9uc2USNgoHcHJldmlldxgBIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuRm9sZGVyRGVsZXRlUHJldmlldyJ8ChNEZWxldGVGb2xkZXJSZXF1ZXN0EhEKCWZvbGRlcl9pZBgBIAEoCRIWCglyZWN1cnNpdmUYAiABKAhIAIgBARIYChBleHBlY3RlZF92ZXJzaW9uGAMgASgJEhIKCmNvbW1hbmRfaWQYBCABKAlCDAoKX3JlY3Vyc2l2ZSKiAwoURGVsZXRlZENhdGFsb2dGb2xkZXISEAoIYmF0Y2hfaWQYASABKAkSLwoGZm9sZGVyGAIgASgLMh8ubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRm9sZGVyEh0KEHBhcmVudF9mb2xkZXJfaWQYAyABKAlIAIgBARIRCglyZWN1cnNpdmUYBCABKAgSNQoGY291bnRzGAUgASgLMiUubHVtaW5nLnN0dWRpby52MS5Gb2xkZXJDb250ZW50Q291bnRzEhkKEXRyYXNoZWRfYXRfbWlsbGlzGAYgASgEEiAKE29yaWdpbmFsX3Byb2plY3RfaWQYByABKAlIAYgBARIiChVvcmlnaW5hbF9wcm9qZWN0X25hbWUYCCABKAlIAogBARI2Cg1vcmlnaW5hbF9wYXRoGAkgAygLMh8ubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRm9sZGVyQhMKEV9wYXJlbnRfZm9sZGVyX2lkQhYKFF9vcmlnaW5hbF9wcm9qZWN0X2lkQhgKFl9vcmlnaW5hbF9wcm9qZWN0X25hbWUifwoURGVsZXRlRm9sZGVyUmVzcG9uc2USNQoFYmF0Y2gYASABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZWRDYXRhbG9nRm9sZGVyEhwKD3B1cmdlZF9iYXRjaF9pZBgCIAEoCUgAiAEBQhIKEF9wdXJnZWRfYmF0Y2hfaWQiPAoUUmVzdG9yZUZvbGRlclJlcXVlc3QSEAoIYmF0Y2hfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCSJIChVSZXN0b3JlRm9sZGVyUmVzcG9uc2USLwoGZm9sZGVyGAEgASgLMh8ubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRm9sZGVyIi0KGVByZXZpZXdGb2xkZXJQdXJnZVJlcXVlc3QSEAoIYmF0Y2hfaWQYASABKAkiZgoPRm9sZGVyUHVyZ2VXb3JrEg0KBXRpdGxlGAEgASgJEi8KBGtpbmQYAiABKA4yIS5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dXb3JrS2luZBITCgtmb2xkZXJfcGF0aBgDIAMoCSKgAQoSRm9sZGVyUHVyZ2VQcmV2aWV3EhAKCGJhdGNoX2lkGAEgASgJEjUKBmNvdW50cxgCIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuRm9sZGVyQ29udGVudENvdW50cxIPCgd2ZXJzaW9uGAMgASgJEjAKBXdvcmtzGAQgAygLMiEubHVtaW5nLnN0dWRpby52MS5Gb2xkZXJQdXJnZVdvcmsiUwoaUHJldmlld0ZvbGRlclB1cmdlUmVzcG9uc2USNQoHcHJldmlldxgBIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuRm9sZGVyUHVyZ2VQcmV2aWV3IlQKElB1cmdlRm9sZGVyUmVxdWVzdBIQCghiYXRjaF9pZBgBIAEoCRIYChBleHBlY3RlZF92ZXJzaW9uGAIgASgJEhIKCmNvbW1hbmRfaWQYAyABKAkiXQoSRm9sZGVyUHVyZ2VSZWNlaXB0EhAKCGJhdGNoX2lkGAEgASgJEjUKBmNvdW50cxgCIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuRm9sZGVyQ29udGVudENvdW50cyJMChNQdXJnZUZvbGRlclJlc3BvbnNlEjUKB3JlY2VpcHQYASABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkZvbGRlclB1cmdlUmVjZWlwdCKWAQoZTGlzdERlbGV0ZWRGb2xkZXJzUmVxdWVzdBIXCgpwcm9qZWN0X2lkGAEgASgJSACIAQESEQoJcGFnZV9zaXplGAIgASgNEhMKBm9mZnNldBgDIAEoDUgBiAEBEhMKBmN1cnNvchgEIAEoCUgCiAEBQg0KC19wcm9qZWN0X2lkQgkKB19vZmZzZXRCCQoHX2N1cnNvciKpAQoaTGlzdERlbGV0ZWRGb2xkZXJzUmVzcG9uc2USNwoHYmF0Y2hlcxgBIAMoCzImLmx1bWluZy5zdHVkaW8udjEuRGVsZXRlZENhdGFsb2dGb2xkZXISGAoLbmV4dF9vZmZzZXQYAiABKA1IAIgBARIYCgtuZXh0X2N1cnNvchgDIAEoCUgBiAEBQg4KDF9uZXh0X29mZnNldEIOCgxfbmV4dF9jdXJzb3IqawoOQm9hcmRTb3J0T3JkZXISIAocQk9BUkRfU09SVF9PUkRFUl9VTlNQRUNJRklFRBAAEhsKF0JPQVJEX1NPUlRfT1JERVJfUkVDRU5UEAESGgoWQk9BUkRfU09SVF9PUkRFUl9USVRMRRACKo4CCh5DYXRhbG9nRG9jdW1lbnRQcmV2aWV3TGluZUtpbmQSMgouQ0FUQUxPR19ET0NVTUVOVF9QUkVWSUVXX0xJTkVfS0lORF9VTlNQRUNJRklFRBAAEi4KKkNBVEFMT0dfRE9DVU1FTlRfUFJFVklFV19MSU5FX0tJTkRfSEVBRElORxABEisKJ0NBVEFMT0dfRE9DVU1FTlRfUFJFVklFV19MSU5FX0tJTkRfVEVYVBACEiwKKENBVEFMT0dfRE9DVU1FTlRfUFJFVklFV19MSU5FX0tJTkRfVEFCTEUQAxItCilDQVRBTE9HX0RPQ1VNRU5UX1BSRVZJRVdfTElORV9LSU5EX0ZJR1VSRRAEKmoKD0NhdGFsb2dUYWdNYXRjaBIhCh1DQVRBTE9HX1RBR19NQVRDSF9VTlNQRUNJRklFRBAAEhkKFUNBVEFMT0dfVEFHX01BVENIX0FMTBABEhkKFUNBVEFMT0dfVEFHX01BVENIX0FOWRACKoQBChRCb2FyZExpZmVjeWNsZUFjdGlvbhImCiJCT0FSRF9MSUZFQ1lDTEVfQUNUSU9OX1VOU1BFQ0lGSUVEEAASIAocQk9BUkRfTElGRUNZQ0xFX0FDVElPTl9UUkFTSBABEiIKHkJPQVJEX0xJRkVDWUNMRV9BQ1RJT05fUkVTVE9SRRACKoIDChZDYXRhbG9nUmVqZWN0aW9uUmVhc29uEigKJENBVEFMT0dfUkVKRUNUSU9OX1JFQVNPTl9VTlNQRUNJRklFRBAAEioKJkNBVEFMT0dfUkVKRUNUSU9OX1JFQVNPTl9JTlZBTElEX1RJVExFEAESLQopQ0FUQUxPR19SRUpFQ1RJT05fUkVBU09OX0NPTU1BTkRfSURfUkVVU0UQAhImCiJDQVRBTE9HX1JFSkVDVElPTl9SRUFTT05fRk9SQklEREVOEAMSMgouQ0FUQUxPR19SRUpFQ1RJT05fUkVBU09OX0VOVFJZX1ZFUlNJT05fQ0hBTkdFRBAEEioKJkNBVEFMT0dfUkVKRUNUSU9OX1JFQVNPTl9TVEFURV9DSEFOR0VEEAUSLAooQ0FUQUxPR19SRUpFQ1RJT05fUkVBU09OX0lOVkFMSURfQ09NTUFORBAGEi0KKUNBVEFMT0dfUkVKRUNUSU9OX1JFQVNPTl9GT0xERVJfTk9UX0ZPVU5EEAcqtwEKD0NhdGFsb2dXb3JrS2luZBIhCh1DQVRBTE9HX1dPUktfS0lORF9VTlNQRUNJRklFRBAAEiAKHENBVEFMT0dfV09SS19LSU5EX1dISVRFQk9BUkQQARIfChtDQVRBTE9HX1dPUktfS0lORF9IVE1MX1BBR0UQAhIeChpDQVRBTE9HX1dPUktfS0lORF9XT1JLQk9PSxADEh4KGkNBVEFMT0dfV09SS19LSU5EX0RPQ1VNRU5UEAQqhAMKFENhdGFsb2dQdXJwb3NlQWN0aW9uEiYKIkNBVEFMT0dfUFVSUE9TRV9BQ1RJT05fVU5TUEVDSUZJRUQQABIfChtDQVRBTE9HX1BVUlBPU0VfQUNUSU9OX0xJU1QQARIhCh1DQVRBTE9HX1BVUlBPU0VfQUNUSU9OX0VOQUJMRRACEiEKHUNBVEFMT0dfUFVSUE9TRV9BQ1RJT05fQVRUQUNIEAMSIQodQ0FUQUxPR19QVVJQT1NFX0FDVElPTl9ERVRBQ0gQBBIpCiVDQVRBTE9HX1BVUlBPU0VfQUNUSU9OX1BSRVZJRVdfUkVUSVJFEAUSIQodQ0FUQUxPR19QVVJQT1NFX0FDVElPTl9SRVRJUkUQBhImCiJDQVRBTE9HX1BVUlBPU0VfQUNUSU9OX1VORE9fUkVUSVJFEAcSIQodQ0FUQUxPR19QVVJQT1NFX0FDVElPTl9DUkVBVEUQCBIhCh1DQVRBTE9HX1BVUlBPU0VfQUNUSU9OX1VQREFURRAJMocWChNCb2FyZENhdGFsb2dTZXJ2aWNlElcKCkxpc3RCb2FyZHMSIy5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RCb2FyZHNSZXF1ZXN0GiQubHVtaW5nLnN0dWRpby52MS5MaXN0Qm9hcmRzUmVzcG9uc2USVAoJTGlzdFdvcmtzEiIubHVtaW5nLnN0dWRpby52MS5MaXN0V29ya3NSZXF1ZXN0GiMubHVtaW5nLnN0dWRpby52MS5MaXN0V29ya3NSZXNwb25zZRJdCgxMaXN0V29ya1RhZ3MSJS5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RXb3JrVGFnc1JlcXVlc3QaJi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RXb3JrVGFnc1Jlc3BvbnNlEl0KDExpc3RQcm9qZWN0cxIlLmx1bWluZy5zdHVkaW8udjEuTGlzdFByb2plY3RzUmVxdWVzdBomLmx1bWluZy5zdHVkaW8udjEuTGlzdFByb2plY3RzUmVzcG9uc2USYwoOUmVzb2x2ZVByb2plY3QSJy5sdW1pbmcuc3R1ZGlvLnYxLlJlc29sdmVQcm9qZWN0UmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuUmVzb2x2ZVByb2plY3RSZXNwb25zZRJaCgtTeW5jUHJvamVjdBIkLmx1bWluZy5zdHVkaW8udjEuU3luY1Byb2plY3RSZXF1ZXN0GiUubHVtaW5nLnN0dWRpby52MS5TeW5jUHJvamVjdFJlc3BvbnNlEmAKDU1hbmFnZVB1cnBvc2USJi5sdW1pbmcuc3R1ZGlvLnYxLk1hbmFnZVB1cnBvc2VSZXF1ZXN0GicubHVtaW5nLnN0dWRpby52MS5NYW5hZ2VQdXJwb3NlUmVzcG9uc2UScgoTUHJldmlld0ZvbGRlckRlbGV0ZRIsLmx1bWluZy5zdHVkaW8udjEuUHJldmlld0ZvbGRlckRlbGV0ZVJlcXVlc3QaLS5sdW1pbmcuc3R1ZGlvLnYxLlByZXZpZXdGb2xkZXJEZWxldGVSZXNwb25zZRJdCgxEZWxldGVGb2xkZXISJS5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUZvbGRlclJlcXVlc3QaJi5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUZvbGRlclJlc3BvbnNlEmAKDVJlc3RvcmVGb2xkZXISJi5sdW1pbmcuc3R1ZGlvLnYxLlJlc3RvcmVGb2xkZXJSZXF1ZXN0GicubHVtaW5nLnN0dWRpby52MS5SZXN0b3JlRm9sZGVyUmVzcG9uc2USbwoSUHJldmlld0ZvbGRlclB1cmdlEisubHVtaW5nLnN0dWRpby52MS5QcmV2aWV3Rm9sZGVyUHVyZ2VSZXF1ZXN0GiwubHVtaW5nLnN0dWRpby52MS5QcmV2aWV3Rm9sZGVyUHVyZ2VSZXNwb25zZRJaCgtQdXJnZUZvbGRlchIkLmx1bWluZy5zdHVkaW8udjEuUHVyZ2VGb2xkZXJSZXF1ZXN0GiUubHVtaW5nLnN0dWRpby52MS5QdXJnZUZvbGRlclJlc3BvbnNlEm8KEkxpc3REZWxldGVkRm9sZGVycxIrLmx1bWluZy5zdHVkaW8udjEuTGlzdERlbGV0ZWRGb2xkZXJzUmVxdWVzdBosLmx1bWluZy5zdHVkaW8udjEuTGlzdERlbGV0ZWRGb2xkZXJzUmVzcG9uc2USVwoKTGlzdEZvbGRlchIjLmx1bWluZy5zdHVkaW8udjEuTGlzdEZvbGRlclJlcXVlc3QaJC5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RGb2xkZXJSZXNwb25zZRJdCgxDcmVhdGVGb2xkZXISJS5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZUZvbGRlclJlcXVlc3QaJi5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZUZvbGRlclJlc3BvbnNlEl0KDFJlbmFtZUZvbGRlchIlLmx1bWluZy5zdHVkaW8udjEuUmVuYW1lRm9sZGVyUmVxdWVzdBomLmx1bWluZy5zdHVkaW8udjEuUmVuYW1lRm9sZGVyUmVzcG9uc2USbAoRTW92ZUJvYXJkVG9Gb2xkZXISKi5sdW1pbmcuc3R1ZGlvLnYxLk1vdmVCb2FyZFRvRm9sZGVyUmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuTW92ZUJvYXJkVG9Gb2xkZXJSZXNwb25zZRKEAQoZV2FpdEZvckJvYXJkQ2F0YWxvZ0NoYW5nZRIyLmx1bWluZy5zdHVkaW8udjEuV2FpdEZvckJvYXJkQ2F0YWxvZ0NoYW5nZVJlcXVlc3QaMy5sdW1pbmcuc3R1ZGlvLnYxLldhaXRGb3JCb2FyZENhdGFsb2dDaGFuZ2VSZXNwb25zZRJsChFMaXN0VHJhc2hlZEJvYXJkcxIqLmx1bWluZy5zdHVkaW8udjEuTGlzdFRyYXNoZWRCb2FyZHNSZXF1ZXN0GisubHVtaW5nLnN0dWRpby52MS5MaXN0VHJhc2hlZEJvYXJkc1Jlc3BvbnNlEmwKEUdldEJvYXJkVGh1bWJuYWlsEioubHVtaW5nLnN0dWRpby52MS5HZXRCb2FyZFRodW1ibmFpbFJlcXVlc3QaKy5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkVGh1bWJuYWlsUmVzcG9uc2USWgoLQ3JlYXRlQm9hcmQSJC5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZUJvYXJkUmVxdWVzdBolLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlQm9hcmRSZXNwb25zZRJjCg5EdXBsaWNhdGVCb2FyZBInLmx1bWluZy5zdHVkaW8udjEuRHVwbGljYXRlQm9hcmRSZXF1ZXN0GigubHVtaW5nLnN0dWRpby52MS5EdXBsaWNhdGVCb2FyZFJlc3BvbnNlEloKC01hbmFnZUJvYXJkEiQubHVtaW5nLnN0dWRpby52MS5NYW5hZ2VCb2FyZFJlcXVlc3QaJS5sdW1pbmcuc3R1ZGlvLnYxLk1hbmFnZUJvYXJkUmVzcG9uc2USWgoLUHVyZ2VCb2FyZHMSJC5sdW1pbmcuc3R1ZGlvLnYxLlB1cmdlQm9hcmRzUmVxdWVzdBolLmx1bWluZy5zdHVkaW8udjEuUHVyZ2VCb2FyZHNSZXNwb25zZRKBAQoYR2V0Q2F0YWxvZ0NvbW1hbmRSZWNlaXB0EjEubHVtaW5nLnN0dWRpby52MS5HZXRDYXRhbG9nQ29tbWFuZFJlY2VpcHRSZXF1ZXN0GjIubHVtaW5nLnN0dWRpby52MS5HZXRDYXRhbG9nQ29tbWFuZFJlY2VpcHRSZXNwb25zZRJ+ChdHZXRXb3JrYmVuY2hQcmVmZXJlbmNlcxIwLmx1bWluZy5zdHVkaW8udjEuR2V0V29ya2JlbmNoUHJlZmVyZW5jZXNSZXF1ZXN0GjEubHVtaW5nLnN0dWRpby52MS5HZXRXb3JrYmVuY2hQcmVmZXJlbmNlc1Jlc3BvbnNlEocBChpVcGRhdGVXb3JrYmVuY2hQcmVmZXJlbmNlcxIzLmx1bWluZy5zdHVkaW8udjEuVXBkYXRlV29ya2JlbmNoUHJlZmVyZW5jZXNSZXF1ZXN0GjQubHVtaW5nLnN0dWRpby52MS5VcGRhdGVXb3JrYmVuY2hQcmVmZXJlbmNlc1Jlc3BvbnNlYgZwcm90bzM");
var CatalogCommandReceiptSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_board_catalog_service, 50);
var BoardSortOrderSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 0);
var BoardSortOrder = /* @__PURE__ */ tsEnum(BoardSortOrderSchema);
var CatalogDocumentPreviewLineKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 1);
var CatalogDocumentPreviewLineKind = /* @__PURE__ */ tsEnum(CatalogDocumentPreviewLineKindSchema);
var CatalogTagMatchSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 2);
var CatalogTagMatch = /* @__PURE__ */ tsEnum(CatalogTagMatchSchema);
var BoardLifecycleActionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 3);
var BoardLifecycleAction = /* @__PURE__ */ tsEnum(BoardLifecycleActionSchema);
var CatalogRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 4);
var CatalogRejectionReason = /* @__PURE__ */ tsEnum(CatalogRejectionReasonSchema);
var CatalogWorkKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 5);
var CatalogWorkKind = /* @__PURE__ */ tsEnum(CatalogWorkKindSchema);
var CatalogPurposeActionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_catalog_service, 6);
var CatalogPurposeAction = /* @__PURE__ */ tsEnum(CatalogPurposeActionSchema);
var BoardCatalogService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_catalog_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/document_service_pb.js
var file_luming_studio_v1_document_service = /* @__PURE__ */ fileDesc("CidsdW1pbmcvc3R1ZGlvL3YxL2RvY3VtZW50X3NlcnZpY2UucHJvdG8SEGx1bWluZy5zdHVkaW8udjEihAEKEERvY3VtZW50U25hcHNob3QSNwoFZW50cnkYASABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dEb2N1bWVudFN1bW1hcnkSFQoIcmV2aXNpb24YAiABKARIAIgBARITCgtibG9ja3NfanNvbhgDIAEoCUILCglfcmV2aXNpb24i7QEKFUNyZWF0ZURvY3VtZW50UmVxdWVzdBISCgpjb21tYW5kX2lkGAEgASgJEg0KBXRpdGxlGAIgASgJEhYKCWZvbGRlcl9pZBgDIAEoCUgAiAEBEhcKCnByb2plY3RfaWQYBCABKAlIAYgBARI5Cghob3N0X3JlZhgFIAEoCzInLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0hvc3RQcm9qZWN0UmVmEhgKC2Jsb2Nrc19qc29uGAYgASgJSAKIAQFCDAoKX2ZvbGRlcl9pZEINCgtfcHJvamVjdF9pZEIOCgxfYmxvY2tzX2pzb24iTgoWQ3JlYXRlRG9jdW1lbnRSZXNwb25zZRI0Cghkb2N1bWVudBgBIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuRG9jdW1lbnRTbmFwc2hvdCJOChNSZWFkRG9jdW1lbnRSZXF1ZXN0EhMKC2RvY3VtZW50X2lkGAEgASgJEhUKCHJldmlzaW9uGAIgASgESACIAQFCCwoJX3JldmlzaW9uIkwKFFJlYWREb2N1bWVudFJlc3BvbnNlEjQKCGRvY3VtZW50GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Eb2N1bWVudFNuYXBzaG90IosBChVVcGRhdGVEb2N1bWVudFJlcXVlc3QSEwoLZG9jdW1lbnRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIeChFleHBlY3RlZF9yZXZpc2lvbhgDIAEoBEgAiAEBEhMKC2Jsb2Nrc19qc29uGAQgASgJQhQKEl9leHBlY3RlZF9yZXZpc2lvbiJOChZVcGRhdGVEb2N1bWVudFJlc3BvbnNlEjQKCGRvY3VtZW50GAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5Eb2N1bWVudFNuYXBzaG90IlwKDE1vdmVEb2N1bWVudBIWCglmb2xkZXJfaWQYASABKAlIAIgBARIXCgpwcm9qZWN0X2lkGAIgASgJSAGIAQFCDAoKX2ZvbGRlcl9pZEINCgtfcHJvamVjdF9pZCKgAgoVTWFuYWdlRG9jdW1lbnRSZXF1ZXN0EhMKC2RvY3VtZW50X2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSIwoWZXhwZWN0ZWRfZW50cnlfdmVyc2lvbhgDIAEoBEgBiAEBEg8KBXRpdGxlGAQgASgJSAASEAoGcGlubmVkGAUgASgISAASLgoEbW92ZRgGIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuTW92ZURvY3VtZW50SAASPgoJbGlmZWN5Y2xlGAcgASgOMikubHVtaW5nLnN0dWRpby52MS5Eb2N1bWVudExpZmVjeWNsZUFjdGlvbkgAQgsKCW9wZXJhdGlvbkIZChdfZXhwZWN0ZWRfZW50cnlfdmVyc2lvbiJRChZNYW5hZ2VEb2N1bWVudFJlc3BvbnNlEjcKBWVudHJ5GAEgASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nRG9jdW1lbnRTdW1tYXJ5IngKHExpc3REb2N1bWVudFJldmlzaW9uc1JlcXVlc3QSEwoLZG9jdW1lbnRfaWQYASABKAkSHAoPYmVmb3JlX3JldmlzaW9uGAIgASgESACIAQESEQoJcGFnZV9zaXplGAMgASgNQhIKEF9iZWZvcmVfcmV2aXNpb24iWAoXRG9jdW1lbnRSZXZpc2lvblN1bW1hcnkSFQoIcmV2aXNpb24YASABKARIAIgBARIZChF1cGRhdGVkX2F0X21pbGxpcxgCIAEoBEILCglfcmV2aXNpb24imQEKHUxpc3REb2N1bWVudFJldmlzaW9uc1Jlc3BvbnNlEjwKCXJldmlzaW9ucxgBIAMoCzIpLmx1bWluZy5zdHVkaW8udjEuRG9jdW1lbnRSZXZpc2lvblN1bW1hcnkSIQoUbmV4dF9iZWZvcmVfcmV2aXNpb24YAiABKARIAIgBAUIXChVfbmV4dF9iZWZvcmVfcmV2aXNpb24iiAEKFUV4cG9ydERvY3VtZW50UmVxdWVzdBITCgtkb2N1bWVudF9pZBgBIAEoCRIVCghyZXZpc2lvbhgCIAEoBEgAiAEBEjYKBmZvcm1hdBgDIAEoDjImLmx1bWluZy5zdHVkaW8udjEuRG9jdW1lbnRFeHBvcnRGb3JtYXRCCwoJX3JldmlzaW9uIlEKFkV4cG9ydERvY3VtZW50UmVzcG9uc2USEAoIZmlsZW5hbWUYASABKAkSDwoHY29udGVudBgCIAEoDBIUCgxjb250ZW50X3R5cGUYAyABKAkqtQEKF0RvY3VtZW50TGlmZWN5Y2xlQWN0aW9uEikKJURPQ1VNRU5UX0xJRkVDWUNMRV9BQ1RJT05fVU5TUEVDSUZJRUQQABIjCh9ET0NVTUVOVF9MSUZFQ1lDTEVfQUNUSU9OX1RSQVNIEAESJQohRE9DVU1FTlRfTElGRUNZQ0xFX0FDVElPTl9SRVNUT1JFEAISIwofRE9DVU1FTlRfTElGRUNZQ0xFX0FDVElPTl9QVVJHRRADKqUBChREb2N1bWVudEV4cG9ydEZvcm1hdBImCiJET0NVTUVOVF9FWFBPUlRfRk9STUFUX1VOU1BFQ0lGSUVEEAASHwobRE9DVU1FTlRfRVhQT1JUX0ZPUk1BVF9ET0NYEAESIwofRE9DVU1FTlRfRVhQT1JUX0ZPUk1BVF9NQVJLRE9XThACEh8KG0RPQ1VNRU5UX0VYUE9SVF9GT1JNQVRfSFRNTBADMv4ECg9Eb2N1bWVudFNlcnZpY2USYwoOQ3JlYXRlRG9jdW1lbnQSJy5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZURvY3VtZW50UmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlRG9jdW1lbnRSZXNwb25zZRJdCgxSZWFkRG9jdW1lbnQSJS5sdW1pbmcuc3R1ZGlvLnYxLlJlYWREb2N1bWVudFJlcXVlc3QaJi5sdW1pbmcuc3R1ZGlvLnYxLlJlYWREb2N1bWVudFJlc3BvbnNlEmMKDlVwZGF0ZURvY3VtZW50EicubHVtaW5nLnN0dWRpby52MS5VcGRhdGVEb2N1bWVudFJlcXVlc3QaKC5sdW1pbmcuc3R1ZGlvLnYxLlVwZGF0ZURvY3VtZW50UmVzcG9uc2USYwoOTWFuYWdlRG9jdW1lbnQSJy5sdW1pbmcuc3R1ZGlvLnYxLk1hbmFnZURvY3VtZW50UmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuTWFuYWdlRG9jdW1lbnRSZXNwb25zZRJ4ChVMaXN0RG9jdW1lbnRSZXZpc2lvbnMSLi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3REb2N1bWVudFJldmlzaW9uc1JlcXVlc3QaLy5sdW1pbmcuc3R1ZGlvLnYxLkxpc3REb2N1bWVudFJldmlzaW9uc1Jlc3BvbnNlEmMKDkV4cG9ydERvY3VtZW50EicubHVtaW5nLnN0dWRpby52MS5FeHBvcnREb2N1bWVudFJlcXVlc3QaKC5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydERvY3VtZW50UmVzcG9uc2ViBnByb3RvMw", [file_luming_studio_v1_board_catalog_service]);
var DocumentLifecycleActionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_document_service, 0);
var DocumentLifecycleAction = /* @__PURE__ */ tsEnum(DocumentLifecycleActionSchema);
var DocumentExportFormatSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_document_service, 1);
var DocumentExportFormat = /* @__PURE__ */ tsEnum(DocumentExportFormatSchema);
var DocumentService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_document_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/workbook_service_pb.js
var file_luming_studio_v1_workbook_service = /* @__PURE__ */ fileDesc("CidsdW1pbmcvc3R1ZGlvL3YxL3dvcmtib29rX3NlcnZpY2UucHJvdG8SEGx1bWluZy5zdHVkaW8udjEiYQoRV29ya2Jvb2tOb3RlUmFuZ2USEQoJc3RhcnRfcm93GAEgASgNEg8KB2VuZF9yb3cYAiABKA0SFAoMc3RhcnRfY29sdW1uGAMgASgNEhIKCmVuZF9jb2x1bW4YBCABKA0i6gEKDFdvcmtib29rTm90ZRIPCgdub3RlX2lkGAEgASgJEhMKC3dvcmtib29rX2lkGAIgASgJEhAKCHNoZWV0X2lkGAMgASgJEhAKCHJldmlzaW9uGAQgASgEEjIKBXJhbmdlGAUgASgLMiMubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va05vdGVSYW5nZRIMCgR0ZXh0GAYgASgJEhkKEWNyZWF0ZWRfYXRfbWlsbGlzGAcgASgEEjMKBnJhbmdlcxgIIAMoCzIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tOb3RlUmFuZ2Ui8QEKGUNyZWF0ZVdvcmtib29rTm90ZVJlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSEAoIc2hlZXRfaWQYAiABKAkSFQoIcmV2aXNpb24YAyABKARIAIgBARIyCgVyYW5nZRgEIAEoCzIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tOb3RlUmFuZ2USDAoEdGV4dBgFIAEoCRISCgpjb21tYW5kX2lkGAYgASgJEjMKBnJhbmdlcxgHIAMoCzIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tOb3RlUmFuZ2VCCwoJX3JldmlzaW9uIkoKGkNyZWF0ZVdvcmtib29rTm90ZVJlc3BvbnNlEiwKBG5vdGUYASABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rTm90ZSJjChhMaXN0V29ya2Jvb2tOb3Rlc1JlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSFQoIc2hlZXRfaWQYAiABKAlIAIgBARIOCgZvZmZzZXQYAyABKA1CCwoJX3NoZWV0X2lkInQKGUxpc3RXb3JrYm9va05vdGVzUmVzcG9uc2USLQoFbm90ZXMYASADKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rTm90ZRIYCgtuZXh0X29mZnNldBgCIAEoDUgAiAEBQg4KDF9uZXh0X29mZnNldCI+ChZHZXRXb3JrYm9va05vdGVSZXF1ZXN0EhMKC3dvcmtib29rX2lkGAEgASgJEg8KB25vdGVfaWQYAiABKAkiRwoXR2V0V29ya2Jvb2tOb3RlUmVzcG9uc2USLAoEbm90ZRgBIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tOb3RlIkEKGURlbGV0ZVdvcmtib29rTm90ZVJlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSDwoHbm90ZV9pZBgCIAEoCSItChpEZWxldGVXb3JrYm9va05vdGVSZXNwb25zZRIPCgdub3RlX2lkGAEgASgJIm8KDVdvcmtib29rVmFsdWUSDgoEdGV4dBgBIAEoCUgAEhAKBm51bWJlchgCIAEoAUgAEhEKB2Jvb2xlYW4YAyABKAhIABIUCgdmb3JtdWxhGAQgASgJSAGIAQFCBwoFdmFsdWVCCgoIX2Zvcm11bGEiMQoOV29ya2Jvb2tDb2x1bW4SEQoJY29sdW1uX2lkGAEgASgJEgwKBG5hbWUYAiABKAkiTgoLV29ya2Jvb2tSb3cSDgoGcm93X2lkGAEgASgJEi8KBnZhbHVlcxgCIAMoCzIfLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tWYWx1ZSLXAQoUV29ya2Jvb2tTaGVldFN1bW1hcnkSEAoIc2hlZXRfaWQYASABKAkSDAoEbmFtZRgCIAEoCRIxCgdjb2x1bW5zGAMgAygLMiAubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NvbHVtbhIRCglyb3dfY291bnQYBCABKA0SGAoLbmF0aXZlX2pzb24YBSABKAlIAIgBARIvCgZjaGFydHMYBiADKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQ2hhcnRCDgoMX25hdGl2ZV9qc29uImIKEldvcmtib29rQ2hhcnRSYW5nZRIRCglzdGFydF9yb3cYASABKA0SDwoHZW5kX3JvdxgCIAEoDRIUCgxzdGFydF9jb2x1bW4YAyABKA0SEgoKZW5kX2NvbHVtbhgEIAEoDSJ8ChVXb3JrYm9va0NoYXJ0UG9zaXRpb24SCwoDcm93GAEgASgNEg4KBmNvbHVtbhgCIAEoDRIVCghvZmZzZXRfeBgDIAEoAUgAiAEBEhUKCG9mZnNldF95GAQgASgBSAGIAQFCCwoJX29mZnNldF94QgsKCV9vZmZzZXRfeSLOAQoNV29ya2Jvb2tDaGFydBIKCgJpZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIxCgR0eXBlGAMgASgOMiMubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NoYXJ0VHlwZRI0CgZzb3VyY2UYBCABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQ2hhcnRSYW5nZRI5Cghwb3NpdGlvbhgFIAEoCzInLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tDaGFydFBvc2l0aW9uIvIBChVXb3JrYm9va1NoZWV0U25hcHNob3QSEAoIc2hlZXRfaWQYASABKAkSDAoEbmFtZRgCIAEoCRIxCgdjb2x1bW5zGAMgAygLMiAubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NvbHVtbhIrCgRyb3dzGAQgAygLMh0ubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1JvdxIYCgtuYXRpdmVfanNvbhgFIAEoCUgAiAEBEi8KBmNoYXJ0cxgGIAMoCzIfLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tDaGFydEIOCgxfbmF0aXZlX2pzb24izwIKCFdvcmtib29rEhMKC3dvcmtib29rX2lkGAEgASgJEg0KBXRpdGxlGAIgASgJEhAKCHJldmlzaW9uGAMgASgEEjYKBnNoZWV0cxgEIAMoCzImLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tTaGVldFN1bW1hcnkSDgoGcGlubmVkGAUgASgIEhUKDWVudHJ5X3ZlcnNpb24YBiABKAQSGQoRdXBkYXRlZF9hdF9taWxsaXMYByABKAQSFgoJZm9sZGVyX2lkGAggASgJSACIAQESFwoKcHJvamVjdF9pZBgJIAEoCUgBiAEBEg8KB3RhZ19pZHMYCiADKAkSHgoRdHJhc2hlZF9hdF9taWxsaXMYCyABKARIAogBAUIMCgpfZm9sZGVyX2lkQg0KC19wcm9qZWN0X2lkQhQKEl90cmFzaGVkX2F0X21pbGxpcyJDChBXb3JrYm9va0lucHV0Um93Ei8KBnZhbHVlcxgBIAMoCzIfLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tWYWx1ZSJqChJXb3JrYm9va0lucHV0U2hlZXQSDAoEbmFtZRgBIAEoCRIUCgxjb2x1bW5fbmFtZXMYAiADKAkSMAoEcm93cxgDIAMoCzIiLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tJbnB1dFJvdyLPAQoVQ3JlYXRlV29ya2Jvb2tSZXF1ZXN0EhIKCmNvbW1hbmRfaWQYASABKAkSDQoFdGl0bGUYAiABKAkSFwoKcHJvamVjdF9pZBgDIAEoCUgAiAEBEhYKCWZvbGRlcl9pZBgEIAEoCUgBiAEBEg8KB3RhZ19pZHMYBSADKAkSNAoGc2hlZXRzGAYgAygLMiQubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0lucHV0U2hlZXRCDQoLX3Byb2plY3RfaWRCDAoKX2ZvbGRlcl9pZCJGChZDcmVhdGVXb3JrYm9va1Jlc3BvbnNlEiwKCHdvcmtib29rGAEgASgLMhoubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9vayJrChJHZXRXb3JrYm9va1JlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSFQoIcmV2aXNpb24YAiABKARIAIgBARIcChRpbmNsdWRlX3ByZXNlbnRhdGlvbhgDIAEoCEILCglfcmV2aXNpb24iQwoTR2V0V29ya2Jvb2tSZXNwb25zZRIsCgh3b3JrYm9vaxgBIAEoCzIaLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2siuQEKGFJlYWRXb3JrYm9va1JhbmdlUmVxdWVzdBITCgt3b3JrYm9va19pZBgBIAEoCRIQCghzaGVldF9pZBgCIAEoCRIVCghyZXZpc2lvbhgDIAEoBEgAiAEBEhIKCnJvd19vZmZzZXQYBCABKA0SEQoJcm93X2xpbWl0GAUgASgNEhUKDWNvbHVtbl9vZmZzZXQYBiABKA0SFAoMY29sdW1uX2xpbWl0GAcgASgNQgsKCV9yZXZpc2lvbiKQAgoZUmVhZFdvcmtib29rUmFuZ2VSZXNwb25zZRIQCghyZXZpc2lvbhgBIAEoBBIQCghzaGVldF9pZBgCIAEoCRISCgpyb3dfb2Zmc2V0GAMgASgNEhUKDWNvbHVtbl9vZmZzZXQYBCABKA0SEgoKdG90YWxfcm93cxgFIAEoDRIxCgdjb2x1bW5zGAYgAygLMiAubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NvbHVtbhIrCgRyb3dzGAcgAygLMh0ubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1JvdxIcCg9uZXh0X3Jvd19vZmZzZXQYCCABKA1IAIgBAUISChBfbmV4dF9yb3dfb2Zmc2V0IrgCChhGaW5kV29ya2Jvb2tDZWxsc1JlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSFQoIc2hlZXRfaWQYAiABKAlIAIgBARIVCghyZXZpc2lvbhgDIAEoBEgBiAEBEjgKBXJhbmdlGAQgASgLMiQubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NoYXJ0UmFuZ2VIAogBARINCgVxdWVyeRgFIAEoCRI1CghtYXRjaF9pbhgGIAEoDjIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tGaW5kTWF0Y2gSEgoKbWF0Y2hfY2FzZRgHIAEoCBIRCglwYWdlX3NpemUYCCABKA0SDgoGY3Vyc29yGAkgASgJQgsKCV9zaGVldF9pZEILCglfcmV2aXNpb25CCAoGX3JhbmdlIpwCChFXb3JrYm9va0NlbGxNYXRjaBIQCghzaGVldF9pZBgBIAEoCRISCgpzaGVldF9uYW1lGAIgASgJEgsKA3JvdxgDIAEoDRIOCgZjb2x1bW4YBCABKA0SEwoGcm93X2lkGAUgASgJSACIAQESEQoJY29sdW1uX2lkGAYgASgJEi0KBGNlbGwYByABKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rVmFsdWUSFQoNbWF0Y2hlZF92YWx1ZRgIIAEoCBIXCg9tYXRjaGVkX2Zvcm11bGEYCSABKAgSFwoPdmFsdWVfdHJ1bmNhdGVkGAogASgIEhkKEWZvcm11bGFfdHJ1bmNhdGVkGAsgASgIQgkKB19yb3dfaWQijQEKGUZpbmRXb3JrYm9va0NlbGxzUmVzcG9uc2USEAoIcmV2aXNpb24YASABKAQSNAoHbWF0Y2hlcxgCIAMoCzIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tDZWxsTWF0Y2gSGAoLbmV4dF9jdXJzb3IYAyABKAlIAIgBAUIOCgxfbmV4dF9jdXJzb3IiZQoQV29ya2Jvb2tDZWxsRWRpdBIOCgZyb3dfaWQYASABKAkSEQoJY29sdW1uX2lkGAIgASgJEi4KBXZhbHVlGAMgASgLMh8ubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1ZhbHVlIlcKEFdvcmtib29rU2V0Q2VsbHMSEAoIc2hlZXRfaWQYASABKAkSMQoFY2VsbHMYAiADKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQ2VsbEVkaXQiWAoSV29ya2Jvb2tBcHBlbmRSb3dzEhAKCHNoZWV0X2lkGAEgASgJEjAKBHJvd3MYAiADKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rSW5wdXRSb3ciPwoVV29ya2Jvb2tBcHBlbmRDb2x1bW5zEhAKCHNoZWV0X2lkGAEgASgJEhQKDGNvbHVtbl9uYW1lcxgCIAMoCSJJChRXb3JrYm9va1JlbmFtZUNvbHVtbhIQCghzaGVldF9pZBgBIAEoCRIRCgljb2x1bW5faWQYAiABKAkSDAoEbmFtZRgDIAEoCSI1ChNXb3JrYm9va1JlbmFtZVNoZWV0EhAKCHNoZWV0X2lkGAEgASgJEgwKBG5hbWUYAiABKAkiUAoVV29ya2Jvb2tSZXBsYWNlU2hlZXRzEjcKBnNoZWV0cxgBIAMoCzInLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tTaGVldFNuYXBzaG90IkgKEldvcmtib29rQXBwbHlCYXRjaBIyCgVlZGl0cxgBIAMoCzIjLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tCYXRjaEVkaXQilwMKEVdvcmtib29rQmF0Y2hFZGl0EhAKCHNoZWV0X2lkGAEgASgJEjsKC3dyaXRlX3JhbmdlGAIgASgLMiQubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1dyaXRlUmFuZ2VIABI9Cgxmb3JtYXRfcmFuZ2UYAyABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rRm9ybWF0UmFuZ2VIABI/Cgp2YWxpZGF0aW9uGAQgASgLMikubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1ZhbGlkYXRpb25SYW5nZUgAEjIKBmZyZWV6ZRgFIAEoCzIgLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tGcmVlemVIABI8CglkaW1lbnNpb24YBiABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rRGltZW5zaW9uU2l6ZUgAEjQKBWNoYXJ0GAcgASgLMiMubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NoYXJ0RWRpdEgAQgsKCW9wZXJhdGlvbiJXChJXb3JrYm9va1dyaXRlUmFuZ2USDwoHYWRkcmVzcxgBIAEoCRIwCgRyb3dzGAIgAygLMiIubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0lucHV0Um93IlsKE1dvcmtib29rRm9ybWF0UmFuZ2USDwoHYWRkcmVzcxgBIAEoCRIzCgVzdHlsZRgCIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tSYW5nZVN0eWxlIrIBChRXb3JrYm9va051bWJlckZvcm1hdBI4CgRraW5kGAEgASgOMioubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va051bWJlckZvcm1hdEtpbmQSGwoOZGVjaW1hbF9wbGFjZXMYAiABKA1IAIgBARIcCg9jdXJyZW5jeV9zeW1ib2wYAyABKAlIAYgBAUIRCg9fZGVjaW1hbF9wbGFjZXNCEgoQX2N1cnJlbmN5X3N5bWJvbCK0AQoOV29ya2Jvb2tCb3JkZXISNgoGcHJlc2V0GAEgASgOMiYubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0JvcmRlclByZXNldBISCgVjb2xvchgCIAEoCUgAiAEBEj0KCmxpbmVfc3R5bGUYAyABKA4yJC5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQm9yZGVyTGluZUgBiAEBQggKBl9jb2xvckINCgtfbGluZV9zdHlsZSL7BAoSV29ya2Jvb2tSYW5nZVN0eWxlEj0KDW51bWJlcl9mb3JtYXQYASABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rTnVtYmVyRm9ybWF0EhgKC2ZvbnRfZmFtaWx5GAIgASgJSACIAQESFgoJZm9udF9zaXplGAMgASgNSAGIAQESEQoEYm9sZBgEIAEoCEgCiAEBEhMKBml0YWxpYxgFIAEoCEgDiAEBEhYKCXVuZGVybGluZRgGIAEoCEgEiAEBEhcKCnRleHRfY29sb3IYByABKAlIBYgBARIXCgpmaWxsX2NvbG9yGAggASgJSAaIAQESSAoQaG9yaXpvbnRhbF9hbGlnbhgJIAEoDjIpLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tIb3Jpem9udGFsQWxpZ25IB4gBARJECg52ZXJ0aWNhbF9hbGlnbhgKIAEoDjInLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tWZXJ0aWNhbEFsaWduSAiIAQESMQoEd3JhcBgLIAEoDjIeLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tXcmFwSAmIAQESMAoGYm9yZGVyGAwgASgLMiAubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0JvcmRlckIOCgxfZm9udF9mYW1pbHlCDAoKX2ZvbnRfc2l6ZUIHCgVfYm9sZEIJCgdfaXRhbGljQgwKCl91bmRlcmxpbmVCDQoLX3RleHRfY29sb3JCDQoLX2ZpbGxfY29sb3JCEwoRX2hvcml6b250YWxfYWxpZ25CEQoPX3ZlcnRpY2FsX2FsaWduQgcKBV93cmFwIoIBChdXb3JrYm9va1ZhbGlkYXRpb25SYW5nZRIPCgdhZGRyZXNzGAEgASgJEjgKBGxpc3QYAiABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rVmFsaWRhdGlvbkxpc3RIABIPCgVjbGVhchgDIAEoCEgAQgsKCW9wZXJhdGlvbiJYChZXb3JrYm9va1ZhbGlkYXRpb25MaXN0Eg4KBnZhbHVlcxgBIAMoCRIbCg5yZWplY3RfaW52YWxpZBgCIAEoCEgAiAEBQhEKD19yZWplY3RfaW52YWxpZCIvCg5Xb3JrYm9va0ZyZWV6ZRIMCgRyb3dzGAEgASgNEg8KB2NvbHVtbnMYAiABKA0ihwEKFVdvcmtib29rRGltZW5zaW9uU2l6ZRI1CgRheGlzGAEgASgOMicubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0RpbWVuc2lvbkF4aXMSDQoFc3RhcnQYAiABKA0SEAoDZW5kGAMgASgNSACIAQESDgoGcGl4ZWxzGAQgASgBQgYKBF9lbmQi8AEKEldvcmtib29rQ2hhcnRQYXRjaBIKCgJpZBgBIAEoCRISCgV0aXRsZRgCIAEoCUgAiAEBEjYKBHR5cGUYAyABKA4yIy5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQ2hhcnRUeXBlSAGIAQESNAoGc291cmNlGAQgASgLMiQubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0NoYXJ0UmFuZ2USOQoIcG9zaXRpb24YBSABKAsyJy5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQ2hhcnRQb3NpdGlvbkIICgZfdGl0bGVCBwoFX3R5cGUipgEKEVdvcmtib29rQ2hhcnRFZGl0EjEKBmNyZWF0ZRgBIAEoCzIfLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tDaGFydEgAEjYKBnVwZGF0ZRgCIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tDaGFydFBhdGNoSAASGQoPZGVsZXRlX2NoYXJ0X2lkGAMgASgJSABCCwoJb3BlcmF0aW9uIpUFChVVcGRhdGVXb3JrYm9va1JlcXVlc3QSEgoKY29tbWFuZF9pZBgBIAEoCRITCgt3b3JrYm9va19pZBgCIAEoCRIeChFleHBlY3RlZF9yZXZpc2lvbhgDIAEoBEgBiAEBEjkKCWFkZF9zaGVldBgEIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tJbnB1dFNoZWV0SAASNwoJc2V0X2NlbGxzGAUgASgLMiIubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1NldENlbGxzSAASOwoLYXBwZW5kX3Jvd3MYBiABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rQXBwZW5kUm93c0gAEkEKDmFwcGVuZF9jb2x1bW5zGAcgASgLMicubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va0FwcGVuZENvbHVtbnNIABI/Cg1yZW5hbWVfY29sdW1uGAggASgLMiYubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1JlbmFtZUNvbHVtbkgAEj0KDHJlbmFtZV9zaGVldBgJIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tSZW5hbWVTaGVldEgAEkEKDnJlcGxhY2Vfc2hlZXRzGAogASgLMicubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1JlcGxhY2VTaGVldHNIABI7CgthcHBseV9iYXRjaBgMIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tBcHBseUJhdGNoSAASHAoUaW5jbHVkZV9wcmVzZW50YXRpb24YCyABKAhCCwoJb3BlcmF0aW9uQhQKEl9leHBlY3RlZF9yZXZpc2lvbiJGChZVcGRhdGVXb3JrYm9va1Jlc3BvbnNlEiwKCHdvcmtib29rGAEgASgLMhoubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9vayJcCgxNb3ZlV29ya2Jvb2sSFwoKcHJvamVjdF9pZBgBIAEoCUgAiAEBEhYKCWZvbGRlcl9pZBgCIAEoCUgBiAEBQg0KC19wcm9qZWN0X2lkQgwKCl9mb2xkZXJfaWQioAIKFU1hbmFnZVdvcmtib29rUmVxdWVzdBISCgpjb21tYW5kX2lkGAEgASgJEhMKC3dvcmtib29rX2lkGAIgASgJEiMKFmV4cGVjdGVkX2VudHJ5X3ZlcnNpb24YAyABKARIAYgBARIPCgV0aXRsZRgEIAEoCUgAEhAKBnBpbm5lZBgFIAEoCEgAEi4KBG1vdmUYBiABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLk1vdmVXb3JrYm9va0gAEj4KCWxpZmVjeWNsZRgHIAEoDjIpLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2tMaWZlY3ljbGVBY3Rpb25IAEILCglvcGVyYXRpb25CGQoXX2V4cGVjdGVkX2VudHJ5X3ZlcnNpb24iRgoWTWFuYWdlV29ya2Jvb2tSZXNwb25zZRIsCgh3b3JrYm9vaxgBIAEoCzIaLmx1bWluZy5zdHVkaW8udjEuV29ya2Jvb2siWgoQV29ya2Jvb2tSZXZpc2lvbhIQCghyZXZpc2lvbhgBIAEoBBIeChF1cGRhdGVkX2F0X21pbGxpcxgCIAEoBEgAiAEBQhQKEl91cGRhdGVkX2F0X21pbGxpcyJ4ChxMaXN0V29ya2Jvb2tSZXZpc2lvbnNSZXF1ZXN0EhMKC3dvcmtib29rX2lkGAEgASgJEhwKD2JlZm9yZV9yZXZpc2lvbhgCIAEoBEgAiAEBEhEKCXBhZ2Vfc2l6ZRgDIAEoDUISChBfYmVmb3JlX3JldmlzaW9uIqsBCh1MaXN0V29ya2Jvb2tSZXZpc2lvbnNSZXNwb25zZRIXCg9sYXRlc3RfcmV2aXNpb24YASABKAQSNQoJcmV2aXNpb25zGAIgAygLMiIubHVtaW5nLnN0dWRpby52MS5Xb3JrYm9va1JldmlzaW9uEiEKFG5leHRfYmVmb3JlX3JldmlzaW9uGAMgASgESACIAQFCFwoVX25leHRfYmVmb3JlX3JldmlzaW9uIogBChVFeHBvcnRXb3JrYm9va1JlcXVlc3QSEwoLd29ya2Jvb2tfaWQYASABKAkSFQoIcmV2aXNpb24YAiABKARIAIgBARI2CgZmb3JtYXQYAyABKA4yJi5sdW1pbmcuc3R1ZGlvLnYxLldvcmtib29rRXhwb3J0Rm9ybWF0QgsKCV9yZXZpc2lvbiI8ChZFeHBvcnRXb3JrYm9va1Jlc3BvbnNlEhEKCWZpbGVfbmFtZRgBIAEoCRIPCgdjb250ZW50GAIgASgMKrABChFXb3JrYm9va0NoYXJ0VHlwZRIjCh9XT1JLQk9PS19DSEFSVF9UWVBFX1VOU1BFQ0lGSUVEEAASHgoaV09SS0JPT0tfQ0hBUlRfVFlQRV9DT0xVTU4QARIbChdXT1JLQk9PS19DSEFSVF9UWVBFX0JBUhACEhwKGFdPUktCT09LX0NIQVJUX1RZUEVfTElORRADEhsKF1dPUktCT09LX0NIQVJUX1RZUEVfUElFEAQqlgEKEVdvcmtib29rRmluZE1hdGNoEiMKH1dPUktCT09LX0ZJTkRfTUFUQ0hfVU5TUEVDSUZJRUQQABIdChlXT1JLQk9PS19GSU5EX01BVENIX1ZBTFVFEAESHwobV09SS0JPT0tfRklORF9NQVRDSF9GT1JNVUxBEAISHAoYV09SS0JPT0tfRklORF9NQVRDSF9CT1RIEAMqtwIKGFdvcmtib29rTnVtYmVyRm9ybWF0S2luZBIrCidXT1JLQk9PS19OVU1CRVJfRk9STUFUX0tJTkRfVU5TUEVDSUZJRUQQABInCiNXT1JLQk9PS19OVU1CRVJfRk9STUFUX0tJTkRfR0VORVJBTBABEiQKIFdPUktCT09LX05VTUJFUl9GT1JNQVRfS0lORF9URVhUEAISJgoiV09SS0JPT0tfTlVNQkVSX0ZPUk1BVF9LSU5EX05VTUJFUhADEigKJFdPUktCT09LX05VTUJFUl9GT1JNQVRfS0lORF9DVVJSRU5DWRAEEicKI1dPUktCT09LX05VTUJFUl9GT1JNQVRfS0lORF9QRVJDRU5UEAUSJAogV09SS0JPT0tfTlVNQkVSX0ZPUk1BVF9LSU5EX0RBVEUQBiqzAQoXV29ya2Jvb2tIb3Jpem9udGFsQWxpZ24SKQolV09SS0JPT0tfSE9SSVpPTlRBTF9BTElHTl9VTlNQRUNJRklFRBAAEiIKHldPUktCT09LX0hPUklaT05UQUxfQUxJR05fTEVGVBABEiQKIFdPUktCT09LX0hPUklaT05UQUxfQUxJR05fQ0VOVEVSEAISIwofV09SS0JPT0tfSE9SSVpPTlRBTF9BTElHTl9SSUdIVBADKqkBChVXb3JrYm9va1ZlcnRpY2FsQWxpZ24SJwojV09SS0JPT0tfVkVSVElDQUxfQUxJR05fVU5TUEVDSUZJRUQQABIfChtXT1JLQk9PS19WRVJUSUNBTF9BTElHTl9UT1AQARIiCh5XT1JLQk9PS19WRVJUSUNBTF9BTElHTl9DRU5URVIQAhIiCh5XT1JLQk9PS19WRVJUSUNBTF9BTElHTl9CT1RUT00QAyp5CgxXb3JrYm9va1dyYXASHQoZV09SS0JPT0tfV1JBUF9VTlNQRUNJRklFRBAAEhYKEldPUktCT09LX1dSQVBfQ0xJUBABEhoKFldPUktCT09LX1dSQVBfT1ZFUkZMT1cQAhIWChJXT1JLQk9PS19XUkFQX1dSQVAQAyq9AwoUV29ya2Jvb2tCb3JkZXJQcmVzZXQSJgoiV09SS0JPT0tfQk9SREVSX1BSRVNFVF9VTlNQRUNJRklFRBAAEh8KG1dPUktCT09LX0JPUkRFUl9QUkVTRVRfTk9ORRABEh4KGldPUktCT09LX0JPUkRFUl9QUkVTRVRfQUxMEAISIgoeV09SS0JPT0tfQk9SREVSX1BSRVNFVF9PVVRTSURFEAMSIQodV09SS0JPT0tfQk9SREVSX1BSRVNFVF9JTlNJREUQBBIeChpXT1JLQk9PS19CT1JERVJfUFJFU0VUX1RPUBAFEiEKHVdPUktCT09LX0JPUkRFUl9QUkVTRVRfQk9UVE9NEAYSHwobV09SS0JPT0tfQk9SREVSX1BSRVNFVF9MRUZUEAcSIAocV09SS0JPT0tfQk9SREVSX1BSRVNFVF9SSUdIVBAIEiUKIVdPUktCT09LX0JPUkRFUl9QUkVTRVRfSE9SSVpPTlRBTBAJEiMKH1dPUktCT09LX0JPUkRFUl9QUkVTRVRfVkVSVElDQUwQChIjCh9XT1JLQk9PS19CT1JERVJfUFJFU0VUX0RJQUdPTkFMEAsq3AEKEldvcmtib29rQm9yZGVyTGluZRIkCiBXT1JLQk9PS19CT1JERVJfTElORV9VTlNQRUNJRklFRBAAEh0KGVdPUktCT09LX0JPUkRFUl9MSU5FX1RISU4QARIfChtXT1JLQk9PS19CT1JERVJfTElORV9ET1RURUQQAhIfChtXT1JLQk9PS19CT1JERVJfTElORV9EQVNIRUQQAxIfChtXT1JLQk9PS19CT1JERVJfTElORV9NRURJVU0QBBIeChpXT1JLQk9PS19CT1JERVJfTElORV9USElDSxAFKoUBChVXb3JrYm9va0RpbWVuc2lvbkF4aXMSJwojV09SS0JPT0tfRElNRU5TSU9OX0FYSVNfVU5TUEVDSUZJRUQQABIfChtXT1JLQk9PS19ESU1FTlNJT05fQVhJU19ST1cQARIiCh5XT1JLQk9PS19ESU1FTlNJT05fQVhJU19DT0xVTU4QAiq1AQoXV29ya2Jvb2tMaWZlY3ljbGVBY3Rpb24SKQolV09SS0JPT0tfTElGRUNZQ0xFX0FDVElPTl9VTlNQRUNJRklFRBAAEiMKH1dPUktCT09LX0xJRkVDWUNMRV9BQ1RJT05fVFJBU0gQARIlCiFXT1JLQk9PS19MSUZFQ1lDTEVfQUNUSU9OX1JFU1RPUkUQAhIjCh9XT1JLQk9PS19MSUZFQ1lDTEVfQUNUSU9OX1BVUkdFEAMqgAEKFFdvcmtib29rRXhwb3J0Rm9ybWF0EiYKIldPUktCT09LX0VYUE9SVF9GT1JNQVRfVU5TUEVDSUZJRUQQABIfChtXT1JLQk9PS19FWFBPUlRfRk9STUFUX1hMU1gQARIfChtXT1JLQk9PS19FWFBPUlRfRk9STUFUX0hUTUwQAjKPCgoPV29ya2Jvb2tTZXJ2aWNlEmMKDkNyZWF0ZVdvcmtib29rEicubHVtaW5nLnN0dWRpby52MS5DcmVhdGVXb3JrYm9va1JlcXVlc3QaKC5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZVdvcmtib29rUmVzcG9uc2USWgoLR2V0V29ya2Jvb2sSJC5sdW1pbmcuc3R1ZGlvLnYxLkdldFdvcmtib29rUmVxdWVzdBolLmx1bWluZy5zdHVkaW8udjEuR2V0V29ya2Jvb2tSZXNwb25zZRJvChJDcmVhdGVXb3JrYm9va05vdGUSKy5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZVdvcmtib29rTm90ZVJlcXVlc3QaLC5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZVdvcmtib29rTm90ZVJlc3BvbnNlEmwKEUxpc3RXb3JrYm9va05vdGVzEioubHVtaW5nLnN0dWRpby52MS5MaXN0V29ya2Jvb2tOb3Rlc1JlcXVlc3QaKy5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RXb3JrYm9va05vdGVzUmVzcG9uc2USZgoPR2V0V29ya2Jvb2tOb3RlEigubHVtaW5nLnN0dWRpby52MS5HZXRXb3JrYm9va05vdGVSZXF1ZXN0GikubHVtaW5nLnN0dWRpby52MS5HZXRXb3JrYm9va05vdGVSZXNwb25zZRJvChJEZWxldGVXb3JrYm9va05vdGUSKy5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZVdvcmtib29rTm90ZVJlcXVlc3QaLC5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZVdvcmtib29rTm90ZVJlc3BvbnNlEmwKEVJlYWRXb3JrYm9va1JhbmdlEioubHVtaW5nLnN0dWRpby52MS5SZWFkV29ya2Jvb2tSYW5nZVJlcXVlc3QaKy5sdW1pbmcuc3R1ZGlvLnYxLlJlYWRXb3JrYm9va1JhbmdlUmVzcG9uc2USbAoRRmluZFdvcmtib29rQ2VsbHMSKi5sdW1pbmcuc3R1ZGlvLnYxLkZpbmRXb3JrYm9va0NlbGxzUmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuRmluZFdvcmtib29rQ2VsbHNSZXNwb25zZRJjCg5VcGRhdGVXb3JrYm9vaxInLmx1bWluZy5zdHVkaW8udjEuVXBkYXRlV29ya2Jvb2tSZXF1ZXN0GigubHVtaW5nLnN0dWRpby52MS5VcGRhdGVXb3JrYm9va1Jlc3BvbnNlEmMKDk1hbmFnZVdvcmtib29rEicubHVtaW5nLnN0dWRpby52MS5NYW5hZ2VXb3JrYm9va1JlcXVlc3QaKC5sdW1pbmcuc3R1ZGlvLnYxLk1hbmFnZVdvcmtib29rUmVzcG9uc2USYwoORXhwb3J0V29ya2Jvb2sSJy5sdW1pbmcuc3R1ZGlvLnYxLkV4cG9ydFdvcmtib29rUmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuRXhwb3J0V29ya2Jvb2tSZXNwb25zZRJ4ChVMaXN0V29ya2Jvb2tSZXZpc2lvbnMSLi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RXb3JrYm9va1JldmlzaW9uc1JlcXVlc3QaLy5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RXb3JrYm9va1JldmlzaW9uc1Jlc3BvbnNlYgZwcm90bzM");
var WorkbookValueSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_workbook_service, 10);
var WorkbookChartTypeSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 0);
var WorkbookChartType = /* @__PURE__ */ tsEnum(WorkbookChartTypeSchema);
var WorkbookFindMatchSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 1);
var WorkbookFindMatch = /* @__PURE__ */ tsEnum(WorkbookFindMatchSchema);
var WorkbookNumberFormatKindSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 2);
var WorkbookNumberFormatKind = /* @__PURE__ */ tsEnum(WorkbookNumberFormatKindSchema);
var WorkbookHorizontalAlignSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 3);
var WorkbookHorizontalAlign = /* @__PURE__ */ tsEnum(WorkbookHorizontalAlignSchema);
var WorkbookVerticalAlignSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 4);
var WorkbookVerticalAlign = /* @__PURE__ */ tsEnum(WorkbookVerticalAlignSchema);
var WorkbookWrapSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 5);
var WorkbookWrap = /* @__PURE__ */ tsEnum(WorkbookWrapSchema);
var WorkbookBorderPresetSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 6);
var WorkbookBorderPreset = /* @__PURE__ */ tsEnum(WorkbookBorderPresetSchema);
var WorkbookBorderLineSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 7);
var WorkbookBorderLine = /* @__PURE__ */ tsEnum(WorkbookBorderLineSchema);
var WorkbookDimensionAxisSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 8);
var WorkbookDimensionAxis = /* @__PURE__ */ tsEnum(WorkbookDimensionAxisSchema);
var WorkbookLifecycleActionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 9);
var WorkbookLifecycleAction = /* @__PURE__ */ tsEnum(WorkbookLifecycleActionSchema);
var WorkbookExportFormatSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_workbook_service, 10);
var WorkbookExportFormat = /* @__PURE__ */ tsEnum(WorkbookExportFormatSchema);
var WorkbookService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_workbook_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/board_archive_service_pb.js
var file_luming_studio_v1_board_archive_service = /* @__PURE__ */ fileDesc("CixsdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX2FyY2hpdmVfc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSJdChNCb2FyZEFzc2V0UmVmZXJlbmNlEhAKCGFzc2V0X2lkGAEgASgJEgsKA3NyYxgCIAEoCRISCgptZWRpYV90eXBlGAMgASgJEhMKC2J5dGVfbGVuZ3RoGAQgASgNImgKFkxpc3RCb2FyZEFzc2V0c1JlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEwoGY3Vyc29yGAIgASgJSACIAQESEgoFbGltaXQYAyABKA1IAYgBAUIJCgdfY3Vyc29yQggKBl9saW1pdCJ6ChdMaXN0Qm9hcmRBc3NldHNSZXNwb25zZRI1CgZhc3NldHMYASADKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkQXNzZXRSZWZlcmVuY2USGAoLbmV4dF9jdXJzb3IYAiABKAlIAIgBAUIOCgxfbmV4dF9jdXJzb3IiUAoXSW1wb3J0Qm9hcmRBc3NldFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIPCgdjb250ZW50GAMgASgMIpcBChhJbXBvcnRCb2FyZEFzc2V0UmVzcG9uc2USNgoFYXNzZXQYASABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkQXNzZXRSZWZlcmVuY2VIABI5CghyZWplY3RlZBgCIAEoDjIlLmx1bWluZy5zdHVkaW8udjEuQm9hcmRBc3NldFJlamVjdGlvbkgAQggKBnJlc3VsdCI9ChdEZWxldGVCb2FyZEFzc2V0UmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIQCghhc3NldF9pZBgCIAEoCSJyChhEZWxldGVCb2FyZEFzc2V0UmVzcG9uc2USEQoHcmVtb3ZlZBgBIAEoCUgAEjkKCHJlamVjdGVkGAIgASgOMiUubHVtaW5nLnN0dWRpby52MS5Cb2FyZEFzc2V0UmVqZWN0aW9uSABCCAoGcmVzdWx0IlUKGkltcG9ydEJvYXJkQXJjaGl2ZVJlc3BvbnNlEjcKB3JlY2VpcHQYASABKAsyJi5sdW1pbmcuc3R1ZGlvLnYxLkFyY2hpdmVJbXBvcnRSZWNlaXB0IqgBChRBcmNoaXZlSW1wb3J0UmVjZWlwdBISCgpjb21tYW5kX2lkGAEgASgJEjMKCGltcG9ydGVkGAIgASgLMh8ubHVtaW5nLnN0dWRpby52MS5JbXBvcnRlZEJvYXJkSAASPAoIcmVqZWN0ZWQYAyABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkFyY2hpdmVJbXBvcnRSZWplY3Rpb25IAEIJCgdvdXRjb21lIjAKDUltcG9ydGVkQm9hcmQSEAoIYm9hcmRfaWQYASABKAkSDQoFdGl0bGUYAiABKAkiaQoWQXJjaGl2ZUltcG9ydFJlamVjdGlvbhI+CgZyZWFzb24YASABKA4yLi5sdW1pbmcuc3R1ZGlvLnYxLkFyY2hpdmVJbXBvcnRSZWplY3Rpb25SZWFzb24SDwoHbWVzc2FnZRgCIAEoCSI0Ch5HZXRBcmNoaXZlSW1wb3J0UmVjZWlwdFJlcXVlc3QSEgoKY29tbWFuZF9pZBgBIAEoCSI1Ch9BcmNoaXZlSW1wb3J0UmVjZWlwdE5vdFJlY29yZGVkEhIKCmNvbW1hbmRfaWQYASABKAkisQEKH0dldEFyY2hpdmVJbXBvcnRSZWNlaXB0UmVzcG9uc2USOQoHcmVjZWlwdBgBIAEoCzImLmx1bWluZy5zdHVkaW8udjEuQXJjaGl2ZUltcG9ydFJlY2VpcHRIABJJCgxub3RfcmVjb3JkZWQYAiABKAsyMS5sdW1pbmcuc3R1ZGlvLnYxLkFyY2hpdmVJbXBvcnRSZWNlaXB0Tm90UmVjb3JkZWRIAEIICgZyZXN1bHQqhwIKE0JvYXJkQXNzZXRSZWplY3Rpb24SJQohQk9BUkRfQVNTRVRfUkVKRUNUSU9OX1VOU1BFQ0lGSUVEEAASJwojQk9BUkRfQVNTRVRfUkVKRUNUSU9OX0lOVkFMSURfTUVESUEQARIjCh9CT0FSRF9BU1NFVF9SRUpFQ1RJT05fVE9PX0xBUkdFEAISKgomQk9BUkRfQVNTRVRfUkVKRUNUSU9OX0NPTU1BTkRfSURfUkVVU0UQAxIjCh9CT0FSRF9BU1NFVF9SRUpFQ1RJT05fTk9UX0ZPVU5EEAQSKgomQk9BUkRfQVNTRVRfUkVKRUNUSU9OX1JFRkVSRU5DRV9JTl9VU0UQBSqtAgocQXJjaGl2ZUltcG9ydFJlamVjdGlvblJlYXNvbhIvCitBUkNISVZFX0lNUE9SVF9SRUpFQ1RJT05fUkVBU09OX1VOU1BFQ0lGSUVEEAASMwovQVJDSElWRV9JTVBPUlRfUkVKRUNUSU9OX1JFQVNPTl9JTlZBTElEX0FSQ0hJVkUQARI3CjNBUkNISVZFX0lNUE9SVF9SRUpFQ1RJT05fUkVBU09OX1VOU1VQUE9SVEVEX1ZFUlNJT04QAhI4CjRBUkNISVZFX0lNUE9SVF9SRUpFQ1RJT05fUkVBU09OX0lOQ09NUEFUSUJMRV9DT05URU5UEAMSNAowQVJDSElWRV9JTVBPUlRfUkVKRUNUSU9OX1JFQVNPTl9DT01NQU5EX0lEX1JFVVNFEAQy0wMKE0JvYXJkQXJjaGl2ZVNlcnZpY2USfgoXR2V0QXJjaGl2ZUltcG9ydFJlY2VpcHQSMC5sdW1pbmcuc3R1ZGlvLnYxLkdldEFyY2hpdmVJbXBvcnRSZWNlaXB0UmVxdWVzdBoxLmx1bWluZy5zdHVkaW8udjEuR2V0QXJjaGl2ZUltcG9ydFJlY2VpcHRSZXNwb25zZRJmCg9MaXN0Qm9hcmRBc3NldHMSKC5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RCb2FyZEFzc2V0c1JlcXVlc3QaKS5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RCb2FyZEFzc2V0c1Jlc3BvbnNlEmkKEEltcG9ydEJvYXJkQXNzZXQSKS5sdW1pbmcuc3R1ZGlvLnYxLkltcG9ydEJvYXJkQXNzZXRSZXF1ZXN0GioubHVtaW5nLnN0dWRpby52MS5JbXBvcnRCb2FyZEFzc2V0UmVzcG9uc2USaQoQRGVsZXRlQm9hcmRBc3NldBIpLmx1bWluZy5zdHVkaW8udjEuRGVsZXRlQm9hcmRBc3NldFJlcXVlc3QaKi5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUJvYXJkQXNzZXRSZXNwb25zZWIGcHJvdG8z");
var ImportBoardArchiveResponseSchema = /* @__PURE__ */ messageDesc(file_luming_studio_v1_board_archive_service, 7);
var BoardAssetRejectionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_archive_service, 0);
var BoardAssetRejection = /* @__PURE__ */ tsEnum(BoardAssetRejectionSchema);
var ArchiveImportRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_archive_service, 1);
var ArchiveImportRejectionReason = /* @__PURE__ */ tsEnum(ArchiveImportRejectionReasonSchema);
var BoardArchiveService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_archive_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/board_sharing_service_pb.js
var file_luming_studio_v1_board_sharing_service = /* @__PURE__ */ fileDesc("CixsdW1pbmcvc3R1ZGlvL3YxL2JvYXJkX3NoYXJpbmdfc2VydmljZS5wcm90bxIQbHVtaW5nLnN0dWRpby52MSIqChZHZXRCb2FyZFNoYXJpbmdSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJIkoKF0dldEJvYXJkU2hhcmluZ1Jlc3BvbnNlEi8KB3NoYXJpbmcYASABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkJvYXJkU2hhcmluZyLgAwoMQm9hcmRTaGFyaW5nEhAKCGJvYXJkX2lkGAEgASgJEg8KB2VuYWJsZWQYAiABKAgSLQoFc2NvcGUYAyABKA4yHi5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdTY29wZRIUCgd2ZXJzaW9uGAQgASgESACIAQESKwoEcm9sZRgFIAEoDjIdLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JvbGUSEAoIY2FuX2VkaXQYBiABKAgSEwoLY2FuX2NvbW1lbnQYByABKAgSLAoFbGlua3MYCCADKAsyHS5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdMaW5rEjAKB21lbWJlcnMYCSADKAsyHy5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdNZW1iZXISEgoKbWVtYmVyX3VybBgKIAEoCRIfChJvd25lcl9kaXNwbGF5X25hbWUYCyABKAlIAYgBARJHChBsaXN0ZW5lcl9mYWlsdXJlGAwgASgOMigubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nTGlzdGVuZXJGYWlsdXJlSAKIAQFCCgoIX3ZlcnNpb25CFQoTX293bmVyX2Rpc3BsYXlfbmFtZUITChFfbGlzdGVuZXJfZmFpbHVyZSJYCgtTaGFyaW5nTGluaxIrCgRyb2xlGAEgASgOMh0ubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nUm9sZRIPCgdlbmFibGVkGAIgASgIEgsKA3VybBgDIAEoCSLXAQoNU2hhcmluZ01lbWJlchIQCghhY3Rvcl9pZBgBIAEoCRIMCgRuYW1lGAIgASgJEisKBHJvbGUYAyABKA4yHS5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdSb2xlEg8KB3JlbW92ZWQYBCABKAgSDgoGYWN0aXZlGAUgASgIEhMKBm9ubGluZRgGIAEoCEgAiAEBEiAKE2xhc3Rfc2Vlbl9hdF9taWxsaXMYByABKARIAYgBAUIJCgdfb25saW5lQhYKFF9sYXN0X3NlZW5fYXRfbWlsbGlzIoQFChlVcGRhdGVCb2FyZFNoYXJpbmdSZXF1ZXN0EhAKCGJvYXJkX2lkGAEgASgJEhIKCmNvbW1hbmRfaWQYAiABKAkSHQoQZXhwZWN0ZWRfdmVyc2lvbhgDIAEoBEgBiAEBEjYKCXNldF9zY29wZRgEIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuU2V0U2hhcmluZ1Njb3BlSAASMgoEc3RvcBgFIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuU3RvcEJvYXJkU2hhcmluZ0gAEkAKDnNldF9pbnZpdGF0aW9uGAYgASgLMiYubHVtaW5nLnN0dWRpby52MS5TZXRTaGFyaW5nSW52aXRhdGlvbkgAEkQKEHJlc2V0X2ludml0YXRpb24YByABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLlJlc2V0U2hhcmluZ0ludml0YXRpb25IABJHChJjaGFuZ2VfbWVtYmVyX3JvbGUYCCABKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkNoYW5nZVNoYXJpbmdNZW1iZXJSb2xlSAASPgoNcmVtb3ZlX21lbWJlchgJIAEoCzIlLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ01lbWJlclRhcmdldEgAEkMKDnJlc3RvcmVfbWVtYmVyGAogASgLMikubHVtaW5nLnN0dWRpby52MS5DaGFuZ2VTaGFyaW5nTWVtYmVyUm9sZUgAEj4KDWZvcmdldF9tZW1iZXIYCyABKAsyJS5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdNZW1iZXJUYXJnZXRIAEILCglvcGVyYXRpb25CEwoRX2V4cGVjdGVkX3ZlcnNpb24iQAoPU2V0U2hhcmluZ1Njb3BlEi0KBXNjb3BlGAEgASgOMh4ubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nU2NvcGUiEgoQU3RvcEJvYXJkU2hhcmluZyJUChRTZXRTaGFyaW5nSW52aXRhdGlvbhIrCgRyb2xlGAEgASgOMh0ubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nUm9sZRIPCgdlbmFibGVkGAIgASgIIkUKFlJlc2V0U2hhcmluZ0ludml0YXRpb24SKwoEcm9sZRgBIAEoDjIdLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JvbGUiWAoXQ2hhbmdlU2hhcmluZ01lbWJlclJvbGUSEAoIYWN0b3JfaWQYASABKAkSKwoEcm9sZRgCIAEoDjIdLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JvbGUiJwoTU2hhcmluZ01lbWJlclRhcmdldBIQCghhY3Rvcl9pZBgBIAEoCSJWChpVcGRhdGVCb2FyZFNoYXJpbmdSZXNwb25zZRI4CgdyZWNlaXB0GAEgASgLMicubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nQ29tbWFuZFJlY2VpcHQiRQodR2V0Qm9hcmRTaGFyaW5nUmVjZWlwdFJlcXVlc3QSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCSJaCh5HZXRCb2FyZFNoYXJpbmdSZWNlaXB0UmVzcG9uc2USOAoHcmVjZWlwdBgBIAEoCzInLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ0NvbW1hbmRSZWNlaXB0IsIBChVTaGFyaW5nQ29tbWFuZFJlY2VpcHQSEAoIYm9hcmRfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRI6CgdhcHBsaWVkGAMgASgLMicubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nQ29tbWFuZEFwcGxpZWRIABI8CghyZWplY3RlZBgEIAEoCzIoLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ0NvbW1hbmRSZWplY3RlZEgAQgkKB291dGNvbWUiOQoVU2hhcmluZ0NvbW1hbmRBcHBsaWVkEhQKB3ZlcnNpb24YASABKARIAIgBAUIKCghfdmVyc2lvbiJSChZTaGFyaW5nQ29tbWFuZFJlamVjdGVkEjgKBnJlYXNvbhgBIAEoDjIoLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JlamVjdGlvblJlYXNvbiJLCh1JbnNwZWN0Qm9hcmRJbnZpdGF0aW9uUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIYChBpbnZpdGF0aW9uX3Rva2VuGAIgASgJIswBCh5JbnNwZWN0Qm9hcmRJbnZpdGF0aW9uUmVzcG9uc2USNQoKaW52aXRhdGlvbhgBIAEoCzIhLmx1bWluZy5zdHVkaW8udjEuQm9hcmRJbnZpdGF0aW9uEjsKCXJlamVjdGlvbhgCIAEoDjIoLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JlamVjdGlvblJlYXNvbhI2CgdzZXNzaW9uGAMgASgLMiUubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nR3Vlc3RTZXNzaW9uIl8KD0JvYXJkSW52aXRhdGlvbhIQCghib2FyZF9pZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIrCgRyb2xlGAMgASgOMh0ubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nUm9sZSJWChpKb2luQm9hcmRJbnZpdGF0aW9uUmVxdWVzdBIQCghib2FyZF9pZBgBIAEoCRIYChBpbnZpdGF0aW9uX3Rva2VuGAIgASgJEgwKBG5hbWUYAyABKAkikgEKG0pvaW5Cb2FyZEludml0YXRpb25SZXNwb25zZRI2CgdzZXNzaW9uGAEgASgLMiUubHVtaW5nLnN0dWRpby52MS5TaGFyaW5nR3Vlc3RTZXNzaW9uEjsKCXJlamVjdGlvbhgCIAEoDjIoLmx1bWluZy5zdHVkaW8udjEuU2hhcmluZ1JlamVjdGlvblJlYXNvbiK9AQoTU2hhcmluZ0d1ZXN0U2Vzc2lvbhIQCghib2FyZF9pZBgBIAEoCRIQCghhY3Rvcl9pZBgCIAEoCRIMCgRuYW1lGAMgASgJEisKBHJvbGUYBCABKA4yHS5sdW1pbmcuc3R1ZGlvLnYxLlNoYXJpbmdSb2xlEhQKB3ZlcnNpb24YBSABKARIAIgBARIQCghjYW5fZWRpdBgGIAEoCBITCgtjYW5fY29tbWVudBgHIAEoCEIKCghfdmVyc2lvbiqRAQoLU2hhcmluZ1JvbGUSHAoYU0hBUklOR19ST0xFX1VOU1BFQ0lGSUVEEAASFgoSU0hBUklOR19ST0xFX09XTkVSEAESFwoTU0hBUklOR19ST0xFX0VESVRPUhACEhoKFlNIQVJJTkdfUk9MRV9DT01NRU5URVIQAxIXChNTSEFSSU5HX1JPTEVfVklFV0VSEAQqXQoMU2hhcmluZ1Njb3BlEh0KGVNIQVJJTkdfU0NPUEVfVU5TUEVDSUZJRUQQABIXChNTSEFSSU5HX1NDT1BFX0xPQ0FMEAESFQoRU0hBUklOR19TQ09QRV9MQU4QAir7AQoWU2hhcmluZ0xpc3RlbmVyRmFpbHVyZRIoCiRTSEFSSU5HX0xJU1RFTkVSX0ZBSUxVUkVfVU5TUEVDSUZJRUQQABIoCiRTSEFSSU5HX0xJU1RFTkVSX0ZBSUxVUkVfUE9SVF9JTl9VU0UQARIwCixTSEFSSU5HX0xJU1RFTkVSX0ZBSUxVUkVfQUREUkVTU19VTkFWQUlMQUJMRRACEi4KKlNIQVJJTkdfTElTVEVORVJfRkFJTFVSRV9QRVJNSVNTSU9OX0RFTklFRBADEisKJ1NIQVJJTkdfTElTVEVORVJfRkFJTFVSRV9TVEFSVFVQX0ZBSUxFRBAEKt4DChZTaGFyaW5nUmVqZWN0aW9uUmVhc29uEigKJFNIQVJJTkdfUkVKRUNUSU9OX1JFQVNPTl9VTlNQRUNJRklFRBAAEiYKIlNIQVJJTkdfUkVKRUNUSU9OX1JFQVNPTl9GT1JCSURERU4QARIsCihTSEFSSU5HX1JFSkVDVElPTl9SRUFTT05fVkVSU0lPTl9DSEFOR0VEEAISLQopU0hBUklOR19SRUpFQ1RJT05fUkVBU09OX0NPTU1BTkRfSURfUkVVU0UQAxIsCihTSEFSSU5HX1JFSkVDVElPTl9SRUFTT05fSU5WQUxJRF9DT01NQU5EEAQSLAooU0hBUklOR19SRUpFQ1RJT05fUkVBU09OX0xBTl9VTkFWQUlMQUJMRRAFEjMKL1NIQVJJTkdfUkVKRUNUSU9OX1JFQVNPTl9JTlZJVEFUSU9OX1VOQVZBSUxBQkxFEAYSJwojU0hBUklOR19SRUpFQ1RJT05fUkVBU09OX05BTUVfVEFLRU4QBxIvCitTSEFSSU5HX1JFSkVDVElPTl9SRUFTT05fTUVNQkVSX1VOQVZBSUxBQkxFEAgSKgomU0hBUklOR19SRUpFQ1RJT05fUkVBU09OX1JPTEVfRElTQUJMRUQQCTLcBAoTQm9hcmRTaGFyaW5nU2VydmljZRJmCg9HZXRCb2FyZFNoYXJpbmcSKC5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkU2hhcmluZ1JlcXVlc3QaKS5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkU2hhcmluZ1Jlc3BvbnNlEm8KElVwZGF0ZUJvYXJkU2hhcmluZxIrLmx1bWluZy5zdHVkaW8udjEuVXBkYXRlQm9hcmRTaGFyaW5nUmVxdWVzdBosLmx1bWluZy5zdHVkaW8udjEuVXBkYXRlQm9hcmRTaGFyaW5nUmVzcG9uc2USewoWR2V0Qm9hcmRTaGFyaW5nUmVjZWlwdBIvLmx1bWluZy5zdHVkaW8udjEuR2V0Qm9hcmRTaGFyaW5nUmVjZWlwdFJlcXVlc3QaMC5sdW1pbmcuc3R1ZGlvLnYxLkdldEJvYXJkU2hhcmluZ1JlY2VpcHRSZXNwb25zZRJ7ChZJbnNwZWN0Qm9hcmRJbnZpdGF0aW9uEi8ubHVtaW5nLnN0dWRpby52MS5JbnNwZWN0Qm9hcmRJbnZpdGF0aW9uUmVxdWVzdBowLmx1bWluZy5zdHVkaW8udjEuSW5zcGVjdEJvYXJkSW52aXRhdGlvblJlc3BvbnNlEnIKE0pvaW5Cb2FyZEludml0YXRpb24SLC5sdW1pbmcuc3R1ZGlvLnYxLkpvaW5Cb2FyZEludml0YXRpb25SZXF1ZXN0Gi0ubHVtaW5nLnN0dWRpby52MS5Kb2luQm9hcmRJbnZpdGF0aW9uUmVzcG9uc2ViBnByb3RvMw");
var SharingRoleSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_sharing_service, 0);
var SharingRole = /* @__PURE__ */ tsEnum(SharingRoleSchema);
var SharingScopeSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_sharing_service, 1);
var SharingScope = /* @__PURE__ */ tsEnum(SharingScopeSchema);
var SharingListenerFailureSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_sharing_service, 2);
var SharingListenerFailure = /* @__PURE__ */ tsEnum(SharingListenerFailureSchema);
var SharingRejectionReasonSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_board_sharing_service, 3);
var SharingRejectionReason = /* @__PURE__ */ tsEnum(SharingRejectionReasonSchema);
var BoardSharingService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_board_sharing_service, 0);

// ../../packages/contracts/dist/proto/luming/studio/v1/html_page_service_pb.js
var file_luming_studio_v1_html_page_service = /* @__PURE__ */ fileDesc("CihsdW1pbmcvc3R1ZGlvL3YxL2h0bWxfcGFnZV9zZXJ2aWNlLnByb3RvEhBsdW1pbmcuc3R1ZGlvLnYxIpABChBIdG1sUGFnZVNuYXBzaG90EjcKBWVudHJ5GAEgASgLMigubHVtaW5nLnN0dWRpby52MS5DYXRhbG9nSHRtbFBhZ2VTdW1tYXJ5EhUKCHJldmlzaW9uGAIgASgESACIAQESDgoGc291cmNlGAMgASgJEg8KB3N0YXJ0ZXIYBCABKAhCCwoJX3JldmlzaW9uIp0CChVDcmVhdGVIdG1sUGFnZVJlcXVlc3QSEgoKY29tbWFuZF9pZBgBIAEoCRINCgV0aXRsZRgCIAEoCRIOCgZzb3VyY2UYAyABKAkSFgoJZm9sZGVyX2lkGAQgASgJSACIAQESFAoHc3RhcnRlchgFIAEoCEgBiAEBEhcKCnByb2plY3RfaWQYBiABKAlIAogBARI5Cghob3N0X3JlZhgHIAEoCzInLmx1bWluZy5zdHVkaW8udjEuQ2F0YWxvZ0hvc3RQcm9qZWN0UmVmEhUKDXB1cnBvc2VfbmFtZXMYCCADKAkSDwoHdGFnX2lkcxgJIAMoCUIMCgpfZm9sZGVyX2lkQgoKCF9zdGFydGVyQg0KC19wcm9qZWN0X2lkIkoKFkNyZWF0ZUh0bWxQYWdlUmVzcG9uc2USMAoEcGFnZRgBIAEoCzIiLmx1bWluZy5zdHVkaW8udjEuSHRtbFBhZ2VTbmFwc2hvdCJJChJHZXRIdG1sUGFnZVJlcXVlc3QSDwoHcGFnZV9pZBgBIAEoCRIVCghyZXZpc2lvbhgCIAEoBEgAiAEBQgsKCV9yZXZpc2lvbiJHChNHZXRIdG1sUGFnZVJlc3BvbnNlEjAKBHBhZ2UYASABKAsyIi5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlU25hcHNob3QigAEKE1NhdmVIdG1sUGFnZVJlcXVlc3QSDwoHcGFnZV9pZBgBIAEoCRISCgpjb21tYW5kX2lkGAIgASgJEh4KEWV4cGVjdGVkX3JldmlzaW9uGAMgASgESACIAQESDgoGc291cmNlGAQgASgJQhQKEl9leHBlY3RlZF9yZXZpc2lvbiJIChRTYXZlSHRtbFBhZ2VSZXNwb25zZRIwCgRwYWdlGAEgASgLMiIubHVtaW5nLnN0dWRpby52MS5IdG1sUGFnZVNuYXBzaG90IlwKDE1vdmVIdG1sUGFnZRIWCglmb2xkZXJfaWQYASABKAlIAIgBARIXCgpwcm9qZWN0X2lkGAIgASgJSAGIAQFCDAoKX2ZvbGRlcl9pZEINCgtfcHJvamVjdF9pZCKcAgoVTWFuYWdlSHRtbFBhZ2VSZXF1ZXN0Eg8KB3BhZ2VfaWQYASABKAkSEgoKY29tbWFuZF9pZBgCIAEoCRIjChZleHBlY3RlZF9lbnRyeV92ZXJzaW9uGAMgASgESAGIAQESDwoFdGl0bGUYBCABKAlIABIQCgZwaW5uZWQYBSABKAhIABIuCgRtb3ZlGAYgASgLMh4ubHVtaW5nLnN0dWRpby52MS5Nb3ZlSHRtbFBhZ2VIABI+CglsaWZlY3ljbGUYByABKA4yKS5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlTGlmZWN5Y2xlQWN0aW9uSABCCwoJb3BlcmF0aW9uQhkKF19leHBlY3RlZF9lbnRyeV92ZXJzaW9uIlEKFk1hbmFnZUh0bWxQYWdlUmVzcG9uc2USNwoFZW50cnkYASABKAsyKC5sdW1pbmcuc3R1ZGlvLnYxLkNhdGFsb2dIdG1sUGFnZVN1bW1hcnkidAocTGlzdEh0bWxQYWdlUmV2aXNpb25zUmVxdWVzdBIPCgdwYWdlX2lkGAEgASgJEhwKD2JlZm9yZV9yZXZpc2lvbhgCIAEoBEgAiAEBEhEKCXBhZ2Vfc2l6ZRgDIAEoDUISChBfYmVmb3JlX3JldmlzaW9uIlgKF0h0bWxQYWdlUmV2aXNpb25TdW1tYXJ5EhUKCHJldmlzaW9uGAEgASgESACIAQESGQoRdXBkYXRlZF9hdF9taWxsaXMYAiABKARCCwoJX3JldmlzaW9uIpkBCh1MaXN0SHRtbFBhZ2VSZXZpc2lvbnNSZXNwb25zZRI8CglyZXZpc2lvbnMYASADKAsyKS5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlUmV2aXNpb25TdW1tYXJ5EiEKFG5leHRfYmVmb3JlX3JldmlzaW9uGAIgASgESACIAQFCFwoVX25leHRfYmVmb3JlX3JldmlzaW9uIlUKEkh0bWxQYWdlTm90ZVRhcmdldBIPCgdub2RlX2lkGAEgASgJEhAKCHNlbGVjdG9yGAIgASgJEgsKA3RhZxgDIAEoCRIPCgdleGNlcnB0GAQgASgJIioKEkh0bWxQYWdlTm90ZVNjcm9sbBIJCgF4GAEgASgBEgkKAXkYAiABKAEi8QIKDEh0bWxQYWdlTm90ZRIPCgdwYWdlX2lkGAEgASgJEhUKCHJldmlzaW9uGAIgASgESACIAQESDAoEdGV4dBgDIAEoCRINCgVzdGVwcxgEIAEoCRIWCg52aWV3cG9ydF93aWR0aBgFIAEoDRIXCg92aWV3cG9ydF9oZWlnaHQYBiABKA0SCQoBeBgHIAEoARIJCgF5GAggASgBEg0KBXdpZHRoGAkgASgBEg4KBmhlaWdodBgKIAEoARIPCgdub3RlX2lkGAsgASgJEhkKEWNyZWF0ZWRfYXRfbWlsbGlzGAwgASgEEhAKCHJlc29sdmVkGA0gASgIEjUKB3RhcmdldHMYDiADKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlTm90ZVRhcmdldBI0CgZzY3JvbGwYDyABKAsyJC5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlTm90ZVNjcm9sbEILCglfcmV2aXNpb24i1AIKGUNyZWF0ZUh0bWxQYWdlTm90ZVJlcXVlc3QSDwoHcGFnZV9pZBgBIAEoCRIVCghyZXZpc2lvbhgCIAEoBEgAiAEBEgwKBHRleHQYAyABKAkSDQoFc3RlcHMYBCABKAkSFgoOdmlld3BvcnRfd2lkdGgYBSABKA0SFwoPdmlld3BvcnRfaGVpZ2h0GAYgASgNEgkKAXgYByABKAESCQoBeRgIIAEoARINCgV3aWR0aBgJIAEoARIOCgZoZWlnaHQYCiABKAESEgoKY29tbWFuZF9pZBgLIAEoCRI1Cgd0YXJnZXRzGAwgAygLMiQubHVtaW5nLnN0dWRpby52MS5IdG1sUGFnZU5vdGVUYXJnZXQSNAoGc2Nyb2xsGA0gASgLMiQubHVtaW5nLnN0dWRpby52MS5IdG1sUGFnZU5vdGVTY3JvbGxCCwoJX3JldmlzaW9uIkoKGkNyZWF0ZUh0bWxQYWdlTm90ZVJlc3BvbnNlEiwKBG5vdGUYASABKAsyHi5sdW1pbmcuc3R1ZGlvLnYxLkh0bWxQYWdlTm90ZSJSChpSZXNvbHZlSHRtbFBhZ2VOb3RlUmVxdWVzdBIPCgdwYWdlX2lkGAEgASgJEg8KB25vdGVfaWQYAiABKAkSEgoKY29tbWFuZF9pZBgDIAEoCSJLChtSZXNvbHZlSHRtbFBhZ2VOb3RlUmVzcG9uc2USLAoEbm90ZRgBIAEoCzIeLmx1bWluZy5zdHVkaW8udjEuSHRtbFBhZ2VOb3RlIlEKGURlbGV0ZUh0bWxQYWdlTm90ZVJlcXVlc3QSDwoHcGFnZV9pZBgBIAEoCRIPCgdub3RlX2lkGAIgASgJEhIKCmNvbW1hbmRfaWQYAyABKAkiLQoaRGVsZXRlSHRtbFBhZ2VOb3RlUmVzcG9uc2USDwoHbm90ZV9pZBgBIAEoCSI6ChZHZXRIdG1sUGFnZU5vdGVSZXF1ZXN0Eg8KB3BhZ2VfaWQYASABKAkSDwoHbm90ZV9pZBgCIAEoCSJHChdHZXRIdG1sUGFnZU5vdGVSZXNwb25zZRIsCgRub3RlGAEgASgLMh4ubHVtaW5nLnN0dWRpby52MS5IdG1sUGFnZU5vdGUiQAoSSHRtbFBhZ2VOb3RlQ3Vyc29yEhkKEWNyZWF0ZWRfYXRfbWlsbGlzGAEgASgEEg8KB25vdGVfaWQYAiABKAkicQoYTGlzdEh0bWxQYWdlTm90ZXNSZXF1ZXN0Eg8KB3BhZ2VfaWQYASABKAkSDgoGb2Zmc2V0GAIgASgNEjQKBmN1cnNvchgDIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuSHRtbFBhZ2VOb3RlQ3Vyc29yIq8BChlMaXN0SHRtbFBhZ2VOb3Rlc1Jlc3BvbnNlEi0KBW5vdGVzGAEgAygLMh4ubHVtaW5nLnN0dWRpby52MS5IdG1sUGFnZU5vdGUSGAoLbmV4dF9vZmZzZXQYAiABKA1IAIgBARI5CgtuZXh0X2N1cnNvchgDIAEoCzIkLmx1bWluZy5zdHVkaW8udjEuSHRtbFBhZ2VOb3RlQ3Vyc29yQg4KDF9uZXh0X29mZnNldCJSChtHZXRIdG1sUGFnZVRodW1ibmFpbFJlcXVlc3QSDwoHcGFnZV9pZBgBIAEoCRIVCghyZXZpc2lvbhgCIAEoBEgAiAEBQgsKCV9yZXZpc2lvbiIrChxHZXRIdG1sUGFnZVRodW1ibmFpbFJlc3BvbnNlEgsKA3BuZxgBIAEoDCq5AQoXSHRtbFBhZ2VMaWZlY3ljbGVBY3Rpb24SKgomSFRNTF9QQUdFX0xJRkVDWUNMRV9BQ1RJT05fVU5TUEVDSUZJRUQQABIkCiBIVE1MX1BBR0VfTElGRUNZQ0xFX0FDVElPTl9UUkFTSBABEiYKIkhUTUxfUEFHRV9MSUZFQ1lDTEVfQUNUSU9OX1JFU1RPUkUQAhIkCiBIVE1MX1BBR0VfTElGRUNZQ0xFX0FDVElPTl9QVVJHRRADMrMJCg9IdG1sUGFnZVNlcnZpY2USYwoOQ3JlYXRlSHRtbFBhZ2USJy5sdW1pbmcuc3R1ZGlvLnYxLkNyZWF0ZUh0bWxQYWdlUmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlSHRtbFBhZ2VSZXNwb25zZRJaCgtHZXRIdG1sUGFnZRIkLmx1bWluZy5zdHVkaW8udjEuR2V0SHRtbFBhZ2VSZXF1ZXN0GiUubHVtaW5nLnN0dWRpby52MS5HZXRIdG1sUGFnZVJlc3BvbnNlEl0KDFNhdmVIdG1sUGFnZRIlLmx1bWluZy5zdHVkaW8udjEuU2F2ZUh0bWxQYWdlUmVxdWVzdBomLmx1bWluZy5zdHVkaW8udjEuU2F2ZUh0bWxQYWdlUmVzcG9uc2USYwoOTWFuYWdlSHRtbFBhZ2USJy5sdW1pbmcuc3R1ZGlvLnYxLk1hbmFnZUh0bWxQYWdlUmVxdWVzdBooLmx1bWluZy5zdHVkaW8udjEuTWFuYWdlSHRtbFBhZ2VSZXNwb25zZRJ4ChVMaXN0SHRtbFBhZ2VSZXZpc2lvbnMSLi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RIdG1sUGFnZVJldmlzaW9uc1JlcXVlc3QaLy5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RIdG1sUGFnZVJldmlzaW9uc1Jlc3BvbnNlEm8KEkNyZWF0ZUh0bWxQYWdlTm90ZRIrLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlSHRtbFBhZ2VOb3RlUmVxdWVzdBosLmx1bWluZy5zdHVkaW8udjEuQ3JlYXRlSHRtbFBhZ2VOb3RlUmVzcG9uc2UScgoTUmVzb2x2ZUh0bWxQYWdlTm90ZRIsLmx1bWluZy5zdHVkaW8udjEuUmVzb2x2ZUh0bWxQYWdlTm90ZVJlcXVlc3QaLS5sdW1pbmcuc3R1ZGlvLnYxLlJlc29sdmVIdG1sUGFnZU5vdGVSZXNwb25zZRJvChJEZWxldGVIdG1sUGFnZU5vdGUSKy5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUh0bWxQYWdlTm90ZVJlcXVlc3QaLC5sdW1pbmcuc3R1ZGlvLnYxLkRlbGV0ZUh0bWxQYWdlTm90ZVJlc3BvbnNlEmYKD0dldEh0bWxQYWdlTm90ZRIoLmx1bWluZy5zdHVkaW8udjEuR2V0SHRtbFBhZ2VOb3RlUmVxdWVzdBopLmx1bWluZy5zdHVkaW8udjEuR2V0SHRtbFBhZ2VOb3RlUmVzcG9uc2USbAoRTGlzdEh0bWxQYWdlTm90ZXMSKi5sdW1pbmcuc3R1ZGlvLnYxLkxpc3RIdG1sUGFnZU5vdGVzUmVxdWVzdBorLmx1bWluZy5zdHVkaW8udjEuTGlzdEh0bWxQYWdlTm90ZXNSZXNwb25zZRJ1ChRHZXRIdG1sUGFnZVRodW1ibmFpbBItLmx1bWluZy5zdHVkaW8udjEuR2V0SHRtbFBhZ2VUaHVtYm5haWxSZXF1ZXN0Gi4ubHVtaW5nLnN0dWRpby52MS5HZXRIdG1sUGFnZVRodW1ibmFpbFJlc3BvbnNlYgZwcm90bzM", [file_luming_studio_v1_board_catalog_service]);
var HtmlPageLifecycleActionSchema = /* @__PURE__ */ enumDesc(file_luming_studio_v1_html_page_service, 0);
var HtmlPageLifecycleAction = /* @__PURE__ */ tsEnum(HtmlPageLifecycleActionSchema);
var HtmlPageService = /* @__PURE__ */ serviceDesc(file_luming_studio_v1_html_page_service, 0);

// ../../packages/whiteboard-shared/src/rich-text.ts
function safeHttpLink(href) {
  try {
    const url = new URL(href ?? "");
    return ["http:", "https:"].includes(url.protocol) ? url.href : void 0;
  } catch (error2) {
    if (error2 instanceof TypeError) {
      return void 0;
    }
    throw error2;
  }
}
function segmentType(style, code) {
  if (style.href) {
    return "link";
  }
  if (code) {
    return "code";
  }
  if (style.bold) {
    return "bold";
  }
  return style.italic ? "italic" : "text";
}
function sameSegmentFormat(previous, next) {
  return previous.type === next.type && previous.href === next.href && previous.bold === next.bold && previous.italic === next.italic && previous.code === next.code;
}
function readLink(text, index) {
  let labelEnd = index + 1;
  while (labelEnd < text.length) {
    if (text[labelEnd] === "\\") {
      labelEnd += 2;
      continue;
    }
    if (text[labelEnd] === "]") {
      break;
    }
    labelEnd++;
  }
  if (text[labelEnd + 1] !== "(") {
    return;
  }
  const end = text.indexOf(")", labelEnd + 2);
  if (end > labelEnd + 2) {
    return { labelEnd, end, href: safeHttpLink(text.slice(labelEnd + 2, end)) };
  }
}
function isEscaped(text, index) {
  let escapes = 0;
  for (let at = index - 1; at >= 0 && text[at] === "\\"; at--) {
    escapes++;
  }
  return escapes % 2 !== 0;
}
function findClosingEmphasis(text, start, opening) {
  const runs = opening[0] === "_" ? /_+/g : /\*+/g;
  runs.lastIndex = start;
  let closing;
  while (closing = runs.exec(text)) {
    if (text.slice(start, closing.index).includes("\n")) {
      return;
    }
    if (closing[0].length !== opening.length || isEscaped(text, closing.index)) {
      continue;
    }
    if (closing.index > start) {
      return closing.index;
    }
  }
}
function parseInlineText(text, inherited = {}) {
  const segments = [];
  const push = (value, code = false) => {
    const type = segmentType(inherited, code);
    const next = {
      type,
      text: value,
      ...inherited.href ? { href: inherited.href } : {},
      ...inherited.bold && type !== "bold" ? { bold: true } : {},
      ...inherited.italic && type !== "italic" ? { italic: true } : {},
      ...code && type !== "code" ? { code: true } : {}
    };
    const previous = segments.at(-1);
    if (previous && sameSegmentFormat(previous, next)) {
      previous.text += value;
    } else {
      segments.push(next);
    }
  };
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    const following = text.charAt(index + 1);
    if (character === "\\" && /[\\*_`[\]]/.test(following)) {
      push(following);
      index += 2;
      continue;
    }
    if (text[index] === "`") {
      const end = text.indexOf("`", index + 1);
      if (end > index + 1 && !text.slice(index, end).includes("\n")) {
        push(text.slice(index + 1, end), true);
        index = end + 1;
        continue;
      }
    }
    const link = text[index] === "[" ? readLink(text, index) : void 0;
    if (link) {
      if (link.href) {
        segments.push(
          ...parseInlineText(text.slice(index + 1, link.labelEnd), {
            ...inherited,
            href: link.href
          })
        );
      } else {
        push(text.slice(index, link.end + 1));
      }
      index = link.end + 1;
      continue;
    }
    if (text[index] === "*" || text[index] === "_") {
      const opening = /^(?:\*+|_+)/.exec(text.slice(index))[0];
      const length = opening.length;
      const end = length <= 3 ? findClosingEmphasis(text, index + length, opening) : void 0;
      if (end !== void 0) {
        segments.push(
          ...parseInlineText(text.slice(index + length, end), {
            ...inherited,
            ...length >= 2 ? { bold: true } : {},
            ...length === 1 || length === 3 ? { italic: true } : {}
          })
        );
        index = end + length;
        continue;
      }
      push(opening);
      index += length;
      continue;
    }
    push(character);
    index++;
  }
  if (!segments.length) {
    push("");
  }
  return segments;
}
function parseRichText(text) {
  return text.split(/\r?\n/).map((line) => {
    const list = /^(\s*)(- |(\d+)\. )(.*)$/.exec(line);
    const indent = list?.[1]?.length ?? 0;
    return list ? {
      type: list[3] ? "ordered" : "bullet",
      marker: list[3] ? `${list[3]}.` : "\u2022",
      ...indent ? { indent: Math.floor(indent / 2) } : {},
      segments: parseInlineText(list[4])
    } : { type: "paragraph", segments: parseInlineText(line) };
  });
}

export {
  __require,
  __commonJS,
  __export,
  __toESM,
  clone,
  normalizeParams,
  own,
  installLazyProp,
  $constructor,
  parse,
  parseAsync,
  safeParse,
  safeParseAsync,
  $ZodType,
  $ZodObject,
  _isoDateTime,
  _isoDate,
  _isoTime,
  _isoDuration,
  toJSONSchema,
  ZodError,
  string2 as string,
  ZodISODateTime,
  ZodISODate,
  ZodISOTime,
  ZodISODuration,
  uuid2 as uuid,
  number2 as number,
  boolean2 as boolean,
  _null3 as _null,
  unknown,
  array,
  object,
  strictObject,
  looseObject,
  union,
  discriminatedUnion,
  intersection,
  tuple,
  record,
  _enum,
  literal,
  ZodOptional,
  optional,
  custom,
  json,
  preprocess,
  create,
  base64Decode,
  base64Encode,
  messageDesc,
  MethodOptions_IdempotencyLevel,
  fromBinary,
  fileDesc,
  file_google_protobuf_any,
  toBinary,
  anyPack,
  toJson,
  toJsonString,
  fromJsonString,
  fromJson,
  BoardSceneSchema,
  ObjectMetadataSchema,
  ConnectorPort,
  ConnectorHead,
  BendAxis,
  WaitBoardRoomEventsResponseSchema,
  BoardRoomEventSchema,
  BoardRoomGestureKind,
  BoardRoomTimerPhase,
  BoardTimerRejection,
  AgentActivityPhase,
  AgentActivityRejection,
  AgentActivityEndReason,
  BoardRoomService,
  McpPanelViewService,
  ObjectPayloadSchema,
  TextPayloadSchema,
  DocumentPayloadSchema,
  DocumentBlockSchema,
  TodoItemSchema,
  TablePayloadSchema,
  TextAlignment,
  ObjectPayloadResultSchema,
  CommandReceiptSchema,
  BoardExportFormat,
  BoardExportRejectionReason,
  ObjectPayloadUnavailableReason,
  MoveConflictReason,
  MoveRejectionReason,
  WhiteboardService,
  BoardTransformKind,
  BoardLayerDirection,
  BoardArrangePreset,
  BoardEditRejectionReason,
  BoardEditService,
  BoardSuggestionService,
  BoardAgentWriteService,
  FeedbackAnchorSchema,
  FeedbackThreadStatus,
  FeedbackAttachmentState,
  FeedbackRejectionReason,
  FeedbackService,
  BoardVersionActorKind,
  BoardVersionKind,
  BoardHistoryService,
  addressBounds,
  cellAddress,
  rangeAddress,
  fourCc,
  validDimensions,
  inspectRasterImage,
  looksLikeSvgImage,
  readSafeSvgImage,
  encodeSafeSvgImage,
  decodeDocumentImage,
  parseDocumentContent,
  DocumentSelectionError,
  selectDocumentBlocks,
  selectDocumentTaskBlocks,
  documentOutline,
  documentTaskBodyMarkdown,
  documentMarkdown,
  CatalogCommandReceiptSchema,
  BoardSortOrder,
  CatalogDocumentPreviewLineKind,
  CatalogTagMatch,
  BoardLifecycleAction,
  CatalogRejectionReason,
  CatalogWorkKind,
  CatalogPurposeAction,
  BoardCatalogService,
  DocumentLifecycleAction,
  DocumentExportFormat,
  DocumentService,
  WorkbookValueSchema,
  WorkbookChartType,
  WorkbookFindMatch,
  WorkbookNumberFormatKind,
  WorkbookHorizontalAlign,
  WorkbookVerticalAlign,
  WorkbookWrap,
  WorkbookBorderPreset,
  WorkbookBorderLine,
  WorkbookDimensionAxis,
  WorkbookLifecycleAction,
  WorkbookExportFormat,
  WorkbookService,
  ImportBoardArchiveResponseSchema,
  BoardAssetRejection,
  ArchiveImportRejectionReason,
  BoardArchiveService,
  parseRichText,
  SharingRole,
  SharingScope,
  SharingListenerFailure,
  SharingRejectionReason,
  BoardSharingService,
  HtmlPageLifecycleAction,
  HtmlPageService,
  loadGuestWebAssets,
  identityRoute,
  panelRoute,
  handoffRoute,
  instanceHeader,
  panelHeader,
  expiresHeader,
  runtimeProtocol,
  instanceVariable,
  versionVariable,
  validReleaseVersion,
  readIdentity,
  sameServiceIdentity,
  readServiceBuild,
  createServiceLifecycle,
  createMcpSpool,
  createMcpFileAccess,
  renderSvgPng,
  renderSvgPreviewPng,
  validateSvgUpload,
  createSvgPreviewCache,
  readOperation,
  commitChange,
  openSqliteDatabase,
  MAX_ARCHIVE_IMPORT_BYTES,
  MAX_BOARD_ASSET_IMPORT_BYTES,
  ArchiveRequestError,
  BoardAssetAccessError,
  createArchiveImportApplication
};
