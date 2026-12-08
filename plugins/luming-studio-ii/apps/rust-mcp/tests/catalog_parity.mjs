import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const [nodeEntry, nativeEntry] = process.argv.slice(2);
assert.ok(nodeEntry && nativeEntry, "Usage: node catalog_parity.mjs <server.mjs> <rust-executable>");
const root = await mkdtemp(join(tmpdir(), "studio-catalog-parity-"));
const clients = [];
let compared = 0;

class Client {
  #child;
  #lines;
  #errors = "";
  #id = 0;

  constructor(entry) {
    const file = resolve(entry);
    const command = file.endsWith(".mjs") ? [process.execPath, file] : [file];
    this.#child = spawn(command[0], [...command.slice(1), "--data-root", root], {
      env: {
        ...process.env,
        LUMING_STUDIO_II_DATA_ROOT: root,
        LUMING_STUDIO_II_RUNTIME_DIR: dirname(resolve(nodeEntry)),
        LUMING_STUDIO_II_ACTOR: "local",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.#child.stderr.on("data", (chunk) => {
      this.#errors += String(chunk).slice(0, 2048);
    });
    this.#lines = createInterface({ input: this.#child.stdout })[Symbol.asyncIterator]();
  }

  #send(method, params, id) {
    const message = { jsonrpc: "2.0", method, params, ...(id === undefined ? {} : { id }) };
    this.#child.stdin.write(JSON.stringify(message) + "\n");
  }

  async request(method, params) {
    const id = ++this.#id;
    this.#send(method, params, id);
    for (;;) {
      let timer;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(method + " timed out.")), 20000);
        });
        const line = await Promise.race([this.#lines.next(), timeout]);
        assert.ok(!line.done, "MCP stream ended during " + method + "\n" + this.#errors);
        const message = JSON.parse(line.value);
        if (message.id === id) {
          assert.ok(!message.error, JSON.stringify(message.error));
          return message.result;
        }
      } finally {
        clearTimeout(timer);
      }
    }
  }

  async connect() {
    await this.request("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "studio-native-catalog-parity", version: "1.0.0" },
    });
    this.#send("notifications/initialized", {});
  }

  call(name, args) {
    return this.request("tools/call", { name, arguments: args });
  }

  async close() {
    if (this.#child.exitCode !== null || this.#child.signalCode !== null) return;
    const exited = once(this.#child, "exit");
    this.#child.stdin.end();
    if (await Promise.race([exited.then(() => false), delay(1000).then(() => true)])) {
      this.#child.kill();
      await exited;
    }
  }
}

function success(result, label) {
  assert.equal(result.structuredContent?.ok, true, label + " " + JSON.stringify(result));
  return result.structuredContent.data;
}

async function comparable(name, args) {
  const [node, rust] = clients;
  const old = await node.call(name, args);
  const next = await rust.call(name, args);
  assert.deepEqual(next.structuredContent, old.structuredContent, name + " " + JSON.stringify(args));
  assert.equal(Boolean(next.isError), Boolean(old.isError), name);
  assert.deepEqual(next.content, old.content, name + " content");
  compared += 1;
  return next;
}

async function inspect(name, args) {
  return success(await comparable(name, args), name);
}

async function write(name, args) {
  return success(await clients[1].call(name, args), name);
}

async function expectError(name, args, code) {
  const result = await comparable(name, args);
  assert.equal(result.structuredContent?.error?.code, code, JSON.stringify(result));
  assert.equal(result.isError, true);
}

async function projectsAndTags(hostRef, work) {
  const identity = await inspect("project_catalog", { action: "resolve", hostRef });
  assert.equal(identity.status, "bound");
  assert.equal(identity.project.projectId, work.projectId);
  assert.equal(identity.purposes[0].name, "原始");
  await inspect("project_catalog", { action: "resolve", projectId: work.projectId });
  const missing = await inspect("project_catalog", { action: "resolve", hostRef: { ...hostRef, projectId: "unknown" } });
  assert.deepEqual(missing, { status: "unbound", purposes: [] });
  const sync = { ...hostRef, label: "同步项目", path: "/new-catalog" };
  await inspect("project_sync", { hostRef: sync });
  const projects = await inspect("project_catalog", { action: "list", pageSize: 1, includeArchived: true, offset: 0 });
  assert.equal(projects.projects[0].hostRef.label, sync.label);
  const projectId = work.projectId;
  const target = { projectId, workId: work.id, workKind: work.type };
  const add = {
    ...target, action: "create", commandId: "tag-create", name: "评审", color: "#FC128A",
  };
  const added = await write("tag_manage", add);
  await inspect("tag_manage", add);
  const tagId = added.tag.tagId;
  const tag = { projectId, tagId };
  const change = {
    ...tag, action: "update", commandId: "tag-update", expectedVersion: added.tag.version,
    name: "评审更新", color: "#222222",
  };
  const changed = await write("tag_manage", change);
  await inspect("tag_manage", change);
  assert.equal(changed.tag.name, "评审更新");
  const tags = await inspect("artifact_tag_list", { ...target, pageSize: 1, offset: 0 });
  assert.equal(tags.nextOffset, 1);
  const second = await inspect("artifact_tag_list", { ...target, pageSize: 1, offset: tags.nextOffset });
  assert.equal(second.nextOffset, undefined);
  const tagged = await inspect("artifact_list", { projectId, tagFilter: { ids: [tagId], match: "any" } });
  assert.equal(tagged.artifacts[0].id, work.id);
  const attached = { ...target, tagId };
  await write("tag_manage", { ...attached, action: "detach", commandId: "tag-detach" });
  await write("tag_manage", { ...attached, action: "attach", commandId: "tag-attach" });
  const preview = await inspect("tag_manage", { ...tag, action: "preview_retire" });
  assert.equal(preview.affectedWorks, 1);
  const retired = await write("tag_manage", {
    ...tag, action: "retire", commandId: "tag-retire", expectedVersion: preview.tag.version,
  });
  await write("tag_manage", {
    ...tag, action: "undo_retire", commandId: "tag-undo", expectedVersion: retired.tag.version,
  });
  await inspect("tag_manage", { projectId, action: "list" });

  const enable = { action: "enable", projectId, commandId: "legacy-enable", name: "旧用途" };
  const enabled = await write("purpose_manage", enable);
  await inspect("purpose_manage", enable);
  const purpose = { projectId, purposeId: enabled.purpose.purposeId };
  const purposeTarget = { ...target, ...purpose };
  await write("purpose_manage", { ...purposeTarget, action: "attach", commandId: "legacy-attach" });
  await write("purpose_manage", { ...purposeTarget, action: "detach", commandId: "legacy-detach" });
  const plan = await inspect("purpose_manage", { ...purpose, action: "preview_retire" });
  const disabled = await write("purpose_manage", {
    ...purpose, action: "retire", commandId: "legacy-retire", expectedVersion: plan.purpose.version,
  });
  await write("purpose_manage", {
    ...purpose, action: "undo_retire", commandId: "legacy-undo", expectedVersion: disabled.purpose.version,
  });
  await inspect("purpose_manage", { projectId, action: "list" });
}

async function htmlPaging(createArgs, created) {
  const pageId = created.page.id;
  await inspect("html_page_manage", createArgs);
  const first = await inspect("html_page_read", { action: "source", pageId });
  assert.ok(first.nextCursor && first.html.length < createArgs.source.length);
  const next = await inspect("html_page_read", { action: "source", pageId, cursor: first.nextCursor });
  assert.equal(next.offset, first.html.length);
  assert.ok(createArgs.source.startsWith(first.html + next.html));
  const saveArgs = {
    action: "save", pageId, commandId: "html-save", expectedRevision: "0", source: "<p>second</p>",
  };
  await write("html_page_manage", saveArgs);
  await inspect("html_page_manage", saveArgs);
  await expectError("html_page_read", { action: "source", pageId, cursor: first.nextCursor }, "CURSOR_STALE");
  await expectError("html_page_read", { action: "source", pageId, cursor: "bad" }, "INVALID_CURSOR");
  await inspect("html_page_read", { action: "source", pageId, cursor: first.nextCursor, revision: "0" });
  const versions = await inspect("html_page_read", { action: "versions", pageId, pageSize: 1 });
  assert.equal(versions.revisions[0].revision, "1");
  const old = await inspect("html_page_read", { action: "versions", pageId, beforeRevision: versions.nextBeforeRevision });
  assert.equal(old.revisions[0].revision, "0");
}

async function htmlNote(pageId) {
  const fromServer = createRequire(new URL("../../server/package.json", import.meta.url));
  const { create, fromBinary, toBinary } = fromServer("@bufbuild/protobuf");
  const { HtmlPageService } = fromServer("@codexworkbench/luming-studio-ii-contracts/html-pages/service");
  const { createHtmlPageNote: method } = HtmlPageService.method;
  const targets = [{ nodeId: "submit", selector: "#submit", tag: "button", excerpt: "提交" }];
  const body = toBinary(method.input, create(method.input, {
    pageId, revision: 0n, commandId: "catalog-note", text: "多语言笔记 😀", targets,
    viewportWidth: 390, viewportHeight: 640, width: 1, height: 1,
    scroll: { x: 40, y: 65 },
  }));
  const node = clients[0];
  const session = await node.call("studio_app_request", { version: 1, action: "connect" });
  const written = await node.call("studio_app_request", {
    version: 1, action: "request", sessionId: session._meta.session.id,
    service: method.parent.typeName, method: method.name, body: Buffer.from(body).toString("base64"),
  });
  assert.equal(written._meta.response.status, 200, JSON.stringify(written));
  const { note } = fromBinary(method.output, Buffer.from(written._meta.response.body, "base64"));
  const shown = await inspect("html_page_read", { action: "note", pageId, noteId: note.noteId });
  assert.deepEqual(shown.targets, targets);
  assert.deepEqual(shown.scroll, { x: 40, y: 65 });
}

async function largeCatalog(hostRef) {
  const node = clients[0];
  const base = "catalog-budget-";
  const names = Array.from({ length: 55 }, (_, index) => String(index).padStart(2, "0") + "签".repeat(198));
  for (const [letter, purposeNames] of [["A", []], ["B", names], ["C", []]]) {
    success(await node.call("artifact_manage", {
      action: "create", commandId: base + letter, title: base + letter, hostRef, purposeNames,
    }), "fixture board");
  }
  const query = { query: base, pageSize: 3, sort: "title" };
  const first = await inspect("artifact_list", query);
  assert.deepEqual(first.artifacts.map((item) => item.title), [base + "A"]);
  assert.equal(first.nextOffset, 1);
  const second = await inspect("artifact_list", { ...query, cursor: first.nextCursor });
  const [large] = second.artifacts;
  assert.equal(large.title, base + "B");
  assert.equal(large.nextTagOffset, 5);
  assert.equal(second.offset, undefined);
  const tags = await inspect("artifact_tag_list", {
    projectId: large.projectId, workKind: large.type, workId: large.id, offset: 5, pageSize: 20,
  });
  assert.deepEqual(tags.tags.map((tag) => tag.name), names.slice(5, 25));
  const third = await inspect("artifact_list", { ...query, cursor: second.nextCursor });
  assert.equal(third.artifacts[0].title, base + "C");
}

async function htmlEntries(page) {
  const target = { pageId: page.id };
  const folderId = "catalog-parity-destination";
  await write("folder_manage", { action: "create", folderId, name: "destination", projectId: page.projectId });
  const operations = [
    { action: "rename", title: "overwritten" },
    { action: "pin", pinned: false },
    { action: "move", projectId: page.projectId, folderId },
    { action: "trash" },
    { action: "restore" },
    { action: "trash" },
    { action: "purge" },
  ];
  let expectedEntryVersion = page.entryVersion;
  for (const [index, operation] of operations.entries()) {
    const command = {
      ...target, ...operation, expectedEntryVersion, commandId: "html-entry-" + index,
    };
    const result = await write("html_page_manage", command);
    await inspect("html_page_manage", command);
    expectedEntryVersion = result.page.entryVersion;
    if (operation.action === "move") {
      const folder = await inspect("folder_list", { folderId, projectId: page.projectId });
      assert.deepEqual(folder.items, [{ type: "html-page", id: page.id, name: "overwritten" }]);
    }
    if (operation.action === "trash") {
      const recycled = await inspect("artifact_list", { projectId: page.projectId, trashed: true, includeHtmlPages: true });
      assert.equal(recycled.artifacts[0].id, page.id);
    }
  }
  await expectError("html_page_read", { action: "source", pageId: page.id }, "NOT_FOUND");
}

async function folders() {
  const folderId = "catalog-parity-root";
  const child = "catalog-parity-child";
  const rootName = "目".repeat(200);
  const created = await write("folder_manage", { action: "create", folderId, name: " \n" + rootName + "\t " });
  assert.equal(created.folder.name, rootName);
  await write("folder_manage", { action: "create", folderId: child, name: "Child", parentFolderId: folderId });
  await write("folder_manage", { action: "rename", folderId: child, name: "Edited" });
  const listing = await inspect("folder_list", { folderId, pageSize: 1, offset: 0 });
  assert.deepEqual(listing.items, [{ type: "folder", id: child, name: "Edited" }]);
  assert.equal(listing.path[0].name, rootName);
  const preview = await inspect("folder_manage", { action: "delete_preview", folderId });
  assert.equal(preview.preview.direct.folders, 1);
  const move = {
    action: "delete", folderId, recursive: true, commandId: "delete-folder",
    expectedVersion: preview.preview.version,
  };
  const deleted = await write("folder_manage", move);
  await inspect("folder_manage", move);
  const list = await inspect("folder_list", { trashed: true, pageSize: 1 });
  const batchId = deleted.batch.batchId;
  assert.equal(list.batches[0].batchId, batchId);
  const restore = { action: "restore", batchId, commandId: "restore-folder" };
  const restored = await write("folder_manage", restore);
  await inspect("folder_manage", restore);
  assert.equal(restored.folder.id, folderId);
  const again = await inspect("folder_manage", { action: "delete_preview", folderId });
  const replay = { ...move, commandId: "delete-folder-again", recursive: false, expectedVersion: again.preview.version };
  const pending = await write("folder_manage", replay);
  const id = pending.batch.batchId;
  const purge = await inspect("folder_manage", { action: "purge_preview", batchId: id });
  const purged = await write("folder_manage", {
    action: "purge", batchId: id, commandId: "purge-folder", expectedVersion: purge.preview.version,
  });
  assert.equal(purged.receipt.batchId, id);
  assert.deepEqual(await inspect("folder_manage", replay), { purgedBatchId: id });
}

async function cleanup() {
  await Promise.allSettled(clients.map((client) => client.close()));
  try {
    const state = JSON.parse(await readFile(join(root, "service.json"), "utf-8"));
    if (state.actorId === "local" && Number.isInteger(state.pid) && state.pid > 0) {
      process.kill(state.pid, "SIGTERM");
    }
  } catch (error) {
    if (!["ENOENT", "ESRCH"].includes(error.code)) throw error;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

try {
  clients.push(new Client(nodeEntry), new Client(nativeEntry));
  await Promise.all(clients.map((client) => client.connect()));
  const hostRef = { hostId: "local", projectId: "catalog-parity", label: "工具对照" };
  const html = "<main>" + "<p>中文 😀</p>".repeat(2300) + "</main>";
  const input = { action: "create", commandId: "html-create", title: "测试页", source: html, hostRef, purposeNames: ["原始"] };
  const created = await write("html_page_manage", input);
  await projectsAndTags(hostRef, created.page);
  const boardOnly = await inspect("artifact_list", { query: "测试页" });
  assert.deepEqual(boardOnly.artifacts, []);
  await inspect("artifact_list", { query: "测试页", kinds: ["html-page"], offset: 0, limit: 1 });
  await inspect("artifact_list", { projectId: created.page.projectId, includeHtmlPages: false, pageSize: 1 });
  await expectError("artifact_list", { cursor: "opaque", offset: 0 }, "INVALID_ARGUMENT");
  await expectError("artifact_list", { projectId: created.page.projectId, unassignedOnly: true }, "INVALID_ARGUMENT");
  await htmlNote(created.page.id);
  await htmlPaging(input, created);
  const live = await inspect("html_page_read", { action: "source", pageId: created.page.id });
  await htmlEntries(live.page);
  await folders();
  await largeCatalog(hostRef);
  console.log(JSON.stringify({ compared, suites: ["projects-and-tags", "artifact-list", "html", "folders"] }));
} finally {
  await cleanup();
}
