import { useEffect, useState } from 'react';
import { Check, Grid3X3, Upload } from 'lucide-react';
import { readNativeWorkbook } from '../../data/workbooks/editor.js';
import type { Workbook, WorkbookService } from '../../data/workbooks/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import { Button, Dialog, StatePanel, WorkExport, WorkHeader } from '../../ui/base/index.js';
import { WorkbookEditor } from './WorkbookEditor.js';
import { useWorkbookSave } from './use-workbook-save.js';
import './workbook.css';
import './workbook-native-theme.css';

export interface WorkbookSurfaceProps {
  readonly workbookId: string;
  readonly service: WorkbookService;
  readonly onBack: () => void;
  readonly createCommandId: () => string;
  readonly download?: RequestWorkDownload | undefined;
}

type Loaded = Awaited<ReturnType<typeof readNativeWorkbook>> & { readonly book: Workbook };

function WorkbookBack({ onBack }: { readonly onBack: () => void }) {
  return (
    <span className="workbook-surface__brand">
      <Button
        label="返回工作台"
        variant="ghost"
        icon={<Grid3X3 size={20} />}
        iconOnly
        onActivate={onBack}
      />
      <strong>Studio II</strong>
    </span>
  );
}

function WorkbookSession({
  loaded,
  service,
  onBack,
  createCommandId,
  download,
  onReopen,
}: WorkbookSurfaceProps & { readonly loaded: Loaded; readonly onReopen: () => void }) {
  const [draft, setDraft] = useState(false);
  const [leave, setLeave] = useState(false);
  const [reload, setReload] = useState(false);
  const { saved, saving, error, queueSheets, retrySave } = useWorkbookSave({
    initial: loaded.book,
    source: loaded.source,
    service,
    createId: createCommandId,
  });
  const dirty = draft || saving || Boolean(error);
  let status = dirty ? '未保存' : '已保存';
  if (saving) {
    status = '保存中…';
  }

  function handleBack() {
    if (dirty) {
      setLeave(true);
    } else {
      onBack();
    }
  }

  async function handleDownload(signal: AbortSignal) {
    if (!download) {
      throw new Error('当前窗口无法下载文件。');
    }
    if (dirty) {
      throw new Error('请完成单元格编辑并等待保存后再导出。');
    }

    const file = await service.export(
      { workbookId: saved.workbookId, revision: saved.revision },
      signal,
    );

    return downloadWork(download, file, signal);
  }

  return (
    <main className="workbook-surface">
      <WorkHeader
        title={saved.title}
        leading={<WorkbookBack onBack={handleBack} />}
        status={
          <span className="workbook-surface__status" role="status">
            {!dirty && <Check size={15} aria-hidden="true" />}
            {status}
          </span>
        }
        actions={
          download && (
            <WorkExport
              title={saved.title}
              format="Excel 工作簿 (.xlsx)"
              description={'全部 ' + String(saved.sheets.length) + ' 张工作表，包含筛选隐藏的行'}
              downloadLabel="下载工作簿"
              icon={<Upload size={17} aria-hidden="true" />}
              onDownload={handleDownload}
            />
          )
        }
      />
      {error && (
        <div className="workbook-surface__notice" role="alert">
          {error.message}
          {error.conflict ? (
            <Button label="读取最新版本" onActivate={() => setReload(true)} />
          ) : (
            <Button label="重试保存" onActivate={() => void retrySave()} />
          )}
        </div>
      )}
      <WorkbookEditor
        initial={loaded.sheets}
        initialCharts={Object.fromEntries(
          loaded.source.map((sheet) => [sheet.sheetId, sheet.charts ?? []]),
        )}
        disabled={Boolean(error?.conflict)}
        cellDraft={draft}
        createId={createCommandId}
        onChange={queueSheets}
        onDraftChange={setDraft}
      />
      <Dialog
        title="读取最新版本？"
        open={reload}
        closeLabel="继续查看"
        onRequestClose={() => setReload(false)}
      >
        <p>读取最新版本会放弃尚未保存的本地修改。</p>
        <Button label="放弃修改并读取" onActivate={onReopen} />
      </Dialog>
      <Dialog
        title={saving ? '工作簿正在保存' : '存在未保存的工作簿修改'}
        open={leave}
        closeLabel="继续编辑"
        onRequestClose={() => setLeave(false)}
      >
        {saving ? (
          <p>保存完成后即可返回工作台。</p>
        ) : (
          <Button label="离开并放弃未保存内容" tone="danger" onActivate={onBack} />
        )}
      </Dialog>
    </main>
  );
}

function LoadWorkbook(props: WorkbookSurfaceProps) {
  const { onBack, service, workbookId } = props;
  const [loaded, setLoaded] = useState<Loaded>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    service
      .get({ workbookId }, controller.signal)
      .then(async (book) => ({
        book,
        ...(await readNativeWorkbook(service, book, controller.signal)),
      }))
      .then(
        (result) => {
          if (!controller.signal.aborted) {
            setLoaded(result);
          }
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setFailure(error instanceof Error ? error.message : '无法打开工作簿。');
          }
        },
      );

    return () => controller.abort();
  }, [attempt, service, workbookId]);

  function handleReopen() {
    setLoaded(undefined);
    setFailure('');
    setAttempt((current) => current + 1);
  }

  if (loaded) {
    return <WorkbookSession {...props} loaded={loaded} onReopen={handleReopen} />;
  }

  return (
    <main className="workbook-surface">
      <WorkHeader title="表格工作簿" leading={<WorkbookBack onBack={onBack} />} />
      {failure ? (
        <StatePanel
          kind="error"
          title="无法打开工作簿"
          detail={failure}
          action={<Button label="重试" onActivate={handleReopen} />}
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
