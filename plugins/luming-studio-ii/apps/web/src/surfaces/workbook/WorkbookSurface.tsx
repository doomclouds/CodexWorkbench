import { useEffect, useState } from 'react';
import { Check, Share, Table2 } from 'lucide-react';
import { readNativeWorkbook } from '../../data/workbooks/editor.js';
import type { Workbook, WorkbookService } from '../../data/workbooks/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import {
  Button,
  Dialog,
  StatePanel,
  WorkExport,
  WorkHeader,
  WorkHeaderNotice,
} from '../../ui/base/index.js';
import { WorkbookEditor } from './WorkbookEditor.js';
import { WorkbookHistory } from './WorkbookHistory.js';
import { useWorkbookContext } from './WorkbookContext.js';
import type { WorkbookContextDraft } from './workbook-context.js';
import { useWorkbookSave, type SaveError } from './use-workbook-save.js';
import { useWorkbookTitle } from './use-workbook-title.js';
import './workbook.css';
import './workbook-native-theme.css';

export interface WorkbookSurfaceProps {
  readonly workbookId: string;
  readonly service: WorkbookService;
  readonly onBack: () => void;
  readonly createCommandId: () => string;
  readonly download?: RequestWorkDownload | undefined;
  readonly onAttachContext?: ((draft: WorkbookContextDraft) => Promise<void>) | undefined;
}

type Loaded = Awaited<ReturnType<typeof readNativeWorkbook>> & { readonly book: Workbook };

function saveIndicator(busy: boolean, dirty: boolean, failed: boolean) {
  const saved = !busy && !dirty && !failed;
  const text = saved ? '已保存' : '未保存';
  return (
    <span
      role="status"
      data-saved={saved}
      aria-busy={busy || undefined}
      data-save-error={failed || undefined}
    >
      {saved && <Check size={15} aria-hidden="true" />}
      {busy ? '保存中…' : text}
    </span>
  );
}

