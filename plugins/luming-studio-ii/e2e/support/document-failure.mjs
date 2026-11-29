import { createRequire } from "node:module";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));
const { fromBinary } = requireServer("@bufbuild/protobuf");
const { BoardEditService } = requireServer(
  "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
);
const { editObjectContent } = BoardEditService.method;

function documentWrite(request, boardId, initial) {
  if (request.method() !== "POST") {
    return false;
  }

  if (initial) {
    const body = request.postDataJSON();

    if (body?.artifactId === boardId && body.operations?.some(({ op }) => op === "document")) {
      return { commandId: body.operationId };
    }

    return undefined;
  }

  const bytes = request.postDataBuffer();
  const input = bytes && fromBinary(editObjectContent.input, bytes);

  return input?.boardId === boardId && input.edit.case === "document"
    ? { commandId: input.commandId }
    : undefined;
}

export async function failNextDocumentSave(page, studio, board) {
  const initial = studio.edition === "initial";
  const path = initial
    ? "/api/tools/artifact_apply"
    : "/" + editObjectContent.parent.typeName + "/" + editObjectContent.name;
  const url = new URL(path, studio.url).href;
  let intercepted = false;

  async function fail(route) {
    if (intercepted || !documentWrite(route.request(), board.id, initial)) {
      await route.fallback();

      return;
    }

    intercepted = true;
    await route.fulfill({
      status: 503,
      ...(initial
        ? { json: { ok: false, error: { code: "UNAVAILABLE", message: "本次文档保存未送达。" } } }
        : {}),
    });
    await page.unroute(url, fail);
  }

  await page.route(url, fail);

  return { intercepted: () => intercepted };
}

export async function holdNextDocumentSave(page, studio, board) {
  const initial = studio.edition === "initial";
  const path = initial
    ? "/api/tools/artifact_apply"
    : "/" + editObjectContent.parent.typeName + "/" + editObjectContent.name;
  const url = new URL(path, studio.url).href;
  const arrived = Promise.withResolvers();
  const canApply = Promise.withResolvers();
  const applied = Promise.withResolvers();
  const canReply = Promise.withResolvers();
  const commands = [];
  let intercepted = false;
  await page.route(url, async (route) => {
    const document = documentWrite(route.request(), board.id, initial);
    if (document) {
      commands.push(document.commandId);
    }
    if (intercepted || !document) {
      await route.fallback();
      return;
    }

    intercepted = true;
    arrived.resolve();
    try {
      await canApply.promise;
      const response = await route.fetch({ timeout: 8000, maxRedirects: 0 });
      if (!response.ok()) {
        throw new Error("The isolated document save returned HTTP " + response.status() + ".");
      }

      const succeeded = initial
        ? (await response.json()).ok === true
        : fromBinary(editObjectContent.output, new Uint8Array(await response.body())).receipt
            ?.outcome.case === "applied";

      if (!succeeded) {
        throw new Error("The first isolated document save was not applied.");
      }

      applied.resolve();
      await canReply.promise;
      await route.fulfill({ response });
    } catch (error) {
      applied.reject(error);
      if (!page.isClosed()) {
        await route.abort();
      }

      throw error;
    }
  });

  return {
    arrived: arrived.promise,
    allowApply: canApply.resolve,
    applied: applied.promise,
    allowReply: canReply.resolve,
    commands: () => [...commands],
  };
}
