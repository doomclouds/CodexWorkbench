import assert from "node:assert/strict";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { requireServer, suite } from "./native_tool_driver.mjs";

const { create, fromBinary, toBinary } = requireServer("@bufbuild/protobuf");
const { BoardSharingService } = requireServer("@codexworkbench/luming-studio-ii-contracts/sharing/service");
const { BoardEditService } = requireServer("@codexworkbench/luming-studio-ii-contracts/whiteboard/edits");
const { BoardSuggestionService } = requireServer("@codexworkbench/luming-studio-ii-contracts/suggestions/service");

function action(invoke, name, shared = {}) {
  return async (args, expectation) => {
    const result = await invoke(name, { ...shared, ...args }, expectation);
    return result.structuredContent.data;
  };
}

async function catalogAndFiles(session) {
  const manage = action(session.invoke, "artifact_manage");
  const creation = { action: "create", commandId: "native-manage-create", title: "管理工具对照" };
  const created = await manage(creation);
  const { boardId } = created.artifact;
  assert.equal(created.status, "created");
  assert.deepEqual(await manage(creation), created);
  const receipt = await manage({ action: "receipt", commandId: creation.commandId });
  assert.deepEqual(receipt, created);

  const update = action(session.invoke, "artifact_manage", { boardId });
  const renamed = await update({ action: "rename", commandId: "native-manage-rename",
    title: "  管理工具对照（改名）  ", expectedEntryVersion: created.artifact.entryVersion });
  assert.equal(renamed.artifact.title, "管理工具对照（改名）");
  const pinned = await update({ action: "pin", commandId: "native-manage-pin", pinned: true,
    expectedEntryVersion: renamed.artifact.entryVersion });
  assert.equal(pinned.artifact.pinned, true);
  await update({ action: "pin", commandId: "native-manage-stale", pinned: false,
    expectedEntryVersion: created.artifact.entryVersion }, { code: "ENTRY_VERSION_CHANGED" });
  const trashed = await update({ action: "trash", commandId: "native-manage-trash",
    expectedEntryVersion: pinned.artifact.entryVersion });
  await update({ action: "restore", commandId: "native-manage-restore",
    expectedEntryVersion: trashed.artifact.entryVersion });
  const duplicate = await update({ action: "duplicate", commandId: "native-manage-copy" });
  assert.notEqual(duplicate.artifact.boardId, boardId);

  const folderId = "native-manage-folder";
  await session.invoke("folder_manage", { action: "create", folderId, name: "管理对照文件夹" });
  assert.equal((await update({ action: "move", folderId })).folderId, folderId);
  assert.equal((await update({ action: "move" })).folderId, null);

  const download = action(session.invoke, "artifact_export", { boardId });
  const json = await download({ format: "json" });
  assert.equal(json.mimeType, "application/json");
  const jsonBytes = await readFile(json.downloadPath);
  assert.equal(jsonBytes.length, json.size);
  assert.equal(await download({ format: "png", viewId: "native-view" }).then((result) => result.kind),
    "browserRenderRequired");
  const zip = await download({ format: "zip" });
  assert.equal((await readFile(zip.downloadPath)).subarray(0, 2).toString(), "PK");
  const imported = await manage({ action: "import", archivePath: zip.downloadPath, commandId: "native-manage-archive" });
  assert.equal(imported.status, "imported");
  assert.deepEqual(await manage({ action: "receipt", commandId: "native-manage-archive", receiptKind: "archive" }), imported);

  const assetPath = join(await realpath(session.dataRoot), "fixture.png");
  const bytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9Efp8AAAAASUVORK5CYII=",
    "base64",
  );
  await writeFile(assetPath, bytes);
  const assetCommand = { action: "asset-import", assetPath, commandId: "native-manage-asset" };
  const asset = await update(assetCommand);
  assert.equal(asset.asset.byteLength, bytes.length);
  assert.deepEqual(await update(assetCommand), asset);
  const assetId = asset.asset.assetId;
  assert.equal((await update({ action: "asset-list" })).assets[0].assetId, assetId);
  assert.equal((await update({ action: "asset-delete", assetId })).status, "removed");
  assert.deepEqual((await update({ action: "asset-list" })).assets, []);

  const { boardId: copyId, entryVersion: copyVersion } = duplicate.artifact;
  const copyTrash = await manage({ boardId: copyId, action: "trash", commandId: "native-copy-trash",
    expectedEntryVersion: copyVersion });
  const removed = await manage({ action: "purge", artifactIds: [copyId], commandId: "native-copy-purge",
    expectedEntryVersions: { [copyId]: copyTrash.artifact.entryVersion } });
  assert.deepEqual(removed.deletedIds, [copyId]);
  assert.deepEqual(removed.failures, []);
  return boardId;
}

