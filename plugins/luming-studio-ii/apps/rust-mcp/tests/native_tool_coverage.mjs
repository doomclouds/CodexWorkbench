import assert from "node:assert/strict";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { requireServer, suite } from "./native_tool_driver.mjs";

const { BoardSuggestionService } = requireServer("@codexworkbench/luming-studio-ii-contracts/suggestions/service");
const { WhiteboardService } = requireServer("@codexworkbench/luming-studio-ii-contracts/whiteboard/service");
const { BoardRoomService } = requireServer("@codexworkbench/luming-studio-ii-contracts/rooms/service");
const [nodePackage, rustPackage, output] = process.argv.slice(2);
assert.ok(nodePackage && rustPackage && output, "Provide Node package, Rust package and output JSON paths");
const results = {};

const hostRef = { hostId: "local", projectId: "native-coverage-project", label: "原生验收" };
const objectId = "native-coverage-svg";
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect width="160" height="90"/></svg>';
const html = '<main><h1>测试工作台</h1></main>';

const data = (value) => value.structuredContent.data;

async function catalog(run) {
  const board = data(await run.invoke("artifact_manage", {
    action: "create",
    commandId: "coverage-board",
    title: "Rust MCP 测试白板",
    hostRef,
    purposeNames: ["已有标签"],
  })).artifact;
  const boardId = board.id;
  const projectId = board.projectId;
  assert.ok(boardId && projectId);
  const found = data(await run.invoke("artifact_list", { query: "测试白板", projectId }));
  assert.deepEqual(found.artifacts.map(({ id }) => id), [boardId]);
  const project = data(await run.invoke("project_catalog", { action: "resolve", hostRef }));
  assert.equal(project.project.projectId, projectId);
  await run.invoke("project_sync", { hostRef: { ...hostRef, label: "已同步项目" } });
  const created = data(await run.invoke("tag_manage", {
    action: "create", projectId, commandId: "tag-create", name: "覆盖标签",
    workId: boardId, workKind: "whiteboard",
  }));
  const tags = data(await run.invoke("artifact_tag_list", { projectId, workId: boardId, workKind: "whiteboard" }));
  assert.ok(tags.tags.some(({ tagId }) => tagId === created.tag.tagId));
  await run.invoke("purpose_manage", { action: "list", projectId });
  await run.invoke("folder_manage", { action: "create", folderId: "coverage-folder", name: "验收归档", projectId });
  const folder = data(await run.invoke("folder_list", { folderId: "coverage-folder" }));
  assert.equal(folder.path.at(-1).name, "验收归档");
  const page = data(await run.invoke("html_page_manage", {
    action: "create", commandId: "coverage-page", title: "源代码夹具", source: html, folderId: "coverage-folder",
  })).page;
  const read = data(await run.invoke("html_page_read", { action: "source", pageId: page.id }));
  assert.equal(read.html, html);

  return boardId;
}

async function waitForPresence(run, boardId, online) {
  const deadline = Date.now() + 3500;
  do {
    const { event } = await run.ownerRpc(BoardRoomService.method.getBoardRoom, { boardId });
    assert.equal(event.payload.case, "snapshot");
    const agents = event.payload.value.onlineAgents;
    if ((agents?.agentIds?.length ?? 0) === online && !agents?.readingAgentIds?.length) {
      return;
    }
    await delay(50);
  } while (Date.now() < deadline);
  assert.fail("Expected " + online + " online Agent entries after read activity settled");
}

async function verifyReadPresence(run, boardId) {
  await waitForPresence(run, boardId, 0);
  await run.invoke("artifact_read", { boardId, mode: "summary" });
  await waitForPresence(run, boardId, 1);
}

async function panel(run, boardId) {
  const opened = await run.invoke("studio_open", { boardId });
  const session = opened._meta?.session;
  assert.ok(session?.id, "Studio panel session should include an ID");
  await run.invoke("studio_app_request", { version: 1, action: "close", sessionId: session.id });
}

