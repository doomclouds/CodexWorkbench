import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createIiFixtureProtocol } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));
const actorId = "e2e-owner";
const instanceHeader = "x-studio-runtime-instance";
const identityPath = "/studio-private/runtime";

async function managedService(directory) {
  let service;
  try {
    service = JSON.parse(await readFile(join(directory, "service.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      return;
    }

    throw error;
  }

  const origin = new URL(service.origin);
  assert.equal(origin.protocol, "http:");
  assert.equal(origin.hostname, "127.0.0.1");
  assert.equal(origin.href, origin.origin + "/");
  assert.ok(origin.port);
  assert.equal(service.actorId, actorId);
  assert.ok(service.token && service.instanceId);
  return { ...service, origin };
}

async function stopManagedService(directory) {
  const service = await managedService(directory);
  if (!service) {
    return;
  }

  const headers = {
    authorization: "Bearer " + service.token,
    [instanceHeader]: service.instanceId,
  };
  const endpoint = new URL(identityPath + "/handoff", service.origin);
  const result = await fetch(endpoint, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(2000),
  });
  await result.body?.cancel();
  assert.equal(result.status, 202, "The isolated backend must accept shutdown.");

  for (let attempt = 0; attempt < 40; attempt += 1) {
    await delay(50);
    try {
      process.kill(service.pid, 0);
    } catch (error) {
      if (error.code === "ESRCH") {
        return;
      }

      throw error;
    }
  }

  throw new Error("The isolated workbook backend did not exit.");
}

export async function startManagedWorkbook(runtimeDirectory, directory) {
  const { Client } = requireServer("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = requireServer("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "studio-e2e-workbook", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(runtimeDirectory, "server.mjs"), "--data-root", directory],
    cwd: runtimeDirectory,
    env: { LUMING_STUDIO_II_ACTOR: actorId, LUMING_STUDIO_II_LAN_HOST: "127.0.0.1" },
    stderr: "pipe",
  });
  const diagnostics = [];
  transport.stderr?.on("data", (chunk) => diagnostics.push(chunk));

  function rawTool(name, input) {
    return client.callTool({ name, arguments: input }, undefined, {
      timeout: 15_000,
    });
  }

  async function callTool(name, input) {
    const result = await rawTool(name, input);
    assert.ok(!result.isError, JSON.stringify(result.structuredContent ?? result.content));
    return result.structuredContent.data;
  }

  const panel = {
    open: () => rawTool("studio_open", {}),
    request: (input) => rawTool("studio_app_request", input),
    async resource() {
      const { contents } = await client.readResource({ uri: "ui://luming-studio-ii/app" });
      const [resource] = contents;
      assert.equal(resource.mimeType, "text/html;profile=mcp-app");
      assert.equal(typeof resource.text, "string");
      return resource.text;
    },
  };

  async function close() {
    try {
      await client.close();
    } finally {
      await stopManagedService(directory);
    }
  }

  try {
    await client.connect(transport);
    await callTool("artifact_list", { query: "workbook-fixture-probe" });
    const service = await managedService(directory);
    assert.ok(service, "The MCP server must start the fixture's isolated backend.");
    return { ...service, callTool, rawTool, panel, close };
  } catch (error) {
    await close();
    const detail = Buffer.concat(diagnostics).toString("utf8").slice(-3000);
    throw new Error("Could not launch the workbook MCP fixture. " + detail, { cause: error });
  }
}

async function createProject(runtime, label) {
  const { BoardCatalogService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/catalog/service",
  );
  const { call, outcome } = createIiFixtureProtocol(runtime);
  const hostRef = { hostId: "local", projectId: randomUUID(), label };
  outcome(
    await call(BoardCatalogService.method.createBoard, {
      title: label + "联调流程",
      commandId: randomUUID(),
      hostRef,
    }),
    "created",
  );
  const { project } = await call(BoardCatalogService.method.resolveProject, { hostRef });
  assert.ok(project?.projectId);
  return project.projectId;
}

export function createWorkbookFixtures(runtime) {
  return {
    async readWorkbookCellStyle(workbookId, sheetId, row, column) {
      const { WorkbookService } = requireServer(
        "@codexworkbench/luming-studio-ii-contracts/workbooks/service",
      );
      const { call } = createIiFixtureProtocol(runtime);
      const { workbook } = await call(WorkbookService.method.getWorkbook, {
        workbookId,
        includePresentation: true,
      });
      const sheet = workbook?.sheets.find(({ sheetId: id }) => id === sheetId);
      const layout = JSON.parse(sheet?.nativeJson ?? "{}");
      return layout.celldata?.find(({ r, c }) => r === row && c === column)?.v;
    },
    async seedWorkbook({ title, sheets, projectName, nativeSheets }) {
      const projectId = projectName ? await createProject(runtime, projectName) : undefined;
      const result = await runtime.callTool("workbook_manage", {
        action: "create",
        commandId: randomUUID(),
        title,
        sheets,
        projectId,
      });

      return nativeSheets
        ? prepareWorkbookPresentation(runtime, result.workbook, nativeSheets)
        : result.workbook;
    },
    async readWorkbookRange(workbookId, sheetId, range = {}) {
      return runtime.callTool("workbook_read", {
        action: "range",
        workbookId,
        sheetId,
        ...range,
      });
    },
    async updateWorkbookCell(workbookId, sheetId, expectedRevision, cell) {
      return runtime.callTool("workbook_manage", {
        action: "set_cells",
        commandId: randomUUID(),
        workbookId,
        sheetId,
        expectedRevision,
        cells: [cell],
      });
    },
  };
}

async function prepareWorkbookPresentation(runtime, workbook, nativeSheets) {
  const { WorkbookService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/workbooks/service",
  );
  const { call } = createIiFixtureProtocol(runtime);
  const { readWorkbookRange, updateWorkbook } = WorkbookService.method;
  const revision = BigInt(workbook.revision);
  const sheets = await Promise.all(
    workbook.sheets.map(async ({ sheetId, name }, index) => {
      const { columns, rows } = await call(readWorkbookRange, {
        workbookId: workbook.workbookId,
        revision,
        sheetId,
        rowLimit: 100,
        columnLimit: 20,
      });

      return { sheetId, name, columns, rows, nativeJson: JSON.stringify(nativeSheets[index]) };
    }),
  );
  const updated = await call(updateWorkbook, {
    workbookId: workbook.workbookId,
    expectedRevision: revision,
    commandId: randomUUID(),
    operation: { case: "replaceSheets", value: { sheets } },
  });
  assert.equal(updated.workbook?.revision, revision + 1n);
  return { ...workbook, revision: updated.workbook.revision.toString() };
}
