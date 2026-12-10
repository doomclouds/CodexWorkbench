import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { fixturePng } from "./board-fixture-assets.mjs";
import { createIiFixtureProtocol } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));

async function uploadHtmlFixtureImage(runtime) {
  const { BoardCatalogService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/catalog/service",
  );
  const { BoardEditService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/whiteboard/edits",
  );
  const { call, outcome } = createIiFixtureProtocol(runtime);
  const { boardId } = outcome(
    await call(BoardCatalogService.method.createBoard, {
      commandId: randomUUID(),
      title: "协议手册图片素材",
    }),
    "created",
  );
  const objectId = "protocol-handbook-image";
  const added = await call(BoardEditService.method.editBoardGeometry, {
    boardId,
    commandId: randomUUID(),
    operation: {
      case: "create",
      value: {
        object: { objectId, kind: "document", geometry: { x: 0, y: 0, width: 320, height: 240 } },
        initialPayload: {
          body: { case: "document", value: { title: "示例", schemaVersion: 1, blocks: [] } },
        },
      },
    },
  });
  outcome(added, "applied");

  const uploaded = await call(BoardEditService.method.uploadBoardDocumentImage, {
    boardId,
    objectId,
    commandId: randomUUID(),
    content: fixturePng(),
  });
  assert.match(uploaded.assetUrl, /^\/studio-archive-assets\//u);
  return uploaded.assetUrl;
}

export function createHtmlPageFixtures(runtime) {
  const { HtmlPageService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/html-pages/service",
  );
  const { createHtmlPage, saveHtmlPage: savePageSource } = HtmlPageService.method;
  const { call } = createIiFixtureProtocol(runtime);

  return {
    uploadHtmlFixtureImage: () => uploadHtmlFixtureImage(runtime),
    async seedHtmlPage({ title, source, noteTexts = [] }) {
      const { page } = await call(createHtmlPage, { commandId: randomUUID(), title, source });
      assert.ok(page?.entry?.pageId);
      assert.notEqual(page.revision, undefined);
      assert.equal(page.source, source);
      for (const text of noteTexts) {
        await call(HtmlPageService.method.createHtmlPageNote, {
          pageId: page.entry.pageId,
          revision: page.revision,
          commandId: randomUUID(),
          text,
          viewportWidth: 1280,
          viewportHeight: 800,
          x: 0.5,
          y: 0.5,
        });
      }
      return { id: page.entry.pageId, revision: page.revision };
    },
    async readHtmlPageNotes({ id: pageId }) {
      const { notes } = await call(HtmlPageService.method.listHtmlPageNotes, { pageId });
      return notes;
    },
    async saveHtmlPage({ id: pageId, revision: expectedRevision }, source) {
      const { page } = await call(savePageSource, {
        pageId,
        expectedRevision,
        source,
        commandId: randomUUID(),
      });
      assert.equal(page?.entry?.pageId, pageId);
      assert.ok(page.revision > expectedRevision);
      assert.equal(page.source, source);
    },
  };
}

export function htmlPageFrame(page) {
  return page
    .frameLocator('iframe[title="HTML 页面预览"]')
    .frameLocator('iframe[title="HTML 页面内容"]');
}
