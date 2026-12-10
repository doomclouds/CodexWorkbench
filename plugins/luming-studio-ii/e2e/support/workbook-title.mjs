import assert from "node:assert/strict";

export async function holdWorkbookWriteReply(page, studio, operation) {
  assert.ok(["UpdateWorkbook", "ManageWorkbook"].includes(operation));
  const committed = Promise.withResolvers();
  const release = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const url = new URL("/luming.studio.v1.WorkbookService/" + operation, studio.url).href;
  await page.route(
    url,
    async (route) => {
      try {
        assert.equal(route.request().method(), "POST");
        const response = await route.fetch({ timeout: 8_000, maxRedirects: 0 });
        assert.ok(response.ok());
        committed.resolve();
        await release.promise;
        await route.fulfill({ response });
      } catch (error) {
        committed.reject(error);
        await route.abort();
      } finally {
        finished.resolve();
      }
    },
    { times: 1 },
  );

  return {
    committed: committed.promise,
    async release() {
      release.resolve();
      await finished.promise;
    },
  };
}
