import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { createIiFixtureProtocol } from "./boards.mjs";

const requireServer = createRequire(new URL("../../apps/server/package.json", import.meta.url));

export function workTitleFits(heading, { singleLine = false } = {}) {
  return heading.evaluate((element, singleLine) => {
    const fits = element.scrollWidth <= element.clientWidth;
    if (!fits || !singleLine) {
      return fits;
    }

    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length === 1;
  }, singleLine);
}

export function readTagChipColor(chip) {
  return chip.evaluate((element) => {
    const dot = element.querySelector(".studio-workbench-tag-dot");
    return dot && element.ownerDocument.defaultView.getComputedStyle(dot).backgroundColor;
  });
}

export function observeTagRefreshRequests(page, studio) {
  const { fromBinary } = requireServer("@bufbuild/protobuf");
  const { BoardCatalogService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/catalog/service",
  );
  const methods = ["ManagePurpose", "ListWorks", "ListFolder", "ResolveProject"];
  const requests = Object.fromEntries(methods.map((method) => [method, 0]));
  const folderReads = new Map();
  const urls = new Map(
    methods.map((method) => [
      new URL("/luming.studio.v1.BoardCatalogService/" + method, studio.url).href,
      method,
    ]),
  );
  const record = (request) => {
    const method = urls.get(request.url());
    if (method) {
      requests[method] += 1;
    }
    if (method === "ListFolder") {
      const { folderId } = fromBinary(
        BoardCatalogService.method.listFolder.input,
        request.postDataBuffer() ?? new Uint8Array(),
      );
      folderReads.set(folderId, (folderReads.get(folderId) ?? 0) + 1);
    }
  };
  page.on("request", record);

  return async () => {
    await delay(3_200);
    page.off("request", record);
    return { requests, folderReads: [...folderReads.values()].sort((left, right) => left - right) };
  };
}

export async function observeTagFolderRendering(page, { workTitle, childFolder }) {
  const handle = await page.evaluateHandle(
    ({ workTitle, childFolder }) => {
      const samples = new Map();
      const visible = (element) =>
        element.checkVisibility({ opacityProperty: true, visibilityProperty: true });

      function sample() {
        const library = document.querySelector('[aria-label="全部作品"]');
        const controls = [
          ...document.querySelectorAll('button[aria-label], [role="dialog"][aria-label]'),
        ];
        const available = (label) =>
          controls.some((node) => node.getAttribute("aria-label") === label && visible(node));
        const loading = [...(library?.querySelectorAll('[role="status"]') ?? [])].flatMap(
          (node) => {
            const message = node.textContent.trim();
            if (message !== "正在读取文件夹" || !visible(node)) {
              return [];
            }

            const area = node.closest('[aria-label="当前文件夹"]')
              ? "当前文件夹卡片"
              : "作品库目录";

            return [{ area, message }];
          },
        );
        const state = {
          work: available("打开 HTML 页面：" + workTitle),
          child: available("打开文件夹：" + childFolder),
          editor: available("编辑标签"),
          loading,
        };
        samples.set(JSON.stringify(state), state);
      }

      const observer = new MutationObserver(sample);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
      sample();

      return {
        read() {
          sample();
          return [...samples.values()];
        },
        stop() {
          observer.disconnect();
          return this.read();
        },
      };
    },
    { workTitle, childFolder },
  );

  return {
    async read() {
      return handle.evaluate((probe) => probe.read());
    },
    async stop() {
      try {
        return await handle.evaluate((probe) => probe.stop());
      } finally {
        await handle.dispose();
      }
    },
  };
}

function libraryFixture(runtime) {
  const { BoardCatalogService, BoardLifecycleAction } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/catalog/service",
  );
  const { HtmlPageService } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/html-pages/service",
  );
  const { call, outcome } = createIiFixtureProtocol(runtime);
  const catalog = BoardCatalogService.method;

  async function html(title, options, content) {
    const result = await call(HtmlPageService.method.createHtmlPage, {
      title,
      commandId: randomUUID(),
      source: "<!doctype html><html lang='zh'><h1>" + content + "</h1></html>",
      ...options,
    });
    assert.ok(result.page?.entry?.pageId);
    return result.page.entry;
  }

  async function board(title, options) {
    return outcome(
      await call(catalog.createBoard, { commandId: randomUUID(), title, ...options }),
      "created",
    );
  }

  async function folder(name, options) {
    const reply = await call(catalog.createFolder, { folderId: randomUUID(), name, ...options });
    assert.ok(reply.folder?.folderId);
    return reply.folder.folderId;
  }

  return { board, call, catalog, folder, html, outcome, BoardLifecycleAction, HtmlPageService };
}

