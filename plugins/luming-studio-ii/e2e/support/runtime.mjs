import { spawn } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { startManagedWorkbook } from "./managed-workbook.mjs";

const loopback = "127.0.0.1";
const iiRoot =
  process.env.LUMING_STUDIO_E2E_RUNTIME ??
  fileURLToPath(new URL("../../runtime/", import.meta.url));
const iiEntry = join(iiRoot, "backend.mjs");
const iiWeb = join(iiRoot, "web");
const directoryPrefix = "luming-studio-e2e-";
const startupMs = 15_000;
const proxyBindAttempts = 12;
const proxyPortStart = 20_000;
const proxyPortEnd = 40_000;
const retryableBindErrors = new Set(["EADDRINUSE", "EACCES"]);
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const emptyBodyStatuses = new Set([204, 205, 304]);
const studioRpc =
  /^\/luming\.studio\.v1\.(?:Whiteboard|BoardCatalog|BoardRoom|BoardEdit|BoardHistory|BoardSharing|BoardSuggestion|BoardArchive|Feedback)Service\/[A-Za-z][A-Za-z0-9]*$/u;
const htmlPageRpc =
  /^\/luming\.studio\.v1\.HtmlPageService\/(?:CreateHtmlPage|GetHtmlPage|SaveHtmlPage|ManageHtmlPage|ListHtmlPageRevisions|GetHtmlPageThumbnail)$/u;
const workbookRpc =
  /^\/luming\.studio\.v1\.WorkbookService\/(?:CreateWorkbook|GetWorkbook|ListWorkbookRevisions|ReadWorkbookRange|UpdateWorkbook|ManageWorkbook|ExportWorkbook)$/u;
const documentRpc =
  /^\/luming\.studio\.v1\.DocumentService\/(?:CreateDocument|ReadDocument|UpdateDocument|ManageDocument|ListDocumentRevisions|ExportDocument)$/u;
const hopHeaders = [
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];
const assetTypes = new Map([
  [".css", "text/css"],
  [".js", "text/javascript"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".wasm", "application/wasm"],
  [".woff2", "font/woff2"],
]);

function localOrigin(value) {
  const url = new URL(value);
  const isLoopbackHttp = url.protocol === "http:" && url.hostname === loopback;
  if (!isLoopbackHttp || !url.port || url.href !== url.origin + "/") {
    throw new Error("Studio did not return a private loopback address.");
  }

  return url;
}

function relativeUrl(path, origin) {
  const hasLocalPrefix = typeof path === "string" && path.startsWith("/");
  if (!hasLocalPrefix || path.startsWith("//") || path.includes("\\")) {
    throw new TypeError("Studio request must use a relative path.");
  }

  const target = new URL(path, origin);
  if (target.origin !== origin.origin) {
    throw new TypeError("Studio request must use the current origin.");
  }

  return target;
}

function iiRecord(output, token) {
  if (output.includes("\n")) {
    return { origin: localOrigin(output.split("\n", 1)[0].trim()), token };
  }
}

async function stopChild(service) {
  if (service?.close) {
    await service.close();
    return;
  }
  if (!service?.child.pid) {
    return;
  }

  service.child.kill();
  if (await Promise.race([service.closed.then(() => true), delay(5000, false, { ref: false })])) {
    return;
  }

  service.child.kill("SIGKILL");
  if (
    !(await Promise.race([service.closed.then(() => true), delay(3000, false, { ref: false })]))
  ) {
    throw new Error("The isolated Studio process did not stop.");
  }
}

