import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import type { DocumentSnapshot } from '../../data/documents/index.js';
import { Button, StatePanel, WorkHeader } from '../../ui/base/index.js';
import type { DocumentSurfaceProps } from './DocumentSurface.js';

type Editor = typeof import('./DocumentSurface.js');

export async function prepareDocumentEditor(withText: boolean) {
  await Promise.all([
    import('./DocumentSurface.js'),
    withText ? import('./DocumentMarkdownEditor.js') : undefined,
  ]);
}

type Loaded = {
  readonly Session: Editor['DocumentSession'];
  readonly data: DocumentSnapshot;
};

function LoadDocument(props: DocumentSurfaceProps) {
  const { documentId, onBack, service } = props;
  const [snapshot, setSnapshot] = useState<Loaded>();
  const [problem, setProblem] = useState('');
  const [revision, setRevision] = useState<bigint>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      service.get(
        { documentId, ...(revision === undefined ? {} : { revision }) },
        controller.signal,
      ),
      import('./DocumentSurface.js'),
    ])
      .then(([loaded, editor]) => {
        if (revision !== undefined && loaded.revision !== revision) {
          throw new Error('服务返回的文档版本与请求不一致。');
        }

        if (!controller.signal.aborted) {
          setSnapshot({ Session: editor.DocumentSession, data: loaded });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setProblem(error instanceof Error ? error.message : '无法打开文档。');
        }
      });

    return () => controller.abort();
  }, [attempt, documentId, revision, service]);

  function handleSelectRevision(next?: bigint) {
    setSnapshot(undefined);
    setProblem('');
    setRevision(next);
    setAttempt((current) => current + 1);
  }

  if (snapshot) {
    return (
      <snapshot.Session
        {...props}
        initial={snapshot.data}
        revision={revision}
        onSelectRevision={handleSelectRevision}
      />
    );
  }

  return (
    <main className="studio-work-opening" data-work-kind="document">
      <WorkHeader
        leading={<FileText className="studio-work-type-icon" size={18} aria-hidden="true" />}
        title="文档"
        onBack={onBack}
      />
      {problem ? (
        <StatePanel
          kind="error"
          title="无法打开文档"
          detail={problem}
          action={<Button label="重试" onActivate={() => handleSelectRevision(revision)} />}
        />
      ) : (
        <StatePanel kind="initial-loading" title="正在读取文档…" />
      )}
    </main>
  );
}

export function DocumentSurface(props: DocumentSurfaceProps) {
  return <LoadDocument key={props.documentId} {...props} />;
}