async function feedbackThreads(session, boardId) {
  const feedback = action(session.invoke, "artifact_feedback", { boardId });
  const first = await feedback({ action: "create", commandId: "native-thread", text: " 最初的备注 ",
    anchor: { coordinateSpace: "board", x: 12, y: 34 } });
  const threadId = first.threadId;
  const visible = await feedback({ action: "list", status: "unresolved" });
  assert.ok(visible.threads.some((thread) => thread.threadId === threadId));
  const later = await feedback({ action: "reply", threadId, replyId: "native-legacy-reply", text: "回复" });
  const edited = await feedback({ action: "edit", threadId, replyId: later.messageId,
    operationId: "native-thread-edit", expectedText: "回复", text: "更新后的回复" });
  const read = await feedback({ action: "get", feedbackId: threadId });
  assert.equal(read.thread.first.text, "最初的备注");
  assert.equal(read.replies[0].text, "更新后的回复");
  assert.equal(read.replies[0].messageId, edited.messageId);
  const closed = await feedback({ action: "resolve", threadId, commandId: "native-thread-resolve",
    expectedThreadVersion: read.thread.version });
  const reopened = await feedback({ action: "reopen", threadId, commandId: "native-thread-reopen",
    expectedThreadVersion: closed.threadVersion });
  const deleted = await feedback({ action: "delete", threadId, commandId: "native-thread-delete",
    expectedThreadVersion: reopened.threadVersion });
  assert.equal(deleted.deleted, true);
  assert.deepEqual(await feedback({ action: "receipt", commandId: "native-thread-delete" }), deleted);
  assert.deepEqual(await feedback({ action: "receipt", commandId: "native-missing-thread-receipt" }),
    { commandId: "native-missing-thread-receipt", state: "notRecorded" });
  await feedback({ action: "send" }, { code: "APP_ONLY" });
  await feedback({ action: "attached" }, { code: "APP_ONLY" });
  await feedback({ action: "processing" }, { code: "USE_ARTIFACT_ACTIVITY" });
}

async function requestGuest(origin, method, input, cookie) {
  const path = "/" + method.parent.typeName + "/" + method.name;
  const headers = { "content-type": "application/protobuf", ...cookie && { cookie } };
  const response = await fetch(new URL(path, origin), {
    method: "POST", headers, body: Buffer.from(toBinary(method.input, create(method.input, input))),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200, method.name);
  return response;
}

async function guestMember(boardId, url) {
  const origin = new URL(url);
  assert.equal(origin.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname), "Fixture must bind locally");
  const invitationToken = new URLSearchParams(origin.hash.slice(1)).get("invite");
  assert.ok(invitationToken);
  const request = { boardId, invitationToken };
  const methods = BoardSharingService.method;
  const intro = await requestGuest(origin, methods.inspectBoardInvitation, request);
  const cookie = intro.headers.get("set-cookie")?.split(";", 1)[0];
  await intro.body?.cancel();
  assert.ok(cookie);
  const guest = await requestGuest(origin, methods.joinBoardInvitation, { ...request, name: "迁移对照访客" }, cookie);
  const { session } = fromBinary(methods.joinBoardInvitation.output, new Uint8Array(await guest.arrayBuffer()));
  assert.ok(session?.actorId);
  return session.actorId;
}

async function sharing(session, boardId) {
  const share = action(session.invoke, "artifact_share", { boardId });
  const initial = await share({});
  assert.equal(initial.enabled, false);
  const start = { action: "start", commandId: "native-share-start", expectedVersion: initial.version };
  const opened = await share(start);
  assert.equal(opened.sharing.access, "local");
  assert.equal(opened.sharing.invitation, undefined);
  assert.equal((await share({ action: "receipt", commandId: start.commandId })).recorded, true);
  assert.deepEqual(await share(start), opened);
  try {
    const before = await share({ role: "viewer" });
    await share({ action: "reset", role: "all" });
    const after = await share({ role: "viewer" });
    assert.notEqual(before.invitation.url, after.invitation.url);
    await share({ action: "link", role: "viewer", on: false });
    assert.equal((await share({ role: "viewer" })).invitation, undefined);
    const enabled = await share({ action: "link", role: "viewer", on: true });
    const memberId = await guestMember(boardId, enabled.sharing.invitation.url);
    const changed = await share({ action: "role", role: "commenter", memberId });
    assert.equal(changed.sharing.members.find(({ id }) => id === memberId).role, "commenter");
    const removed = await share({ action: "remove", memberId });
    assert.equal(removed.sharing.members.find(({ id }) => id === memberId).removed, true);
    const restored = await share({ action: "restore", role: "viewer", memberId });
    assert.equal(restored.sharing.members.find(({ id }) => id === memberId).removed, false);
    await share({ action: "remove", memberId });
    const forgotten = await share({ action: "forget", memberId });
    assert.ok(!forgotten.sharing.members.some(({ id }) => id === memberId));
  } finally {
    assert.equal((await share({ action: "stop" })).sharing.enabled, false);
  }
}

