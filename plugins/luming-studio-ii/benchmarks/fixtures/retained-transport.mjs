import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createIiFixtureProtocol } from "../../e2e/support/boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));
const { create, fromBinary, toBinary } = requireServer("@bufbuild/protobuf");
const { BoardEditService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
);
const { BoardHistoryService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/history",
);
const { WhiteboardService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/service",
);

function textEdit(command, work) {
  return {
    ...command,
    objectId: work.object.id,
    expectedPayloadVersion: BigInt(work.object.payloadVersion),
    edit: { case: "text", value: { text: work.text } },
  };
}

function shapeEdit(command, { shape }) {
  const { id: objectId, label, geometry, fill } = shape;

  return {
    ...command,
    operation: {
      case: "create",
      value: {
        object: {
          objectId,
          kind: "shape",
          label,
          geometry,
          appearance: { fill },
          geometryDetail: { case: "shape", value: { outline: "rounded" } },
        },
        initialPayload: { objectId, body: { case: "text", value: { text: label } } },
      },
    },
  };
}

function moveEdit(command, { object, dx, dy = 0 }) {
  return {
    ...command,
    delta: { dx, dy },
    targets: [{ objectId: object.id, expectedGeometryVersion: BigInt(object.geometryVersion) }],
  };
}

const iiWrites = {
  move: [WhiteboardService.method.moveObjects, moveEdit],
  text: [BoardEditService.method.editObjectContent, textEdit],
  add: [BoardEditService.method.editBoardGeometry, shapeEdit],
};

async function post(runtime, path, body, signal) {
  return runtime.request(path, {
    method: "POST",
    headers: { "content-type": "application/protobuf" },
    body,
    signal,
  });
}

async function timedIiWrite(runtime, input, signal) {
  const { boardId, commandId, work } = input;
  const [method, prepare] = iiWrites[work.kind];
  const path = `/${method.parent.typeName}/${method.name}`;
  const body = toBinary(method.input, create(method.input, prepare({ boardId, commandId }, work)));
  const started = performance.now();
  const response = await post(runtime, path, body, signal);
  const raw = new Uint8Array(await response.arrayBuffer());
  assert.equal(response.status, 200, path);
  const { receipt } = fromBinary(method.output, raw);
  const ms = performance.now() - started;
  assert.equal(receipt?.boardId, boardId);
  assert.equal(receipt.commandId, commandId);
  const { outcome } = receipt;
  assert.equal(
    outcome.case,
    "applied",
    `${path} returned ${outcome.case}: ${outcome.value?.reason ?? ""}`,
  );
  const revision = Number(outcome.value.boardRevision);
  assert.equal(revision, input.revision + 1, "Expected the next committed board revision.");

  return { ms, revision, requestBytes: body.byteLength, responseBytes: raw.byteLength };
}

async function iiVersions(runtime, boardId, signal) {
  const { call } = createIiFixtureProtocol(runtime);
  const versions = [];
  let beforeRevision;
  do {
    signal.throwIfAborted();
    const response = await call(BoardHistoryService.method.listBoardVersions, {
      boardId,
      beforeRevision,
      limit: 50,
    });
    versions.push(...response.versions.map(({ revision }) => Number(revision)));
    beforeRevision = response.nextBeforeRevision;
  } while (beforeRevision !== undefined);

  return versions;
}

export function createRetainedTransport(runtime, signal) {
  return {
    write: (input) => timedIiWrite(runtime, input, signal),
    versions: (boardId) => iiVersions(runtime, boardId, signal),
  };
}
