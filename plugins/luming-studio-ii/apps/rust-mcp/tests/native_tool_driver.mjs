import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const requireServer = createRequire(new URL("../../server/package.json", import.meta.url));
const { Client } = requireServer("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = requireServer("@modelcontextprotocol/sdk/client/stdio.js");
const { create, fromBinary, toBinary } = requireServer("@bufbuild/protobuf");
const actor = "native-mcp-test";

async function readService(dataRoot) {
  try {
    const record = JSON.parse(await readFile(join(dataRoot, "service.json"), "utf8"));
    const origin = new URL(record.origin);
    assert.equal(origin.protocol, "http:");
    assert.equal(origin.hostname, "127.0.0.1");
    assert.equal(record.actorId, actor);
    assert.ok(Number.isInteger(record.pid) && record.pid > 0);
    return record;
  } catch (error) {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  }
}

function headers(record) {
  return {
    authorization: "Bearer " + record.token,
    "x-studio-runtime-instance": record.instanceId,
  };
}

async function stopBackend(dataRoot) {
  const record = await readService(dataRoot);
  if (!record) return;
  const { protocol, pid, actorId, instanceId, version, build, origin } = record;
  const response = await fetch(new URL("/studio-private/runtime", origin), {
    headers: headers(record),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { protocol, pid, actorId, instanceId, version, build });
  process.kill(pid, "SIGTERM");
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if (error?.code === "ESRCH") return;
      throw error;
    }
    await delay(50);
  }
  throw new Error("The isolated Studio backend did not exit");
}

export async function suite(packageDirectory, mode) {
  const root = resolve(packageDirectory);
  const manifest = JSON.parse(await readFile(join(root, "mcp.json"), "utf8"));
  const entry = manifest.mcpServers["luming-studio-ii"];
  assert.equal(entry.type, "stdio");
  const projectPath = (value) => value.replaceAll("${PLUGIN_ROOT}", root);
  const executable = process.platform === "win32" ? "studio-mcp.exe" : "studio-mcp";
  const nativePath = join(root, "runtime", "native", process.platform + "-" + process.arch, executable);
  const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const native = await readFile(nativePath).catch((error) => {
    if (error?.code === "ENOENT") return undefined;
    throw error;
  });
  const launchPath = entry.command === "node" ? projectPath(entry.args[0]) : projectPath(entry.command);
  const identity = {
    entrySha256: sha256(await readFile(launchPath)),
    nativeSha256: native ? sha256(native) : null,
  };
  const dataRoot = await mkdtemp(join(tmpdir(), "studio-native-coverage-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(
    ([name, value]) => value !== undefined && !name.startsWith("LUMING_STUDIO_II_") && name !== "NODE_OPTIONS",
  ));
  env.LUMING_STUDIO_II_ACTOR = actor;
  const transport = new StdioClientTransport({
    command: projectPath(entry.command),
    args: [...(entry.args ?? []).map(projectPath), "--data-root", dataRoot],
    cwd: projectPath(entry.cwd ?? root),
    env,
    stderr: "inherit",
  });
  const client = new Client({ name: "studio-native-coverage-" + mode, version: "1.0.0" });
  const records = [];

  async function close() {
    try {
      await client.close();
    } finally {
      try {
        await stopBackend(dataRoot);
      } finally {
        await rm(dataRoot, { recursive: true, force: true });
      }
    }
  }

  async function invoke(name, args, expectation = {}) {
    const { code, label = args.action ?? args.mode ?? name } = expectation;
    const reply = await client.callTool({ name, arguments: args });
    records.push({
      name, label, ok: reply.structuredContent?.ok ?? false,
      code: reply.structuredContent?.error?.code ?? null,
    });
    const diagnostic = name + " " + label + ": " + JSON.stringify(reply.structuredContent ?? reply.content);
    if (code === undefined) {
      assert.equal(reply.structuredContent?.ok, true, diagnostic);
      assert.notEqual(reply.isError, true, diagnostic);
    } else {
      assert.equal(reply.structuredContent?.error?.code, code, diagnostic);
      assert.equal(reply.isError, true, diagnostic);
    }

    return reply;
  }

  async function ownerRpc(method, input) {
    const service = await readService(dataRoot);
    assert.ok(service, "Expected the isolated backend to be running");
    const path = "/" + method.parent.typeName + "/" + method.name;
    const response = await fetch(new URL(path, service.origin), {
      method: "POST",
      headers: { ...headers(service), "content-type": "application/protobuf" },
      body: toBinary(method.input, create(method.input, input)),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200, path);
    return fromBinary(method.output, new Uint8Array(await response.arrayBuffer()));
  }

  try {
    await client.connect(transport);
  } catch (error) {
    await close();
    throw error;
  }

  return { client, dataRoot, records, invoke, ownerRpc, close, identity };
}