async function suggestions(session, boardId) {
  const objectId = "native-suggestion-object";
  const geometry = { x: 10, y: 20, width: 100, height: 50, rotation: 0 };
  const saved = await session.ownerRpc(BoardEditService.method.editBoardGeometry, {
    boardId, commandId: "native-suggestion-seed", operation: {
      case: "create", value: { object: { objectId, kind: "text", label: "对照文字", geometry } },
    },
  });
  assert.equal(saved.receipt.outcome.case, "applied");
  const checkout = await session.ownerRpc(BoardSuggestionService.method.createBoardReviewSource, {
    boardId, commandId: "native-suggestion-source", expectedBoardRevision: saved.receipt.outcome.value.boardRevision,
    origin: { case: "selection", value: { objectIds: [objectId] } },
  });
  const feedback = action(session.invoke, "artifact_feedback", { boardId });
  const proposal = await feedback({ action: "suggest", commandId: "native-suggestion-create",
    sourceId: checkout.source.sourceId, text: "对照建议", options: [
      { optionId: "wide", label: "扩展", edit: { geometry: { transform: {
        kind: "BOARD_TRANSFORM_KIND_RESIZE", objects: [{ target: { objectId, expectedGeometryVersion: "0" }, geometry: { ...geometry, width: 150 } }],
      } } } },
      { optionId: "text", label: "修改正文", edit: { content: {
        objectId, expectedPayloadVersion: "0", text: { text: "候选正文" },
      } } },
    ] });
  const { proposalId, proposalVersion } = proposal.suggestion;
  const preview = await feedback({ action: "preview", proposalId, optionId: "wide", expectedProposalVersion: proposalVersion });
  assert.equal(preview.changedObjects[0].geometry.width, 150);

  const taskId = "native-suggestion-task";
  const activity = action(session.invoke, "artifact_activity", { boardId, taskId });
  const { generation } = await activity({ action: "begin", scope: { objectIds: [objectId] } });
  try {
    const chosen = await feedback({ action: "choose", proposalId, optionId: "wide",
      expectedProposalVersion: proposalVersion, taskId, generation, commandId: "native-suggestion-choose" });
    assert.deepEqual(chosen.changedIds, [objectId]);
  } finally {
    await activity({ action: "end", generation });
  }

  const latest = await session.ownerRpc(BoardSuggestionService.method.listBoardSuggestions, { boardId });
  const updated = latest.proposals.find((item) => item.proposalId === proposalId);
  assert.ok(updated);
  await feedback({ action: "withdraw", commandId: "native-suggestion-withdraw", proposalId,
    expectedProposalVersion: updated.proposalVersion.toString() });
}

export async function runManageBehavior(session) {
  const boardId = await catalogAndFiles(session);
  await feedbackThreads(session, boardId);
  await sharing(session, boardId);
  await suggestions(session, boardId);
  const manage = action(session.invoke, "artifact_manage");
  await manage({ action: "import", archivePath: "relative.zip", commandId: "native-manage-local-archive" },
    { code: "UNAVAILABLE", label: "relative archive path" });
  await manage({ action: "asset-import", boardId, assetPath: "relative.png", commandId: "native-manage-local-asset" },
    { code: "UNAVAILABLE", label: "relative asset path" });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, mode] = process.argv.slice(2);
  assert.ok(directory && mode, "Usage: node tests/native_manage_behavior.mjs <package> <mode>");
  const session = await suite(directory, mode);
  try {
    await runManageBehavior(session);
    console.log(JSON.stringify({ mode, tested: session.records.length, records: session.records }, null, 2));
  } finally {
    await session.close();
  }
}
