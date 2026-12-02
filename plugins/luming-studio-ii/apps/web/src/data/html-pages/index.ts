export type {
  CreateHtmlPageInput,
  GetHtmlPageInput,
  HtmlPageEntry,
  HtmlPageOperation,
  HtmlPagePost,
  HtmlPageRevision,
  HtmlPageRevisions,
  HtmlPageService,
  HtmlPageSnapshot,
  ListHtmlPageRevisionsInput,
  ManageHtmlPageInput,
  SaveHtmlPageInput,
} from './contracts.js';
export { createHtmlPageService } from './protocol.js';
export { copyLegacyHtmlSource, type ReadLegacyHtmlAsset } from './copy-legacy-source.js';
