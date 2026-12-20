import { expect, test as base } from "@playwright/test";
import { createBoardFixtures } from "./board-fixtures.mjs";
import { seedBoards } from "./boards.mjs";
import { createDocumentWorkFixtures } from "./document-work.mjs";
import { recordVersionMoves } from "./history-topbar.mjs";
import { createHtmlPageFixtures } from "./html-page.mjs";
import { createWorkbookFixtures } from "./managed-workbook.mjs";
import {
  seedFolderPurge,
  seedFolderRecovery,
  seedProjectLibrary,
  seedSameNameRecycledWorks,
  seedWorkbenchScroll,
} from "./project-library.mjs";
import { launchStudio } from "./runtime.mjs";
import { readPreparedSvgPreviews, seedSvgBoard } from "./svg.mjs";
import { registerTopbarOverlayRuntime } from "./topbar-overlays.mjs";
import { registerWorkbenchLinkRuntime } from "./workbench-link.mjs";
import { registerWorkbenchMcpHost } from "./workbench-mcp-host.mjs";

export {
  readCreateWorkState,
  readPressedWorkKind,
  readWorkKindPalette,
} from "./work-kind-colors.mjs";
export { workbenchLinkProbe } from "./workbench-link.mjs";
export { openWorkbenchMcpHost } from "./workbench-mcp-host.mjs";
export { observeWorkbenchCatalog, trackWorkbenchCard } from "./workbench-live.mjs";
export { observeGuestAccessReads, setRoomConnectionOffline } from "./room-connection.mjs";
export { holdBoardTimerRequest, observeBoardTimerFrames } from "./board-timer-frames.mjs";
export { failNextOlderVersions, readHistoryAuthorPresentation } from "./history-topbar.mjs";
export { downloadBoardExport, failNextBoardExport, readBoardDownload } from "./board-download.mjs";
export { seedTopbarAgentWorkspace, seedTopbarSuggestion } from "./topbar-overlays.mjs";
export { inspectBoardExport } from "./board-export-fidelity.mjs";
export { readPeerCursors, readPlacementPreview } from "./canvas-peer-observation.mjs";
export {
  inspectSvgRightEdge,
  missingSvgPreviews,
  observeSvgPayloadReads,
  readSvgBodies,
  readSvgSourceDialog,
  rejectDetachedSvgDecode,
} from "./svg.mjs";
export { controlNextTextSave } from "./canvas-persistence.mjs";
export { holdObjectPayloads, readObjectLoading } from "./object-payloads.mjs";
export { chooseBoardMedia, mediaDisplaySize, mediaPlaying } from "./media.mjs";
export { inspectCanvasObjectPaint } from "./canvas-object-paint.mjs";
export { htmlPageFrame } from "./html-page.mjs";
export { handbookHtml, protocolHandbook } from "./protocol-handbook.mjs";
export { openOfflineHtml, readWorkbookDownload } from "./work-download.mjs";
export {
  dragDocumentSource,
  hoverDocumentContextBlock,
  readDocumentCover,
  readDocumentContextFeedback,
  readDocumentLinkStyle,
  readDocumentWorkDownload,
  writeAndSelectDocumentParagraph,
} from "./document-work.mjs";
export {
  dragWorkbookCellScrollbar,
  readWorkbookCellScroll,
  wheelWorkbookCell,
} from "./workbook-cell-scroll.mjs";
export { ledgerSheet, ledgerSheetPresentation, ledgerSheets } from "./ledger-workbook.mjs";
export { holdWorkbookWriteReply } from "./workbook-title.mjs";
export { readWorkbookWrapPaint } from "./workbook-wrap.mjs";
export {
  captureChartPickerInterior,
  chooseWorkbookDropdownValue,
  clickLedgerCell,
  clickWorkbookOptionTrailingEdge,
  copyWorkbookSelection,
  dragLedgerCells,
  hoverLedgerCell,
  hoverSelectedWorkbookCell,
  dragWorkbookChart,
  filterWorkbookColumn,
  findWorkbookCell,
  frozenWorkbookRule,
  openLedgerContextMenu,
  openWorkbookContextMenu,
  openWorkbookFirstColumnEditor,
  openWorkbookCellEditor,
  openWorkbookDropdown,
  openWorkbookDropdownByKey,
  pasteWorkbookMatrix,
  pressFormulaOnRefocus,
  prepareWorkbookContextClipboard,
  readChartPickerOverlap,
  readWorkbookControlPaint,
  readWorkbookInlineEditor,
  readWorkbookContextFocus,
  readWorkbookContextFeedback,
  readWorkbookContextPlacement,
  readWorkbookChartLayout,
  readSelectedCellWidth,
  readWorkbookChartPaths,
  readWorkbookStatisticLayout,
  readWorkbookViewport,
  restWorkbookPointer,
  sampleWorkbookDropdownGlyph,
  sampleWorkbookToolbarGlyph,
  wheelWorkbookGrid,
  workbookBorderControls,
  openWorkbookSizeMenu,
  workbookColorFilterControls,
  workbookCustomFormatControls,
  workbookFindControls,
  workbookValidationDialog,
  widenSelectedCellColumn,
} from "./workbook-grid.mjs";
export { chooseDocumentImage, readDocumentDownload } from "./document-download.mjs";
export { failNextDocumentSave, holdNextDocumentSave } from "./document-failure.mjs";
export { holdDocumentEditorChunk, readDocumentPaper } from "./document-editor.mjs";
export { controlNextTodoSave, observeTodoCheckbox } from "./todo-save.mjs";
export { readTodoPresentation, readTodoSavePaint } from "./todo-presentation.mjs";
export {
  holdNextObjectContentRefresh as holdNextInlineTextRefresh,
  holdNextObjectContentRefresh as holdNextTodoRefresh,
  holdNextInlineTextWrite,
} from "./inline-text-refresh.mjs";
export {
  observeTagFolderRendering,
  observeTagRefreshRequests,
  readTagChipColor,
  workTitleFits,
} from "./project-library.mjs";

