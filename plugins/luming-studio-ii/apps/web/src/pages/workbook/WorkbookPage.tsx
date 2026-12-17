import {
  WorkbookSurface,
  prepareWorkbookEditor,
  type WorkbookSurfaceProps,
} from '../../surfaces/workbook/index.js';

export function WorkbookPage(props: WorkbookSurfaceProps) {
  return <WorkbookSurface {...props} />;
}

WorkbookPage.prepare = prepareWorkbookEditor;
