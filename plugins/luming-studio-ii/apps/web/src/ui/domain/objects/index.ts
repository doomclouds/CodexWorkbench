import { documentExtension } from './document/index.js';
import { imageExtension, linkExtension, videoExtension } from './media/index.js';
import { stickerExtension } from './sticker/index.js';
import { svgExtension } from './svg/index.js';
import { tableExtension } from './table/index.js';
import {
  connectorExtension,
  noteExtension,
  sectionExtension,
  shapeExtension,
  textExtension,
} from './text/index.js';
import { todoExtension } from './todo/index.js';

export {
  selectSvgPreview,
  svgDisplayEdge,
  SvgPreviewDisplay,
  svgPreviewEdge,
  svgSourceDisplayEdge,
  svgSourceWarmupEdge,
} from './svg/index.js';
export type { SvgPreviewImage } from './svg/index.js';

export const studioObjectExtensions = Object.freeze([
  shapeExtension,
  sectionExtension,
  connectorExtension,
  textExtension,
  noteExtension,
  stickerExtension,
  svgExtension,
  documentExtension,
  todoExtension,
  tableExtension,
  imageExtension,
  videoExtension,
  linkExtension,
]);
