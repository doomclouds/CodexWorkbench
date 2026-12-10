import assert from "node:assert/strict";

const runtimes = new WeakMap();
const hostPath = "/__studio_test_mcp_host";
const resourcePath = "/__studio_test_mcp_resource";
const resourceCsp = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'report-sample'",
  "style-src 'unsafe-inline' data: blob:",
  "img-src data: blob:",
  "font-src data: blob:",
  "media-src data: blob:",
  "frame-src 'self' data: blob:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

export function registerWorkbenchMcpHost(studio, runtime) {
  runtimes.set(studio, runtime);
  return studio;
}

function mountFrame({ url, opening, theme }) {
  const frame = document.createElement("iframe");
  frame.title = "Studio II 模拟 MCP 宿主";
  frame.setAttribute("sandbox", "allow-scripts allow-downloads");
  const state = { attempts: [], contexts: [], requests: [], rejectNext: false };
  window.studioMcpTest = state;

  function reply(fields) {
    frame.contentWindow.postMessage({ jsonrpc: "2.0", ...fields }, "*");
  }

  async function forward(id, { name, arguments: input }) {
    if (name !== "studio_app_request") {
      reply({ id, error: { code: -32601, message: "Unknown panel tool" } });
      return;
    }

    try {
      const result = await window.studioMcpRequest(input);
      state.requests.push({ service: input.service, method: input.method, action: input.action });
      reply({ id, result });
    } catch (error) {
      reply({ id, error: { code: -32603, message: String(error) } });
    }
  }

  window.addEventListener("message", ({ source, origin, data }) => {
    if (source !== frame.contentWindow || origin !== "null" || data?.jsonrpc !== "2.0") {
      return;
    }

    const { id, method, params } = data;
    if (method === "ui/initialize") {
      reply({
        id,
        result: {
          protocolVersion: "2026-01-26",
          hostInfo: { name: "Isolated Studio II browser fixture", version: "1" },
          hostCapabilities: {
            serverTools: {},
            message: { text: {} },
            updateModelContext: {},
            experimental: { "openai/message": {} },
          },
          hostContext: {
            theme,
            displayMode: "fullscreen",
            availableDisplayModes: ["fullscreen"],
            toolInfo: {
              id: "studio-browser-fixture",
              tool: { name: "studio_open", inputSchema: { type: "object" } },
            },
          },
        },
      });
    } else if (method === "ui/notifications/initialized") {
      reply({ method: "ui/notifications/tool-input", params: { arguments: {} } });
      reply({ method: "ui/notifications/tool-result", params: opening });
    } else if (method === "tools/call") {
      void forward(id, params);
    } else if (method === "ui/message") {
      const accepted = !state.rejectNext;
      state.rejectNext = false;
      state.attempts.push({ params, accepted });
      reply({ id, result: { isError: !accepted } });
    } else if (method === "ui/update-model-context") {
      state.contexts.push(params);
      reply({ id, result: {} });
    } else if (id !== undefined) {
      reply({ id, error: { code: -32601, message: "Unknown host capability" } });
    }
  });
  frame.src = url;
  document.body.append(frame);
}

export async function openWorkbenchMcpHost(page, studio, theme = "dark") {
  const runtime = runtimes.get(studio);
  assert.ok(runtime, "Use the isolated Studio fixture to start the MCP Apps host.");
  const panel = runtime.mcpPanel();
  const [html, opening] = await Promise.all([panel.resource(), panel.open()]);
  assert.equal(opening.structuredContent?.ok, true);
  const hostUrl = new URL(hostPath, studio.url).href;
  const url = new URL(resourcePath, studio.url).href;
  await page.route(hostUrl, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta charset="utf-8"><style>body{margin:0}iframe{display:block;border:0;width:100vw;height:100vh}</style><body></body>',
    }),
  );
  await page.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: { "Content-Security-Policy": resourceCsp },
      body: html,
    }),
  );
  await page.exposeBinding("studioMcpRequest", (_, input) => panel.request(input));
  await page.goto(hostUrl);
  await page.evaluate(mountFrame, { url, opening, theme });
  return {
    frame: page.frameLocator('iframe[title="Studio II 模拟 MCP 宿主"]'),
    inspect: () => page.evaluate(() => window.studioMcpTest),
    rejectNext: () =>
      page.evaluate(() => {
        window.studioMcpTest.rejectNext = true;
      }),
  };
}
