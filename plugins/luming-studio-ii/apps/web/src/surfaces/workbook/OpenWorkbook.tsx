import { useEffect, useState } from 'react';
import { Table2 } from 'lucide-react';
import { readWorkbookSheets } from '../../data/workbooks/index.js';
import { Button, StatePanel, WorkHeader } from '../../ui/base/index.js';
import type { WorkbookSessionData, WorkbookSurfaceProps } from './WorkbookSurface.js';

type Editor = typeof import('./WorkbookSurface.js');

export async function prepareWorkbookEditor() {
  await import('./WorkbookSurface.js');
}

type Loaded = {
  readonly Session: Editor['WorkbookSession'];
  readonly data: WorkbookSessionData;
};

function LoadWorkbook(props: WorkbookSurfaceProps) {
  const { onBack, service, workbookId } = props;
  const [loaded, setLoaded] = useState<Loaded>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [revision, setRevision] = useState<bigint>();

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const book = await service.get(
        revision === undefined ? { workbookId } : { workbookId, revision },
        controller.signal,
      );
      controller.signal.throwIfAborted();
      if (revision !== undefined && book.revision !== revision) {
        throw new Error('服务器返回的工作簿版本与请求不一致。');
      }

      return { book, source: await readWorkbookSheets(service, book, controller.signal) };
    }

    Promise.all([read(), import('./WorkbookSurface.js')])
      .then(([{ book, source }, editor]) => {
        controller.signal.throwIfAborted();
        return {
          Session: editor.WorkbookSession,
          data: editor.prepareWorkbook(book, source),
        };
      })
      .then(
        (result) => {
          if (!controller.signal.aborted) {
            setLoaded(result);
          }
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            controller.abort();
            setFailure(error instanceof Error ? error.message : '无法打开工作簿。');
          }
        },
      );

    return () => controller.abort();
  }, [attempt, revision, service, workbookId]);

  function handleSelect(next?: bigint) {
    setLoaded(undefined);
    setFailure('');
    setRevision(next);
    setAttempt((current) => current + 1);
  }

  if (loaded) {
    return (
      <loaded.Session
        {...props}
        loaded={loaded.data}
        historical={revision !== undefined}
        onSelect={handleSelect}
      />
    );
  }

  return (
    <main className="studio-work-opening" data-work-kind="workbook">
      <WorkHeader
        title="表格工作簿"
        leading={
          <Table2
            className="studio-work-type-icon"
            data-work-kind="workbook"
            size={18}
            aria-hidden="true"
          />
        }
        onBack={onBack}
      />
      {failure ? (
        <StatePanel
          kind="error"
          title="无法打开工作簿"
          detail={failure}
          action={
            <>
              <Button label="重试" onActivate={() => handleSelect(revision)} />
              {revision !== undefined && (
                <Button label="返回最新版" onActivate={() => handleSelect()} />
              )}
            </>
          }
        />
      ) : (
        <StatePanel kind="initial-loading" title="正在读取工作簿…" />
      )}
    </main>
  );
}

export function WorkbookSurface(props: WorkbookSurfaceProps) {
  return <LoadWorkbook key={props.workbookId} {...props} />;
}