export async function seedProjectLibrary(runtime, { unassigned = false, name = "商户端" } = {}) {
  const { board, call, catalog, folder, html, outcome, BoardLifecycleAction } =
    libraryFixture(runtime);

  const hostRef = { hostId: "local", projectId: randomUUID(), label: name };
  const merchantPage = await html("结算页", { hostRef, purposeNames: ["设计原型"] }, "商户结算");
  const { project } = await call(catalog.resolveProject, { hostRef });
  assert.ok(project?.projectId);
  const scope = { projectId: project.projectId };
  await html(
    "结算页",
    {
      hostRef: { ...hostRef, projectId: randomUUID(), label: "运营端" },
      purposeNames: ["设计原型"],
    },
    "运营人员结算",
  );
  const records = await folder("走查记录", scope);
  const firstRound = await folder("第一轮", { ...scope, parentFolderId: records });
  const sketch = await board("结算页草图", {
    ...scope,
    folderId: firstRound,
    purposeNames: ["设计原型", "需求梳理"],
  });
  await board("付款需求", { ...scope, purposeNames: ["需求梳理"] });
  await html("交付清单", { ...scope, folderId: records }, "交付清单");
  const previous = await board("已单独回收", { ...scope, folderId: firstRound });
  outcome(
    await call(catalog.manageBoard, {
      commandId: randomUUID(),
      boardId: previous.boardId,
      expectedEntryVersion: previous.entryVersion,
      operation: { case: "lifecycle", value: BoardLifecycleAction.TRASH },
    }),
    "changed",
  );

  if (unassigned) {
    await board("结算页未分组白板", {});
    await html("结算页未分组原型", {}, "未分组结算");
  }

  return { pageId: merchantPage.pageId, sketchId: sketch.boardId };
}

export async function seedWorkbenchScroll(runtime, directoryCount) {
  const { board, call, catalog, folder } = libraryFixture(runtime);
  const projectName = "滚动验收项目";
  const hostRef = { hostId: "local", projectId: randomUUID(), label: projectName };
  await board("滚动验收白板 01", { hostRef });
  const { project } = await call(catalog.resolveProject, { hostRef });
  assert.ok(project?.projectId);

  for (let index = 2; index <= 24; index += 1) {
    const title = "滚动验收白板 " + String(index).padStart(2, "0");
    await board(title, { projectId: project.projectId });
  }

  for (let index = 1; index <= directoryCount; index += 1) {
    await folder("资料目录 " + String(index).padStart(2, "0"), {});
  }

  return projectName;
}

export async function seedSameNameRecycledWorks(runtime, title) {
  const { board, call, catalog, outcome, BoardLifecycleAction } = libraryFixture(runtime);
  const { BoardSortOrder } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/catalog/service",
  );
  const projects = ["商户端", "运营端"];
  for (const label of projects) {
    const entry = await board(title, {
      hostRef: { hostId: "local", projectId: randomUUID(), label },
    });
    outcome(
      await call(catalog.manageBoard, {
        commandId: randomUUID(),
        boardId: entry.boardId,
        expectedEntryVersion: entry.entryVersion,
        operation: { case: "lifecycle", value: BoardLifecycleAction.TRASH },
      }),
      "changed",
    );
  }

  const { items } = await call(catalog.listWorks, {
    query: title,
    order: BoardSortOrder.RECENT,
    pageSize: projects.length,
    trashed: true,
  });
  assert.equal(items.length, projects.length);
  return items.map(({ item, trashedAtMillis }) => {
    assert.equal(item.case, "board");
    assert.ok(projects.includes(item.value.projectName));
    assert.notEqual(trashedAtMillis, undefined);
    return {
      project: item.value.projectName,
      trashedAt: new Date(Number(trashedAtMillis)).toISOString(),
    };
  });
}