export {
  chooseArchive,
  failNextArchiveImport,
  holdNextArchiveImport,
  imageLoaded,
} from "./archives.mjs";

export const test = base.extend({
  async studio({}, use, testInfo) {
    const edition = testInfo.project.name;
    const workbenchTitle = "Luming Studio II";
    const spec = testInfo.file.replaceAll("\\", "/");
    const runtime = await launchStudio(edition, {
      agentSuggestions: spec.endsWith("/whiteboard-topbar/overlays.spec.mjs"),
      managed:
        /\/workbench\/(?:document-work|kind-colors|workbook(?:-title|-wrap|-cell-scroll|-context|-history|-html-export)?|html-context)\.spec\.mjs$/u.test(
          spec,
        ),
    });

    try {
      const studio = registerWorkbenchLinkRuntime(
        {
          edition: runtime.edition,
          url: runtime.url,
          workbenchTitle,
          workbenchBackLabel: "返回 " + workbenchTitle,
          ...createBoardFixtures(edition, runtime),
          ...createDocumentWorkFixtures(runtime),
          ...createHtmlPageFixtures(runtime),
          ...createWorkbookFixtures(runtime),
          seedBoards: (descriptors) => seedBoards(edition, runtime, descriptors),
          seedProjectLibrary: (options) => seedProjectLibrary(runtime, options),
          seedWorkbenchScroll: (directoryCount) => seedWorkbenchScroll(runtime, directoryCount),
          seedFolderRecovery: () => seedFolderRecovery(runtime),
          seedFolderPurge: () => seedFolderPurge(runtime),
          seedSameNameRecycledWorks: (title) => seedSameNameRecycledWorks(runtime, title),
          seedSvgBoard: (title, objects) => seedSvgBoard(runtime, title, objects),
          readPreparedSvgPreviews: (board, ids, edge) =>
            readPreparedSvgPreviews(runtime, board, ids, edge),
          seedVersionMoves: (board, count) => recordVersionMoves(runtime, edition, board, count),
          restart: () => runtime.restart(),
          moveFixtureChildFolderToRoot: (parentName, childName) =>
            runtime.moveFixtureChildFolderToRoot(parentName, childName),
        },
        runtime,
      );
      await use(registerTopbarOverlayRuntime(registerWorkbenchMcpHost(studio, runtime), runtime));
    } finally {
      await runtime.close();
    }
  },
});

