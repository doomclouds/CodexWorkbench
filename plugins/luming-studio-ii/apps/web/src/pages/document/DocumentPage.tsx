import { lazy, Suspense, useDeferredValue } from 'react';
import type { DocumentSurfaceProps } from '../../surfaces/document/index.js';
import { StatePanel, WorkHeader } from '../../ui/base/index.js';

let surfaceLoaded = false;
const DocumentSurface = lazy(async () => {
  const surface = await import('../../surfaces/document/index.js');
  surfaceLoaded = true;
  return { default: surface.DocumentSurface };
});

export function DocumentPage(props: DocumentSurfaceProps) {
  const ready = useDeferredValue(true, surfaceLoaded);
  const loading = (
    <main>
      <WorkHeader title="文档" onBack={props.onBack} />
      <StatePanel kind="initial-loading" title="正在加载文档编辑器…" />
    </main>
  );

  return <Suspense fallback={loading}>{ready ? <DocumentSurface {...props} /> : loading}</Suspense>;
}