function WorkbookSession({
  loaded,
  service,
  onBack,
  createCommandId,
  download,
  historical,
  onSelect,
  onAttachContext,
}: WorkbookSurfaceProps & {
  readonly loaded: Loaded;
  readonly historical: boolean;
  readonly onSelect: (revision?: bigint) => void;
}) {
  const [draft, setDraft] = useState(false);
  const [leave, setLeave] = useState(false);
  const [reload, setReload] = useState(false);
  const { saved, savedSource, saving, error, queueSheets, retrySave, updateEntry } =
    useWorkbookSave({
      initial: loaded.book,
      source: loaded.source,
      service,
      createId: createCommandId,
    });
  const title = useWorkbookTitle({
    workbook: saved,
    service,
    createId: createCommandId,
    onSaved: updateEntry,
  });
  const busy = saving || title.editor.saving;
  const dirty = draft || title.dirty || busy || Boolean(error);
  const context = useWorkbookContext({
    workbook: saved,
    source: savedSource,
    dirty,
    onAttach: onAttachContext,
  });

  useEffect(() => {
    if (leave && !dirty) {
      onBack();
    }
  }, [dirty, leave, onBack]);

  function handleBack() {
    if (dirty) {
      setLeave(true);
    } else {
      onBack();
    }
  }

  function renderIssue(
    issue: SaveError | undefined,
    reloadLabel: string,
    retryLabel: string,
    retry: () => void,
  ) {
    if (!issue) {
      return null;
    }

    return (
      <div>
        {issue.message}
        {issue.conflict ? (
          <Button label={reloadLabel} onActivate={() => setReload(true)} />
        ) : (
          <Button label={retryLabel} onActivate={retry} />
        )}
      </div>
    );
  }

  function renderShare(download: RequestWorkDownload) {
    async function handleDownload(format: 'xlsx' | 'html', signal: AbortSignal) {
      if (dirty) {
        throw new Error('请完成编辑并等待保存后再导出。');
      }

      const file = await service.export(
        { workbookId: saved.workbookId, revision: saved.revision, format },
        signal,
      );

      return downloadWork(download, file, signal);
    }

    const { title, sheets } = saved;

    return (
      <WorkExport
        title={title}
        historical={historical}
        formats={[
          {
            format: 'Excel 工作簿',
            extension: 'XLSX',
            description: '导出全部 ' + String(sheets.length) + ' 张工作表，包含筛选隐藏的行。',
            downloadLabel: '下载工作簿',
            onDownload: (signal) => handleDownload('xlsx', signal),
          },
          {
            format: '离线工作簿',
            extension: 'HTML',
            description: '在浏览器中离线查看全部工作表和基本格式。',
            downloadLabel: '下载离线 HTML',
            onDownload: (signal) => handleDownload('html', signal),
          },
        ]}
        icon={<Share size={16} aria-hidden="true" />}
      />
    );
  }
  return (
    <main className="workbook-surface">
      <WorkHeader
        leading={
          <Table2
            className="studio-work-type-icon"
            data-work-kind="workbook"
            size={18}
            aria-hidden="true"
          />
        }
        toolbarOverlay
        title={saved.title}
        titleEditor={historical ? undefined : title.editor}
        onBack={handleBack}
        status={!historical && saveIndicator(busy, dirty, Boolean(error || title.failure))}
        actions={
          <>
            <WorkbookHistory
              workbook={saved}
              service={service}
              historical={historical}
              dirty={dirty}
              onSelect={(revision) => {
                if (!dirty) {
                  onSelect(revision);
                }
              }}
            />
            {context.tools}
            {download && renderShare(download)}
          </>
        }
      />
      {historical && (
        <WorkHeaderNotice>
          历史版 · 只读
          <Button label="返回最新版" onActivate={() => onSelect()} />
        </WorkHeaderNotice>
      )}
      {(title.failure || error) && (
        <div className="workbook-surface__notice" role="alert">
          {renderIssue(title.failure, '读取最新名称', '重试重命名', title.retry)}
          {renderIssue(error, '读取最新版本', '重试保存', () => void retrySave())}
        </div>
      )}
      <WorkbookEditor
        initial={loaded.sheets}
        initialCharts={Object.fromEntries(
          loaded.source.map((sheet) => [sheet.sheetId, sheet.charts ?? []]),
        )}
        disabled={historical || Boolean(error?.conflict)}
        cellDraft={draft}
        createId={createCommandId}
        onChange={historical ? () => undefined : queueSheets}
        onDraftChange={historical ? () => undefined : setDraft}
        {...context.editor}
      />
      {context.overlay}
      <Dialog
        title="读取最新版本？"
        open={reload}
        closeLabel="继续查看"
        onRequestClose={() => setReload(false)}
      >
        <p>读取最新版本会放弃尚未保存的本地修改。</p>
        <Button label="放弃修改并读取" onActivate={onSelect} />
      </Dialog>
      <Dialog
        title={busy ? '工作簿正在保存' : '存在未保存的工作簿修改'}
        open={leave && dirty}
        closeLabel="继续编辑"
        onRequestClose={() => setLeave(false)}
      >
        {busy ? (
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
  const [revision, setRevision] = useState<bigint>();

  useEffect(() => {
    const controller = new AbortController();
    service
      .get(revision === undefined ? { workbookId } : { workbookId, revision }, controller.signal)
      .then(async (book) => {
        if (revision !== undefined && book.revision !== revision) {
          throw new Error('服务器返回的工作簿版本与请求不一致。');
        }

        return { book, ...(await readNativeWorkbook(service, book, controller.signal)) };
      })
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
  }, [attempt, revision, service, workbookId]);

  function handleSelect(next?: bigint) {
    setLoaded(undefined);
    setFailure('');
    setRevision(next);
    setAttempt((current) => current + 1);
  }

  if (loaded) {
    return (
      <WorkbookSession
        {...props}
        loaded={loaded}
        historical={revision !== undefined}
        onSelect={handleSelect}
      />
    );
  }

  return (
    <main className="workbook-surface">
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