export { expect };

function requireCheckpoint(name) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(name)) {
    throw new Error("Evidence checkpoints must have a stable lowercase name.");
  }
}

export async function screenshot(page, testInfo, scene) {
  requireCheckpoint(scene);
  const body = await page.screenshot({ animations: "disabled", caret: "hide", scale: "css" });
  await testInfo.attach("scene-" + scene, { contentType: "image/png", body });
  return body;
}

export async function observe(testInfo, checkpoint, value) {
  requireCheckpoint(checkpoint);
  await testInfo.attach("parity-" + checkpoint, {
    contentType: "application/json",
    body: JSON.stringify(value),
  });
}

export function focused(locator) {
  return locator.evaluate((element) => element.ownerDocument.activeElement === element);
}

function catalogUrl(studio, method) {
  const path = "/luming.studio.v1.BoardCatalogService/" + method;

  return new URL(path, studio.url).href;
}

export async function failNextRecycleBinRead(page, studio) {
  await page.route(catalogUrl(studio, "ListWorks"), (route) => route.abort(), {
    times: 1,
  });
}

export async function failNextWorkbenchRead(page, studio) {
  await page.route(
    catalogUrl(studio, "ListWorks"),
    (route) =>
      route.fulfill({
        status: 500,
        json: { ok: false, error: { code: "INTERNAL", message: "目录读取失败。" } },
      }),
    { times: 1 },
  );
}

export async function failNextFolderMove(page, studio) {
  await page.route(catalogUrl(studio, "MoveBoardToFolder"), (route) => route.abort(), {
    times: 1,
  });
}

export async function failNextTagWrite(page, studio) {
  await page.route(catalogUrl(studio, "ManagePurpose"), (route) => route.abort(), {
    times: 1,
  });
}

export async function deferTagFolderReads(page, studio) {
  const address = catalogUrl(studio, "ListFolder");
  const gate = Promise.withResolvers();
  const pending = [];
  const finish = (route) => {
    const resumed = gate.promise.then(() => route.continue());
    pending.push(resumed);

    return resumed;
  };
  await page.route(address, finish);

  return {
    count: () => pending.length,
    async release() {
      gate.resolve();
      await Promise.all(pending);
      await page.unroute(address, finish);
    },
  };
}

export async function interceptNextBoardCreation(page, studio, mode) {
  if (mode !== "hold-reply" && mode !== "reject") {
    throw new TypeError("Unsupported test mode for new board requests.");
  }

  const path = "/luming.studio.v1.BoardCatalogService/CreateBoard";
  const received = Promise.withResolvers();
  const release = Promise.withResolvers();
  const finished = Promise.withResolvers();
  await page.route(
    new URL(path, studio.url).href,
    async (route) => {
      const request = route.request();
      if (request.method() !== "POST") {
        await route.continue();
        received.reject(new Error("Expected the next board request to create a whiteboard."));
        finished.resolve();
        return;
      }
      if (mode === "reject") {
        await route.abort();
        received.resolve();
        finished.resolve();
        return;
      }

      try {
        const response = await route.fetch({ timeout: 8_000, maxRedirects: 0 });
        expect(response.ok()).toBe(true);
        received.resolve();
        await release.promise;
        await route.fulfill({ response });
      } catch (error) {
        received.reject(error);
        await route.abort().catch((abortError) => {
          throw new AggregateError([error, abortError], "The intercepted board request failed.");
        });

        throw error;
      } finally {
        finished.resolve();
      }
    },
    { times: 1 },
  );

  return { received: received.promise, release: release.resolve, finished: finished.promise };
}

export { readCardCover, readControlPresentation } from "./card-presentation.mjs";
export { controlNextThumbnail } from "./thumbnails.mjs";
export { readCanvas } from "./canvas-presentation.mjs";
export { readZoomDetails } from "./zoom-presentation.mjs";
export { readViewingInk } from "./reading-ink.mjs";
export {
  controlNextCanvasSave,
  enableCanvasClipboard,
  holdNextCanvasMove,
} from "./canvas-persistence.mjs";