async function writeBoard(run, boardId) {
  const taskId = "coverage-activity";
  await run.invoke("artifact_activity", { action: "status", boardId, taskId }, { code: "WORKSPACE_NOT_FOUND" });
  const workspace = data(await run.invoke("artifact_activity", {
    action: "begin", boardId, taskId, label: "准备 SVG",
    scope: { bounds: { x: 40, y: 40, width: 500, height: 300 } },
  }));
  const generation = workspace.generation;
  assert.equal(workspace.phase, "preparing");
  const update = data(await run.invoke("artifact_activity", {
    action: "update", boardId, taskId, generation, phase: "writing", activeObjectIds: [],
  }));
  assert.equal(update.phase, "writing");
  const command = {
    boardId, taskId, generation, commandId: "coverage-write",
    operations: [{
      geometry: {
        create: {
          object: {
            objectId, kind: "svg", label: "源 SVG", geometry: { x: 80, y: 80, width: 160, height: 90 },
          },
          initialPayload: { svg: { source: svg } },
        },
      },
    }],
  };
  await run.invoke("artifact_read", { ...command, mode: "operation-receipt" }, { code: "COMMIT_RESULT_UNKNOWN" });
  const badSection = {
    ...command,
    commandId: "coverage-invalid-section",
    operations: [{ geometry: { create: { object: { kind: "section" } } } }],
  };
  const rejected = await run.invoke("artifact_apply", badSection, { code: "INVALID_ARGUMENT", label: "section detail required" });
  assert.match(rejected.structuredContent.error.message, /geometry\.create\.object\.section/u);
  const written = data(await run.invoke("artifact_apply", command));
  assert.ok(written.receipt.applied);
  const receipts = data(await run.invoke("artifact_read", { ...command, mode: "operation-receipt" }));
  assert.deepEqual(receipts.receipt, written.receipt);
  const ended = data(await run.invoke("artifact_activity", { action: "end", boardId, taskId, generation }));
  assert.equal(ended.reason, "completed");
  const replayed = data(await run.invoke("artifact_apply", command, { label: "replay without a second commit" }));
  assert.deepEqual(replayed, written);
  const read = data(await run.invoke("artifact_read", { boardId, elementId: objectId, mode: "source" }));
  assert.equal(read.svg, svg);
  const overview = data(await run.invoke("artifact_context", {
    boardId, scope: { kind: "objects", objectIds: [objectId] }, include: ["overview", "text"],
  }));
  assert.deepEqual(overview.objects.map(({ id }) => id), [objectId]);
}

async function suggestions(run, boardId) {
  const methods = BoardSuggestionService.method;
  const { scene } = await run.ownerRpc(WhiteboardService.method.getBoardScene, { boardId });
  const { source } = await run.ownerRpc(methods.createBoardReviewSource, {
    boardId,
    commandId: "coverage-freeze",
    expectedBoardRevision: scene.boardRevision,
    origin: { case: "selection", value: { objectIds: [objectId] } },
  });
  const target = { objectId, expectedGeometryVersion: String(source.targets[0].geometryVersion) };
  const options = [
    { optionId: "lock", label: "锁定对象", operations: [{ geometry: { changeLock: { locked: true, targets: [target] } } }] },
    { optionId: "remove", label: "删除对象", edit: { geometry: { delete: { targets: [target] } } } },
  ];
  const input = {
    boardId, sourceId: source.sourceId, commandId: "coverage-suggest", observation: "需要人工选择。", options,
  };
  await run.invoke("artifact_suggest", {
    ...input,
    commandId: "coverage-invalid-suggest",
    options: [options[0], { ...options[1], edit: { geometry: { unrecognizedEdit: {} } } }],
  }, { code: "INVALID_ARGUMENT", label: "unknown Protobuf edit" });
  const result = data(await run.invoke("artifact_suggest", input));
  assert.deepEqual(result.suggestion.options.map(({ optionId }) => optionId), ["lock", "remove"]);
  const entries = await run.ownerRpc(methods.listBoardSuggestions, { boardId, limit: 20 });
  assert.ok(entries.proposals.some(({ proposalId }) => proposalId === result.suggestion.proposalId));
}

async function feedbackAndExport(run, boardId) {
  const feedback = data(await run.invoke("artifact_feedback", {
    action: "create", boardId, commandId: "coverage-feedback", text: "测试备注",
  }));
  const thread = data(await run.invoke("artifact_feedback", { action: "get", boardId, feedbackId: feedback.feedbackId }));
  assert.equal(thread.thread.first.text, "测试备注");
  await run.invoke("artifact_feedback", { action: "send", boardId }, { code: "APP_ONLY" });
  await run.invoke("artifact_share", { action: "status", boardId });
  const exported = data(await run.invoke("artifact_export", { boardId, format: "json" }));
  assert.equal(exported.kind, "file");
  const download = await realpath(exported.downloadPath);
  assert.ok(download.startsWith(join(await realpath(run.dataRoot), "exports") + sep));
  assert.equal((await readFile(download)).length, exported.size);
}

for (const [mode, packageDirectory] of [["node", nodePackage], ["rust", rustPackage]]) {
  const run = await suite(packageDirectory, mode);
  let tools = [];
  const verification = { readPresence: false, disconnect: false };
  try {
    const response = await run.client.listTools();
    tools = response.tools.map(({ name }) => name).sort();
    assert.equal(tools.length, 21);
    const boardId = await catalog(run);
    await verifyReadPresence(run, boardId);
    verification.readPresence = true;
    await panel(run, boardId);
    await writeBoard(run, boardId);
    await suggestions(run, boardId);
    await feedbackAndExport(run, boardId);
    const succeeded = new Set(run.records.filter(({ ok }) => ok).map(({ name }) => name));
    assert.deepEqual([...succeeded].sort(), tools);
    await run.client.close();
    await waitForPresence(run, boardId, 0);
    verification.disconnect = true;
    console.log(mode + " MCP tool coverage " + succeeded.size + "/" + tools.length);
  } finally {
    results[mode] = { tools, calls: run.records, verification, ...run.identity };
    await mkdir(dirname(resolve(output)), { recursive: true });
    await writeFile(output, JSON.stringify(results, null, 2) + "\n");
    await run.close();
  }
}
