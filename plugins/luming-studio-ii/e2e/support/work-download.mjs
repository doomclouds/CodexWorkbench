import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";

const maxXmlBytes = 4 * 1024 * 1024;
const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function keepDownload(download, testInfo, filename, contentType) {
  assert.equal(download.suggestedFilename(), filename);
  const path = testInfo.outputPath(filename);
  await download.saveAs(path);
  await testInfo.attach(filename, { path, contentType });
  return path;
}

function readWorkbookXml(files) {
  function read(name) {
    const source = files[name];
    if (!source) {
      throw new Error("Missing workbook part " + name);
    }

    const doc = new DOMParser().parseFromString(source, "application/xml");
    if (doc.querySelector("parsererror")) {
      throw new Error("Invalid workbook part " + name);
    }

    return doc;
  }

  const sheets = [...read("xl/workbook.xml").getElementsByTagName("sheet")];
  function pathsFor(name) {
    const slash = name.lastIndexOf("/") + 1;
    const local = name.slice(0, slash) + "_rels/" + name.slice(slash) + ".rels";
    if (!files[local]) {
      return new Map();
    }

    return new Map(
      [...read(local).getElementsByTagNameNS("*", "Relationship")].map((rel) => [
        rel.getAttribute("Id"),
        new URL(rel.getAttribute("Target"), "file:///" + name).pathname.slice(1),
      ]),
    );
  }

  function relationshipId(node) {
    return node.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "id",
    );
  }

  const paths = pathsFor("xl/workbook.xml");
  const sharedStrings = files["xl/sharedStrings.xml"]
    ? [...read("xl/sharedStrings.xml").getElementsByTagName("si")].map((item) => item.textContent)
    : [];
  const styles = files["xl/styles.xml"] ? read("xl/styles.xml") : undefined;
  const formats = new Map(
    [...(styles?.getElementsByTagName("numFmt") ?? [])].map((format) => [
      format.getAttribute("numFmtId"),
      format.getAttribute("formatCode"),
    ]),
  );
  const cellFormats = styles?.getElementsByTagName("cellXfs")[0]?.children;

  function format(cell) {
    const index = Number(cell.getAttribute("s") ?? 0);
    const id = cellFormats?.[index]?.getAttribute("numFmtId");
    return formats.get(id);
  }

  function value(cell) {
    const type = cell.getAttribute("t");
    if (type === "inlineStr") {
      return cell.getElementsByTagName("is")[0]?.textContent ?? "";
    }

    const scalar = cell.getElementsByTagName("v")[0]?.textContent;
    switch (type) {
      case "s":
        return sharedStrings[Number(scalar)];
      case "b":
        return scalar === "1";
      case "str":
        return scalar;
      default:
        return scalar === undefined ? null : Number(scalar);
    }
  }

  return sheets.map((sheet) => {
    const sheetPath = paths.get(relationshipId(sheet));
    const doc = read(sheetPath);
    const pane = doc.getElementsByTagName("pane")[0];
    const cells = [...doc.getElementsByTagName("c")];
    const drawings = [...doc.getElementsByTagNameNS("*", "drawing")];
    const chartParts = drawings.flatMap((drawing) => {
      const drawingPath = pathsFor(sheetPath).get(relationshipId(drawing));
      const drawingRels = pathsFor(drawingPath);
      const part = read(drawingPath);
      return [...part.documentElement.children].flatMap((anchor) => {
        const chart = anchor.getElementsByTagNameNS("*", "chart")[0];
        const from = anchor.getElementsByTagNameNS("*", "from")[0];
        if (!chart || !from) {
          return [];
        }

        return [
          {
            path: drawingRels.get(relationshipId(chart)),
            row: Number(from.getElementsByTagNameNS("*", "row")[0]?.textContent),
            column: Number(from.getElementsByTagNameNS("*", "col")[0]?.textContent),
          },
        ];
      });
    });

    return {
      name: sheet.getAttribute("name"),
      rowCount: doc.getElementsByTagName("row").length,
      formulas: doc.getElementsByTagName("f").length,
      frozenRows: Number(pane?.getAttribute("ySplit") ?? 0),
      cells: Object.fromEntries(cells.map((cell) => [cell.getAttribute("r"), value(cell)])),
      formulaCells: Object.fromEntries(
        cells
          .filter((cell) => cell.getElementsByTagName("f").length)
          .map((cell) => [cell.getAttribute("r"), cell.getElementsByTagName("f")[0].textContent]),
      ),
      numberFormats: Object.fromEntries(
        cells.filter((cell) => format(cell)).map((cell) => [cell.getAttribute("r"), format(cell)]),
      ),
      validations: [...doc.getElementsByTagName("dataValidation")].map((rule) => ({
        range: rule.getAttribute("sqref"),
        type: rule.getAttribute("type"),
        source: rule.getElementsByTagName("formula1")[0]?.textContent,
      })),
      drawing: drawings.length > 0,
      chartParts: chartParts.map(({ path, row, column }) => ({
        ...inspectChart(read(path)),
        anchor: { row, column },
      })),
    };
  });

  function inspectChart(doc) {
    return {
      columnOrBar: doc.getElementsByTagNameNS("*", "barDir")[0]?.getAttribute("val"),
      line: doc.getElementsByTagNameNS("*", "lineChart").length > 0,
      pie: doc.getElementsByTagNameNS("*", "pieChart").length > 0,
      titles: [...doc.getElementsByTagNameNS("*", "title")].map((entry) =>
        [...entry.getElementsByTagNameNS("*", "t")].map((text) => text.textContent).join(""),
      ),
      ranges: [...doc.getElementsByTagNameNS("*", "f")].map((ref) => ref.textContent),
    };
  }
}

export async function readWorkbookDownload(page, download, testInfo, filename) {
  const path = await keepDownload(download, testInfo, filename, workbookType);
  const parts = unzipSync(await readFile(path), {
    filter: ({ name, originalSize }) =>
      originalSize <= maxXmlBytes &&
      /^xl\/(?:_rels\/|worksheets\/(?:_rels\/)?|drawings\/(?:_rels\/)?|charts\/)?[\w.]+\.(?:xml|rels)$/u.test(
        name,
      ),
  });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const files = Object.fromEntries(
    Object.entries(parts).map(([name, bytes]) => [name, decoder.decode(bytes)]),
  );

  return page.evaluate(readWorkbookXml, files);
}

export async function openOfflineHtml(page, download, testInfo, filename) {
  const path = await keepDownload(download, testInfo, filename, "text/html");
  const browser = page.context().browser();
  assert.ok(browser, "Expected to open the exported HTML in an independent browser context.");
  const context = await browser.newContext({
    offline: true,
    viewport: page.viewportSize(),
    locale: "zh-CN",
  });

  try {
    const offline = await context.newPage();
    const requests = [];
    offline.on("request", (request) => {
      if (/^https?:/u.test(request.url())) {
        requests.push(request.url());
      }
    });
    await offline.goto(pathToFileURL(path).href);
    return {
      offline,
      requests,
      close: () => context.close(),
      frame: offline.frameLocator('iframe[title="HTML 页面内容"]'),
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}
