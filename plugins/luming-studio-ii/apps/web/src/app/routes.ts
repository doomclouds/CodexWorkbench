import { DocumentPage } from '../pages/document/index.js';
import { HtmlPage } from '../pages/html-page/index.js';
import { RecycleBinPage } from '../pages/recycle-bin/index.js';
import { WhiteboardPage } from '../pages/whiteboard/index.js';
import { WorkbenchPage } from '../pages/workbench/index.js';

import { WorkbookPage } from '../pages/workbook/index.js';

export const studioPages = {
  workbench: WorkbenchPage,
  whiteboard: WhiteboardPage,
  'html-page': HtmlPage,
  workbook: WorkbookPage,
  document: DocumentPage,
  'recycle-bin': RecycleBinPage,
};
