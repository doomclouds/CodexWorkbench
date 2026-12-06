import { createRequire } from "node:module";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));
const { fromBinary } = requireServer("@bufbuild/protobuf");
const { BoardEditService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
);
const todoEdit = BoardEditService.method.editObjectContent;

function requestBoard(request) {
  if (request.method() !== "POST") {
    return undefined;
  }

  const { boardId, edit } = fromBinary(todoEdit.input, request.postDataBuffer());
  return edit.case === "todo" ? boardId : undefined;
}

async function committed(response) {
  if (!response.ok()) {
    return false;
  }

  const reply = fromBinary(todoEdit.output, new Uint8Array(await response.body()));
  return reply.receipt?.outcome.case === "applied";
}

export async function controlNextTodoSave(page, studio, { boardId, mode }) {
  if (typeof boardId !== "string" || !boardId || !["reject", "after", "hold"].includes(mode)) {
    throw new TypeError("Select a seeded whiteboard and an approved Todo save mode.");
  }

  const path = "/" + todoEdit.parent.typeName + "/" + todoEdit.name;
  const url = new URL(path, studio.url).href;
  const observed = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const release = Promise.withResolvers();
  let intercepted = false;
  await page.route(url, async (route) => {
    if (intercepted || requestBoard(route.request()) !== boardId) {
      await route.continue();
      return;
    }

    intercepted = true;
    try {
      if (mode === "reject") {
        await route.fulfill({
          status: 400,
          json: { ok: false, error: { code: "INVALID_ARGUMENT", message: "本次任务保存未执行。" } },
        });
        observed.resolve();
        return;
      }
      if (mode === "hold") {
        observed.resolve();
        await release.promise;
      }

      const response = await route.fetch({ timeout: 8_000, maxRedirects: 0 });
      if (!(await committed(response))) {
        throw new Error("The isolated Todo edit was not committed.");
      }

      if (mode === "after") {
        observed.resolve();
        await route.abort();
      } else {
        await route.fulfill({ response });
      }
    } catch (error) {
      observed.reject(error);
      if (!page.isClosed()) {
        await route.abort();
      }

      throw error;
    } finally {
      finished.resolve();
    }
  });

  return { observed: observed.promise, finished: finished.promise, release: release.resolve };
}

export async function observeTodoCheckbox(checkbox) {
  const handle = await checkbox.evaluateHandle((input) => {
    const states = [];
    let frame;
    function sample() {
      const completion = input.checked ? "checked" : "unchecked";
      const state = input.isConnected ? completion : "removed";
      if (states.at(-1)?.state !== state) {
        states.push({ state, timestamp: performance.now() });
      }
    }

    function update() {
      sample();
      frame = requestAnimationFrame(update);
    }

    update();
    return {
      stop() {
        cancelAnimationFrame(frame);
        sample();
        return states;
      },
    };
  });

  return async () => {
    try {
      return await handle.evaluate((probe) => probe.stop());
    } finally {
      await handle.dispose();
    }
  };
}