async function startChild(directory, agentSuggestions) {
  await access(iiEntry);
  const token = randomBytes(32).toString("base64url");
  const agentToken = agentSuggestions ? randomBytes(32).toString("base64url") : "";
  const env = {
    ...process.env,
    LUMING_STUDIO_II_DB: join(directory, "studio.sqlite"),
    LUMING_STUDIO_II_ACTOR: "e2e-owner",
    LUMING_STUDIO_II_TOKEN: token,
    LUMING_STUDIO_II_AGENT_TOKEN: agentToken,
    LUMING_STUDIO_II_PORT: "0",
    LUMING_STUDIO_II_LAN_HOST: loopback,
    LUMING_STUDIO_II_LAN_PORT: "0",
    LUMING_STUDIO_II_WEB_ROOT: iiWeb,
  };
  const child = spawn(process.execPath, [iiEntry], {
    cwd: directory,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  const closed = new Promise((resolve) => {
    child.once("close", resolve);
  });
  let launchError;
  child.on("error", (error) => {
    launchError = error;
  });
  let output = "";
  let diagnostics = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => {
    output = (output + chunk).slice(0, 1024);
  });
  child.stderr.setEncoding("utf8").on("data", (chunk) => {
    diagnostics = (diagnostics + chunk).slice(-8192);
  });

  try {
    const deadline = Date.now() + startupMs;
    while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
      if (launchError) {
        throw launchError;
      }

      const record = iiRecord(output, token);
      if (record) {
        return { child, closed, ...record, agentToken };
      }

      await delay(50);
    }

    throw new Error(`Studio II failed to start. ${diagnostics.trim()}`);
  } catch (error) {
    await stopChild({ child, closed });
    throw error;
  }
}

function removeHopHeaders(headers) {
  for (const name of String(headers.connection ?? "").split(",")) {
    delete headers[name.trim().toLowerCase()];
  }
  for (const name of hopHeaders) {
    delete headers[name];
  }
}

function respond(response, status) {
  if (response.destroyed) {
    return;
  }

  response.writeHead(status, { "cache-control": "no-store" }).end();
}

function relay(incoming, response, path, service, front) {
  const headers = { ...incoming.headers };
  removeHopHeaders(headers);
  for (const name of Object.keys(headers)) {
    if (
      name === "forwarded" ||
      name.startsWith("x-forwarded-") ||
      name.startsWith("x-studio-agent-")
    ) {
      delete headers[name];
    }
  }
  delete headers.cookie;
  delete headers["x-studio-actor"];
  headers.host = service.origin.host;
  headers.authorization = "Bearer " + service.token;
  if (service.instanceId) {
    headers["x-studio-runtime-instance"] = service.instanceId;
  }
  headers["accept-encoding"] = "identity";
  if (headers.origin) {
    headers.origin = service.origin.origin;
  }

  const upstream = httpRequest(
    relativeUrl(path.pathname + path.search, service.origin),
    {
      method: incoming.method,
      headers,
    },
    (reply) => {
      const outgoing = { ...reply.headers, "cache-control": "no-store" };
      removeHopHeaders(outgoing);
      for (const name of Object.keys(outgoing)) {
        if (name.startsWith("access-control-")) {
          delete outgoing[name];
        }
      }
      delete outgoing["set-cookie"];
      if (outgoing.location) {
        const location = new URL(outgoing.location, service.origin);
        if (location.origin !== service.origin.origin && location.origin !== front.origin) {
          reply.resume();
          respond(response, 502);
          return;
        }
        outgoing.location =
          location.pathname + location.search.replaceAll(service.token, "redacted") + location.hash;
      }
      reply.on("error", () => response.destroy());
      response.writeHead(reply.statusCode ?? 502, outgoing);
      response.flushHeaders();
      reply.pipe(response);
    },
  );
  upstream.on("error", () => {
    if (response.headersSent) {
      response.destroy();
    } else {
      respond(response, 502);
    }
  });
  response.once("close", () => upstream.destroy());
  incoming.once("error", () => upstream.destroy());
  incoming.pipe(upstream);
}

async function serveAsset(request, response, path) {
  const name = /^\/assets\/([A-Za-z0-9_.-]+)$/u.exec(path.pathname)?.[1];
  const entry = path.pathname === "/" || path.pathname === "/index.html";
  const type = entry ? "text/html" : assetTypes.get(extname(name ?? ""));
  if ((!entry && !name) || !type) {
    return respond(response, 404);
  }

  try {
    const file = entry ? join(iiWeb, "index.html") : join(iiWeb, "assets", name);
    const bytes = await readFile(file);
    if (response.destroyed) {
      return;
    }

    response
      .writeHead(200, {
        "content-type": type,
        "content-length": bytes.byteLength,
        "cache-control": "no-store",
      })
      .end(request.method === "HEAD" ? undefined : bytes);
  } catch (error) {
    respond(response, error.code === "ENOENT" ? 404 : 500);
  }
}

