import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { createIiFixtureProtocol } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));

export function createHtmlPageFixtures(runtime) {
  const { HtmlPageService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/html-pages/service",
  );
  const { createHtmlPage, saveHtmlPage: savePageSource } = HtmlPageService.method;
  const { call } = createIiFixtureProtocol(runtime);

  return {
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
