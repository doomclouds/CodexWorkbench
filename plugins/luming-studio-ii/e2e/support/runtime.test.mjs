import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedRoute } from "./runtime.mjs";

const base = "http://127.0.0.1:18000/luming.studio.v1.HtmlPageService/";

test("the Studio II browser proxy only adds the published HTML page POST operations", () => {
  for (const method of [
    "CreateHtmlPage",
    "GetHtmlPage",
    "SaveHtmlPage",
    "ManageHtmlPage",
    "ListHtmlPageRevisions",
    "GetHtmlPageThumbnail",
  ]) {
    const url = new URL(base + method);
    assert.equal(allowedRoute(url, "POST"), true);
    assert.equal(allowedRoute(url, "GET"), false);
  }

  assert.equal(allowedRoute(new URL(base + "CreateHtmlPageNote"), "POST"), false);
  assert.equal(allowedRoute(new URL(base + "PrivateRead"), "POST"), false);
});

test("the workbook proxy only forwards declared POST operations", () => {
  const workbook = "http://127.0.0.1:18000/luming.studio.v1.WorkbookService/";
  for (const method of [
    "CreateWorkbook",
    "GetWorkbook",
    "ListWorkbookRevisions",
    "ReadWorkbookRange",
    "UpdateWorkbook",
    "ManageWorkbook",
    "ExportWorkbook",
  ]) {
    const url = new URL(workbook + method);
    assert.equal(allowedRoute(url, "POST"), true);
    assert.equal(allowedRoute(url, "GET"), false);
  }
  assert.equal(allowedRoute(new URL(workbook + "CreateWorkbookNote"), "POST"), false);
  assert.equal(allowedRoute(new URL(workbook + "PrivateRead"), "POST"), false);
});

test("the document proxy only forwards declared POST operations", () => {
  const document = "http://127.0.0.1:18000/luming.studio.v1.DocumentService/";
  for (const method of [
    "CreateDocument",
    "ReadDocument",
    "UpdateDocument",
    "ManageDocument",
    "ListDocumentRevisions",
    "ExportDocument",
  ]) {
    const url = new URL(document + method);
    assert.equal(allowedRoute(url, "POST"), true);
    assert.equal(allowedRoute(url, "GET"), false);
  }

  assert.equal(allowedRoute(new URL(document + "PrivateRead"), "POST"), false);
});