export function allowedRoute({ pathname }, method) {
  if (method === "GET" || method === "HEAD") {
    return pathname === "/studio-room-events" || pathname.startsWith("/studio-archive-assets/");
  }

  return (
    method === "POST" &&
    [studioRpc, htmlPageRpc, workbookRpc, documentRpc].some((route) => route.test(pathname))
  );
}

function listenProxy(server, port) {
  return new Promise((resolve, reject) => {
    function fail(error) {
      server.off("listening", ready);
      reject(error);
    }

    function ready() {
      server.off("error", fail);
      resolve();
    }

    server.once("error", fail);
    server.once("listening", ready);
    server.listen(port, loopback);
  });
}

async function bindProxy(server) {
  let bindError;
  for (let attempt = 0; attempt < proxyBindAttempts; attempt++) {
    try {
      await listenProxy(server, randomInt(proxyPortStart, proxyPortEnd + 1));
      return server;
    } catch (error) {
      if (!retryableBindErrors.has(error.code)) {
        throw error;
      }

      bindError = error;
    }
  }

  throw new Error("Could not bind the isolated Studio browser proxy.", { cause: bindError });
}

function openProxy(readService) {
  const server = createServer((incoming, response) => {
    const front = new URL(`http://${loopback}:${server.address().port}/`);
    const { host, origin, "sec-fetch-site": site } = incoming.headers;
    const direct = incoming.socket.remoteAddress === loopback && host === front.host;
    const allowedOrigin = !origin || origin === front.origin;
    const allowedSite = !site || ["none", "same-origin"].includes(site);
    if (!direct || !allowedOrigin || !allowedSite) {
      respond(response, 403);
      return;
    }
    let path;
    try {
      path = relativeUrl(incoming.url, front);
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }

      respond(response, 400);
      return;
    }
    if (
      incoming.headers["x-luming-guest"] ||
      path.searchParams.get("guest") === "1" ||
      path.searchParams.has("share")
    ) {
      respond(response, 403);
      return;
    }
    const read = ["GET", "HEAD"].includes(incoming.method);
    const staticAsset =
      ["/", "/index.html"].includes(path.pathname) || path.pathname.startsWith("/assets/");

    if (read && staticAsset) {
      void serveAsset(incoming, response, path);
      return;
    }
    if (!allowedRoute(path, incoming.method)) {
      respond(response, 404);
      return;
    }
    const service = readService();
    if (!service) {
      respond(response, 503);
      return;
    }
    path.searchParams.delete("token");
    relay(incoming, response, path, service, front);
  });

  return bindProxy(server);
}

function closeProxy(server) {
  if (!server) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
    server.closeAllConnections();
  });
}

async function removeDirectory(directory, parent) {
  const target = await realpath(directory);
  if (
    target !== directory ||
    dirname(target) !== parent ||
    !basename(target).startsWith(directoryPrefix)
  ) {
    throw new Error("Refusing to remove a directory outside the isolated Studio fixture.");
  }

  await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

function seedResponse(reply, method) {
  const status = reply.statusCode ?? 502;
  if (redirectStatuses.has(status) && reply.headers.location) {
    reply.resume();
    throw new Error("The isolated Studio seed request redirected.");
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(reply.headers)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry !== undefined) {
        headers.append(name, entry);
      }
    }
  }

  const empty = method === "HEAD" || emptyBodyStatuses.has(status);
  if (empty) {
    reply.resume();
  }

  return new Response(empty ? null : Readable.toWeb(reply), { headers, status });
}

function privateRequest(service, path, init) {
  const headers = new Headers(init.headers);
  headers.set("authorization", "Bearer " + service.token);
  if (service.instanceId) {
    headers.set("x-studio-runtime-instance", service.instanceId);
  }
  const timeout = AbortSignal.timeout(startupMs);
  const input = new Request(relativeUrl(path, service.origin), {
    ...init,
    headers,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });

  return new Promise((resolve, reject) => {
    const upstream = httpRequest(
      input.url,
      {
        method: input.method,
        headers: Object.fromEntries(input.headers),
        signal: input.signal,
      },
      (reply) => {
        try {
          resolve(seedResponse(reply, input.method));
        } catch (error) {
          reply.destroy();
          reject(error);
        }
      },
    );
    upstream.once("error", reject);
    if (input.body) {
      Readable.fromWeb(input.body)
        .once("error", (error) => upstream.destroy(error))
        .pipe(upstream);
    } else {
      upstream.end();
    }
  });
}

