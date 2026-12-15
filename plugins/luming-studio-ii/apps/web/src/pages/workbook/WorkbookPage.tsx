import { lazy, Suspense, useDeferredValue } from 'react';
import type { WorkbookSurfaceProps } from '../../surfaces/workbook/index.js';
import { StatePanel, WorkHeader } from '../../ui/base/index.js';

let surfaceLoaded = false;
const WorkbookSurface = lazy(async () => {
  const surface = await import('../../surfaces/workbook/index.js');
  surfaceLoaded = true;
  return { default: surface.WorkbookSurface };
});

export function WorkbookPage(props: WorkbookSurfaceProps) {
  const ready = useDeferredValue(true, surfaceLoaded);
  const loading = (
    <main>
      <WorkHeader title="表格工作簿" onBack={props.onBack} />
      <StatePanel kind="initial-loading" title="正在加载工作簿编辑器…" />
    </main>
  );

  return <Suspense fallback={loading}>{ready ? <WorkbookSurface {...props} /> : loading}</Suspense>;
}
