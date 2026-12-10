import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { inspectImage } from "./board-export-fidelity.mjs";
import { createIiFixtureProtocol, seedBoards } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));
const { WhiteboardService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/service",
);
const { getBoardScene, getObjectPayloads, getSvgPreviews } = WhiteboardService.method;

function rpcUrl(studio, method) {
  return new URL("/" + method.parent.typeName + "/" + method.name, studio.url).href;
}

export async function readPreparedSvgPreviews(runtime, board, ids, edge) {
  const { call } = createIiFixtureProtocol(runtime);
  const { scene } = await call(getBoardScene, { boardId: board.id });
  const targets = scene.objects
    .filter(({ objectId }) => ids.includes(objectId))
    .map(({ objectId, payloadVersion }) => ({ objectId, payloadVersion, edge }));
  const { previews } = await call(getSvgPreviews, { boardId: board.id, targets });

  return previews.length;
}

export async function missingSvgPreviews(page, studio) {
  const { create, fromBinary, toBinary } = requireServer("@bufbuild/protobuf");
  await page.route(rpcUrl(studio, getSvgPreviews), (route) => {
    const input = fromBinary(getSvgPreviews.input, route.request().postDataBuffer());
    const response = create(getSvgPreviews.output, {
      boardId: input.boardId,
      processedCount: input.targets.length,
    });

    return route.fulfill({
      contentType: "application/protobuf",
      body: Buffer.from(toBinary(getSvgPreviews.output, response)),
    });
  });
}

export function rejectDetachedSvgDecode(page) {
  return page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (!this.isConnected && this.src.startsWith("data:image/svg+xml")) {
        return Promise.reject(
          new DOMException("Detached SVG could not be decoded.", "EncodingError"),
        );
      }

      return decode.call(this);
    };
  });
}

export function observeSvgPayloadReads(page, studio) {
  const { fromBinary } = requireServer("@bufbuild/protobuf");
  const url = rpcUrl(studio, getObjectPayloads);
  const ids = [];
  page.on("request", (request) => {
    const body = request.url() === url && request.postDataBuffer();
    if (body) {
      ids.push(...fromBinary(getObjectPayloads.input, body).objectIds);
    }
  });

  return () => ids;
}

export async function seedSvgBoard(runtime, title, objects) {
  const [board] = await seedBoards("ii", runtime, [{ title }]);
  await appendSvgObjects(runtime, board, objects);

  return board;
}

export async function appendSvgObjects(runtime, board, objects) {
  const { BoardEditService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
  );
  const { call, outcome } = createIiFixtureProtocol(runtime);

  for (const { id: objectId, label, source, parentId, locked, ...geometry } of objects) {
    const response = await call(BoardEditService.method.editBoardGeometry, {
      boardId: board.id,
      commandId: randomUUID(),
      operation: {
        case: "create",
        value: {
          object: { objectId, kind: "svg", label, geometry, parentId },
          initialPayload: { objectId, body: { case: "svg", value: { source } } },
        },
      },
    });
    const applied = outcome(response, "applied");
    if (locked) {
      const { geometryVersion } = applied.changedObjects.find(
        (entry) => entry.objectId === objectId,
      );
      const response = await call(BoardEditService.method.editBoardGeometry, {
        boardId: board.id,
        commandId: randomUUID(),
        operation: {
          case: "changeLock",
          value: {
            targets: [{ objectId, expectedGeometryVersion: geometryVersion }],
            locked: true,
          },
        },
      });
      outcome(response, "applied");
    }
  }
}

export function readSvgSourceDialog(dialog) {
  return dialog.evaluate((element) => {
    const captions = [...element.querySelectorAll("h2, label")];
    const visibleTitleCount = captions.filter((caption) => {
      const { width, height } = caption.getBoundingClientRect();
      return caption.textContent === "SVG 源码" && width > 1 && height > 1;
    }).length;

    return { visibleTitleCount, placeholder: element.querySelector("textarea")?.placeholder };
  });
}

export function readSvgBodies(page) {
  return page.locator("[data-canvas-root]").evaluate((canvas) =>
    [...canvas.querySelectorAll(".studio-ui-svg-object")].map((body) => {
      const { backgroundColor } = getComputedStyle(body);
      const image = body.querySelector("img");
      const status = body.querySelector(".studio-ui-status-text");
      const box = body.getBoundingClientRect();
      const imageBox = image?.getBoundingClientRect();
      const src = image?.getAttribute("src") ?? "";
      let format = src.startsWith("data:image/svg+xml") ? "svg" : null;
      if (/^(?:blob:|data:image\/png)/u.test(src)) {
        format = "preview";
      }
      return {
        backgroundColor,
        viewportOverflow: getComputedStyle(body.parentElement).overflow,
        statusColor: status && getComputedStyle(status).color,
        ready: Boolean(image?.complete && image.naturalWidth),
        format,
        fits: Boolean(
          imageBox &&
          imageBox.top >= box.top - 0.5 &&
          imageBox.left >= box.left - 0.5 &&
          imageBox.bottom <= box.bottom + 0.5 &&
          imageBox.right <= box.right + 0.5,
        ),
        bodyHeight: box.height,
        imageHeight: imageBox?.height,
      };
    }),
  );
}

export async function inspectSvgRightEdge(page, id, color) {
  const clip = await page.locator("[data-canvas-root]").evaluate((canvas, id) => {
    const object = [...canvas.querySelectorAll("[data-canvas-object]")].find(
      (element) => element.getAttribute("data-canvas-object") === id,
    );
    const body = object?.querySelector(".studio-ui-svg-object");
    const viewport = body?.parentElement;
    if (!body || !viewport) {
      return;
    }

    const paper = body.getBoundingClientRect();
    const frame = viewport.getBoundingClientRect();
    const visible = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.ceil(paper.right), Math.ceil(visible.left));
    const y = Math.max(0, Math.ceil(paper.top), Math.ceil(frame.top), Math.ceil(visible.top));
    const width = Math.floor(Math.min(frame.right, visible.right, innerWidth)) - x;
    const height =
      Math.floor(Math.min(paper.bottom, frame.bottom, visible.bottom, innerHeight)) - y;

    return { x, y, width, height };
  }, id);
  assert.ok(clip && clip.width > 0 && clip.height > 0, "Expected a visible SVG right edge.");
  const pixels = await page.screenshot({ clip, scale: "css" });
  return { clip, ...(await inspectImage(page, pixels, "image/png", { seam: color })) };
}
