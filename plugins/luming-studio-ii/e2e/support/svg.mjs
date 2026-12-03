import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { createIiFixtureProtocol, seedBoards } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));

export async function seedSvgBoard(runtime, title, objects) {
  const [board] = await seedBoards("ii", runtime, [{ title }]);
  const { BoardEditService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
  );
  const { call, outcome } = createIiFixtureProtocol(runtime);

  for (const { id: objectId, label, source, ...geometry } of objects) {
    const response = await call(BoardEditService.method.editBoardGeometry, {
      boardId: board.id,
      commandId: randomUUID(),
      operation: {
        case: "create",
        value: {
          object: { objectId, kind: "svg", label, geometry },
          initialPayload: { objectId, body: { case: "svg", value: { source } } },
        },
      },
    });
    outcome(response, "applied");
  }

  return board;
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
      return {
        backgroundColor,
        statusColor: status && getComputedStyle(status).color,
        ready: Boolean(image?.complete && image.naturalWidth),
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
