import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { createBoardFixtures } from "./board-fixtures.mjs";

const docxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const maxFixturePartBytes = 4 * 1024 * 1024;

export function createDocumentWorkFixtures(runtime) {
  return {
    async seedDocumentBoardSource() {
      const boards = createBoardFixtures(runtime.edition, runtime);
      const regionId = "receiver";
      const board = await boards.seedBasicBoard({
        title: "接收端设计白板",
        objects: [
          {
            kind: "section",
            id: regionId,
            label: "报文校验分区",
            x: 50,
            y: 50,
            width: 380,
            height: 190,
          },
          { kind: "shape", id: "crc", label: "校验报文", x: 110, y: 110, width: 240, height: 80 },
        ],
      });
      const { revision } = await boards.readBoard(board);
      return { kind: "whiteboard", boardId: board.id, regionId, revision: String(revision) };
    },
    seedDocumentWork: (work) =>
      runtime.callTool("document_write", { ...work, action: "create", commandId: randomUUID() }),
    readDocumentContext: (selection) => runtime.callRawTool("artifact_context", selection),
  };
}

export function readDocumentLinkStyle(input) {
  return input.evaluate((field) => {
    const style = getComputedStyle(field);
    const placeholder = getComputedStyle(field, "::placeholder");
    const panel = field.closest('[role="dialog"]').getBoundingClientRect();
    const toolbar = field.closest('[role="toolbar"]').getBoundingClientRect();
    return {
      placeholder: placeholder.color,
      opacity: placeholder.opacity,
      caret: style.caretColor,
      text: style.color,
      shadow: style.boxShadow,
      gap: Math.max(panel.top - toolbar.bottom, toolbar.top - panel.bottom),
    };
  });
}

function localTextPoint(source, offset) {
  const owner = source.ownerDocument;
  const walker = owner.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (remaining <= node.length) {
      const range = owner.createRange();
      range.setStart(node, remaining);
      range.collapse();
      const point = range.getBoundingClientRect();
      const bounds = source.getBoundingClientRect();

      return { x: point.left - bounds.left, y: point.top + point.height / 2 - bounds.top };
    }

    remaining -= node.length;
  }

  throw new RangeError("Document source offset is outside the visible text.");
}

async function sourcePoint(scope, blockId, offset) {
  assert.match(blockId, /^[a-z][a-z\d-]*$/iu);
  const source = scope.locator(`[data-document-block-id="${blockId}"] [data-document-source]`);
  await source.scrollIntoViewIfNeeded();
  const [position, viewport] = await Promise.all([
    source.evaluate(localTextPoint, offset),
    source.boundingBox(),
  ]);
  assert.ok(viewport, "The document source must be visible before selecting text.");
  return { x: viewport.x + position.x, y: viewport.y + position.y };
}

export async function dragDocumentSource(page, scope, startBoundary, endBoundary) {
  const start = await sourcePoint(scope, startBoundary.blockId, startBoundary.offset);
  const end = await sourcePoint(scope, endBoundary.blockId, endBoundary.offset);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  try {
    await page.mouse.move(end.x, end.y, { steps: 12 });
  } finally {
    await page.mouse.up();
  }

  return end;
}

export async function hoverDocumentContextBlock(scope, blockId, text) {
  assert.match(blockId, /^[a-z][a-z\d-]*$/iu);
  const block = scope.locator(`[data-document-block-id="${blockId}"]`);
  await block.getByText(text, { exact: true }).hover();
}

export async function readDocumentContextFeedback(scope, blockId) {
  assert.match(blockId, /^[a-z][a-z\d-]*$/iu);
  const block = scope.locator(`[data-document-block-id="${blockId}"]`);
  return block.evaluate((element) => {
    const hovered = [...element.querySelectorAll(":hover")].at(-1);
    const label = element.querySelector(".document-block__pick-label");
    const { outlineStyle, outlineWidth } = getComputedStyle(element);
    const labelVisible = label?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

    return {
      cursor: getComputedStyle(hovered ?? element).cursor,
      label: labelVisible ? (label.textContent ?? "") : "",
      outlined: outlineStyle !== "none" && parseFloat(outlineWidth) > 0,
      chosen: element.dataset.chosen === "true",
    };
  });
}

export async function writeAndSelectDocumentParagraph(page, text) {
  const editor = page.locator('.bn-editor[contenteditable="true"]');
  await editor.click();
  await page.keyboard.insertText(text);
  const length = Array.from(text).length;
  for (let index = 0; index < length; index += 1) {
    await page.keyboard.press("Shift+ArrowLeft");
  }
}

export async function readDocumentCover(card) {
  return card.evaluate((element) => {
    const cover = element.querySelector(".studio-ui-document-cover");
    const heading = cover?.querySelector('[data-kind="heading"]');
    if (!cover || !heading || !cover.parentElement) {
      throw new Error("Expected a document cover with a heading inside its tile.");
    }

    const frame = (
      element.querySelector(".studio-workbench-cover") ?? cover.parentElement
    ).getBoundingClientRect();
    const paper = cover.getBoundingClientRect();
    const { overflow, color } = getComputedStyle(cover);
    const { textOverflow, whiteSpace } = getComputedStyle(heading);

    return {
      color,
      overflow,
      textOverflow,
      whiteSpace,
      headingClips: heading.scrollWidth > heading.clientWidth,
      fits:
        paper.left > frame.left &&
        paper.right < frame.right &&
        paper.top > frame.top &&
        paper.bottom < frame.bottom,
    };
  });
}

function readDocx(files) {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  assert.ok(files["word/document.xml"] && files["word/_rels/document.xml.rels"]);
  const images = Object.keys(files).filter((name) => name.startsWith("word/media/"));
  return {
    body: decoder.decode(files["word/document.xml"]),
    relationships: decoder.decode(files["word/_rels/document.xml.rels"]),
    images,
  };
}

function readMarkdownZip(files) {
  const names = Object.keys(files);
  const markdown = names.find((name) => name.endsWith(".md"));
  assert.ok(markdown, "The Markdown package should contain a .md file.");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  return { markdown: decoder.decode(files[markdown]), names };
}

export async function readDocumentWorkDownload(download, testInfo, filename) {
  assert.equal(download.suggestedFilename(), filename);
  const isDocx = filename.endsWith(".docx");
  const isMarkdown = filename.endsWith(".md");
  const path = testInfo.outputPath(filename);
  const contentType = isDocx ? docxType : "application/zip";
  await download.saveAs(path);
  await testInfo.attach(filename, {
    path,
    contentType: isMarkdown ? "text/markdown" : contentType,
  });
  const bytes = await readFile(path);
  if (isMarkdown) {
    return { markdown: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  }

  const files = unzipSync(bytes, {
    filter: ({ originalSize }) => originalSize <= maxFixturePartBytes,
  });

  return isDocx ? readDocx(files) : readMarkdownZip(files);
}
