import {
  DocumentSurface,
  prepareDocumentEditor,
  type DocumentSurfaceProps,
} from '../../surfaces/document/index.js';

export function DocumentPage(props: DocumentSurfaceProps) {
  return <DocumentSurface {...props} />;
}

DocumentPage.prepare = prepareDocumentEditor;