function moveFixtureChildFolderToRoot(directory, parentName, childName) {
  const database = new DatabaseSync(join(directory, "studio.sqlite"));
  try {
    const result = database
      .prepare(`UPDATE catalog_folders SET parent_folder_id = NULL
        WHERE actor_id = 'e2e-owner' AND name = ? AND parent_folder_id = (
          SELECT folder_id FROM catalog_folders WHERE actor_id = 'e2e-owner' AND name = ?
        )`)
      .run(childName, parentName);

    if (result.changes !== 1) {
      throw new Error("Expected exactly one child folder in the isolated Studio fixture.");
    }
  } finally {
    database.close();
  }
}

export async function launchStudio(edition, { agentSuggestions = false, managed = false } = {}) {
  if (edition !== "ii") {
    throw new Error("Unknown Studio test edition: " + edition);
  }

  const parent = await realpath(tmpdir());
  const directory = await mkdtemp(join(parent, directoryPrefix));
  let service;
  let proxy;
  let restarting;
  let closing;
  function start() {
    return managed
      ? startManagedWorkbook(iiRoot, directory)
      : startChild(directory, agentSuggestions);
  }

  try {
    service = await start();
    proxy = await openProxy(() => service);
  } catch (error) {
    await stopChild(service);
    await removeDirectory(directory, parent);
    throw error;
  }

  async function replaceChild(whileStopped) {
    await stopChild(service);
    service = undefined;
    await whileStopped?.();
    service = await start();
  }

  async function shutdown() {
    if (restarting) {
      await Promise.allSettled([restarting]);
    }
    try {
      await closeProxy(proxy);
    } finally {
      await stopChild(service);
      await removeDirectory(directory, parent);
    }
  }

  function postAgent(path, body) {
    if (!service?.agentToken || closing || restarting) {
      throw new Error("The isolated Agent fixture is unavailable.");
    }

    return privateRequest({ ...service, token: service.agentToken }, path, {
      method: "POST",
      headers: { "content-type": "application/protobuf" },
      body,
    });
  }

  function restart(whileStopped) {
    if (closing) {
      return Promise.reject(new Error("The isolated Studio service has closed."));
    }

    restarting ??= replaceChild(whileStopped).finally(() => {
      restarting = undefined;
    });

    return restarting;
  }

  return {
    edition: "ii",
    url: `http://${loopback}:${proxy.address().port}/`,
    async request(path, init = {}) {
      if (!service || closing || restarting) {
        throw new Error("The isolated Studio service is unavailable.");
      }

      return privateRequest(service, path, init);
    },
    callTool(name, input) {
      if (!service?.callTool || closing || restarting) {
        throw new Error("The isolated workbook MCP fixture is unavailable.");
      }

      return service.callTool(name, input);
    },
    callRawTool(name, input) {
      if (!service?.rawTool || closing || restarting) {
        throw new Error("The isolated Studio MCP fixture is unavailable.");
      }

      return service.rawTool(name, input);
    },
    mcpPanel() {
      if (!service?.panel || closing || restarting) {
        throw new Error("The isolated Studio MCP panel fixture is unavailable.");
      }

      return service.panel;
    },
    submitAgentSuggestion(body) {
      return postAgent("/luming.studio.v1.BoardSuggestionService/SubmitBoardSuggestion", body);
    },
    openAgentWorkspace(body) {
      return postAgent("/luming.studio.v1.BoardRoomService/ChangeAgentActivity", body);
    },
    restart,
    moveFixtureChildFolderToRoot(parentName, childName) {
      return restart(() => moveFixtureChildFolderToRoot(directory, parentName, childName));
    },
    close() {
      closing ??= shutdown();

      return closing;
    },
  };
}
