import { lazy, Suspense } from 'react';
import type { WorkbookSurfaceProps } from '../../surfaces/workbook/index.js';
import { StatePanel, WorkHeader } from '../../ui/base/index.js';

const WorkbookSurface = lazy(() =>
  import('../../surfaces/workbook/index.js').then((surface) => ({
    default: surface.WorkbookSurface,
  })),
);

export function WorkbookPage(props: WorkbookSurfaceProps) {
  return (
    <Suspense
      fallback={
        <main>
          <WorkHeader title="表格工作簿" onBack={props.onBack} />
          <StatePanel kind="initial-loading" title="正在加载工作簿编辑器…" />
        </main>
      }
    >
      <WorkbookSurface {...props} />
    </Suspense>
  );
}