export async function seedFolderRecovery(runtime) {
  const { board, call, catalog, folder, html, outcome, BoardLifecycleAction, HtmlPageService } =
    libraryFixture(runtime);
  const { HtmlPageLifecycleAction } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/html-pages/service",
  );
  const scopes = [];
  for (const label of ["商户端", "运营端"]) {
    const hostRef = { hostId: "local", projectId: randomUUID(), label };
    await board(label + "主页", { hostRef });
    const { project } = await call(catalog.resolveProject, { hostRef });
    assert.ok(project?.projectId);
    const scope = { projectId: project.projectId };
    const root = await folder(label + "归档", scope);
    const batch = await folder("发布记录", { ...scope, parentFolderId: root });
    await board(label + "归档作品", { ...scope, folderId: batch });
    scopes.push(scope);
  }

  const [merchant] = scopes;
  const holding = await folder("单独回收验证", merchant);
  const savedBoard = await board("已单独回收的白板", { ...merchant, folderId: holding });
  const savedHtml = await html("已单独回收的 HTML", { ...merchant, folderId: holding }, "回收样本");
  outcome(
    await call(catalog.manageBoard, {
      commandId: randomUUID(),
      boardId: savedBoard.boardId,
      expectedEntryVersion: savedBoard.entryVersion,
      operation: { case: "lifecycle", value: BoardLifecycleAction.TRASH },
    }),
    "changed",
  );
  const { entry } = await call(HtmlPageService.method.manageHtmlPage, {
    commandId: randomUUID(),
    pageId: savedHtml.pageId,
    expectedEntryVersion: savedHtml.entryVersion,
    operation: { case: "lifecycle", value: HtmlPageLifecycleAction.TRASH },
  });
  assert.equal(entry?.pageId, savedHtml.pageId);

  await folder("商户端", {});
  const sameName = await folder("两层同名目录", {});
  const child = await folder("两层同名目录", { parentFolderId: sameName });
  await board("同名文件夹的作品", { folderId: child });
  const siblings = await folder("并列同名验证", merchant);
  await folder("同名兄弟目录", { ...merchant, parentFolderId: siblings });
  await folder("同名兄弟目录", { ...merchant, parentFolderId: siblings });
}

export async function seedFolderPurge(runtime) {
  const { board, call, catalog, folder, html, outcome, BoardLifecycleAction, HtmlPageService } =
    libraryFixture(runtime);
  const { HtmlPageLifecycleAction } = requireServer(
    "@codexworkbench/luming-studio-ii-contracts/html-pages/service",
  );
  const hostRef = { hostId: "local", projectId: randomUUID(), label: "产品交付" };
  await board("产品交付主页", { hostRef });
  const { project } = await call(catalog.resolveProject, { hostRef });
  assert.ok(project?.projectId);
  const scope = { projectId: project.projectId };
  const archive = await folder("版本归档", scope);
  const archived = { ...scope, parentFolderId: archive };
  const recursive = await folder("发布材料", archived);
  const design = await folder("原型文档", { ...scope, parentFolderId: recursive });
  const review = await folder("复核资料", { ...scope, parentFolderId: design });
  const removedRoot = await board("发布走查白板", { ...scope, folderId: recursive });
  const removed = await board("设计对照白板", { ...scope, folderId: design });
  const removedHtml = await html("交付说明 HTML", { ...scope, folderId: review }, "交付说明");
  const independent = await board("已单独回收的备忘", { ...scope, folderId: review });
  outcome(
    await call(catalog.manageBoard, {
      commandId: randomUUID(),
      boardId: independent.boardId,
      expectedEntryVersion: independent.entryVersion,
      operation: { case: "lifecycle", value: BoardLifecycleAction.TRASH },
    }),
    "changed",
  );
  const independentHtml = await html("单独回收的变更清单", scope, "变更清单");
  const { entry } = await call(HtmlPageService.method.manageHtmlPage, {
    commandId: randomUUID(),
    pageId: independentHtml.pageId,
    expectedEntryVersion: independentHtml.entryVersion,
    operation: { case: "lifecycle", value: HtmlPageLifecycleAction.TRASH },
  });
  assert.equal(entry?.pageId, independentHtml.pageId);

  const dissolved = await folder("已移交的资料", archived);
  const retainedFolder = await folder("保留的目录", { ...scope, parentFolderId: dissolved });
  await board("上移保留的白板", { ...scope, folderId: dissolved });
  await html("持续使用的 HTML", { ...scope, folderId: retainedFolder }, "持续使用");
  await folder("空文件夹", archived);

  const address = (parameter, id) => {
    const url = new URL(runtime.url);
    url.searchParams.set(parameter, id);
    return { url: url.href };
  };

  return {
    removedRoot: address("board", removedRoot.boardId),
    removed: address("board", removed.boardId),
    removedHtml: address("page", removedHtml.pageId),
  };
}
