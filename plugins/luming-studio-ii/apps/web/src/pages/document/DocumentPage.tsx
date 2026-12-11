import { lazy, Suspense } from 'react';
import type { DocumentSurfaceProps } from '../../surfaces/document/index.js';
import { StatePanel, WorkHeader } from '../../ui/base/index.js';

const DocumentSurface = lazy(() =>
  import('../../surfaces/document/index.js').then((surface) => ({
    default: surface.DocumentSurface,
  })),
);

export function DocumentPage(props: DocumentSurfaceProps) {
  return (
    <Suspense
      fallback={
        <main>
          <WorkHeader title="文档" onBack={props.onBack} />
          <StatePanel kind="initial-loading" title="正在加载文档编辑器…" />
        </main>
      }
    >
      <DocumentSurface {...props} />
    </Suspense>
  );
}
