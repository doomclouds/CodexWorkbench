import { DocumentPage } from '../pages/document/index.js';
import { HtmlPage } from '../pages/html-page/index.js';
import { RecycleBinPage } from '../pages/recycle-bin/index.js';
import { WhiteboardPage } from '../pages/whiteboard/index.js';
import { WorkbenchPage } from '../pages/workbench/index.js';

import { WorkbookPage } from '../pages/workbook/index.js';

function prepareOnce(load: () => Promise<void>) {
  let requested = false;

  return () => {
    if (!requested) {
      requested = true;
      load().catch((error: unknown) => {
        if (error instanceof TypeError) {
          requested = false;
        }
      });
    }
  };
}

const prepareDocument = prepareOnce(() => DocumentPage.prepare(false));
const prepareTextDocument = prepareOnce(() => DocumentPage.prepare(true));

export const editorModules = {
  document: (withText: boolean) => (withText ? prepareTextDocument() : prepareDocument()),
  workbook: prepareOnce(WorkbookPage.prepare),
};

export const studioPages = {
  workbench: WorkbenchPage,
  whiteboard: WhiteboardPage,
  'html-page': HtmlPage,
  workbook: WorkbookPage,
  document: DocumentPage,
  'recycle-bin': RecycleBinPage,
};
