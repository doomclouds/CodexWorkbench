import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { readNativeWorkbook } from '../../data/workbooks/editor.js';
import type { Workbook, WorkbookNote, WorkbookService } from '../../data/workbooks/index.js';
import { downloadWork, type RequestWorkDownload } from '../../data/work-download/index.js';
import { Button, Dialog, StatePanel, WorkHeader } from '../../ui/base/index.js';
import { WorkbookEditor } from './WorkbookEditor.js';
import { WorkbookHistory } from './WorkbookHistory.js';
import { type AttachWorkbookNote, useWorkbookNotes } from './WorkbookNotes.js';
import { WorkbookShare } from './WorkbookShare.js';
import { useWorkbookSave } from './use-workbook-save.js';
import { useWorkbookTitle } from './use-workbook-title.js';
import './workbook.css';
import './workbook-native-theme.css';

export interface WorkbookSurfaceProps {
  readonly workbookId: string;
  readonly service: WorkbookService;
  readonly onBack: () => void;
  readonly createCommandId: () => string;
  readonly download?: RequestWorkDownload | undefined;
  readonly onNoteDraft?: AttachWorkbookNote | undefined;
  readonly noteDraftMode?: 'copy' | 'attach' | undefined;
}

type Loaded = Awaited<ReturnType<typeof readNativeWorkbook>> & { readonly book: Workbook };

function savedStatus(historical: boolean, busy: boolean, dirty: boolean) {
  if (historical) {
    return '历史版 · 只读';
  }
  if (busy) {
    return '保存中…';
  }

  return dirty ? '未保存' : '已保存';
}

interface Alert {
  readonly message: string;
  readonly conflict: boolean;
}

interface AlertsProps {
  readonly renameIssue: Alert | undefined;
  readonly saveIssue: Alert | undefined;
  readonly onReload: () => void;
  readonly onRetryRename: () => void;
  readonly onRetrySave: () => void;
}

function WorkbookAlerts({
  renameIssue,
  saveIssue,
  onReload,
  onRetryRename,
  onRetrySave,
}: AlertsProps) {
  if (!renameIssue && !saveIssue) {
    return null;
  }

  return (
    <div className="workbook-surface__notice" role="alert">
      {renameIssue && (
        <div>
          {renameIssue.message}
          {renameIssue.conflict ? (
            <Button label="读取最新名称" onActivate={onReload} />
          ) : (
            <Button label="重试重命名" onActivate={onRetryRename} />
          )}
        </div>
      )}
      {saveIssue && (
        <div>
          {saveIssue.message}
          {saveIssue.conflict ? (
            <Button label="读取最新版本" onActivate={onReload} />
          ) : (
            <Button label="重试保存" onActivate={onRetrySave} />
          )}
        </div>
      )}
    </div>
  );
}

function WorkbookSession({
  loaded,
  service,
  onBack,
  createCommandId,
  download,
  onReopen,
  historical,
  onSelect,
  onNoteDraft,
  noteDraftMode,
  noteDestination,
  onNoteHistory,
}: WorkbookSurfaceProps & {
  readonly loaded: Loaded;
  readonly onReopen: () => void;
  readonly historical: boolean;
  readonly onSelect: (revision?: bigint) => void;
  readonly noteDestination: WorkbookNote | undefined;
  readonly onNoteHistory: (note: WorkbookNote) => void;
}) {
  const [draft, setDraft] = useState(false);
  const [leave, setLeave] = useState(false);
  const [reload, setReload] = useState(false);
  const { saved, saving, error, queueSheets, retrySave, updateEntry } = useWorkbookSave({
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
  const status = savedStatus(historical, busy, dirty);
  const notes = useWorkbookNotes({
    workbook: saved,
    service: service.notes,
    createId: createCommandId,
    historical,
    dirty,
    onAttach: onNoteDraft,
    attachMode: noteDraftMode,
    onHistory: onNoteHistory,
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

  async function handleDownload(format: 'xlsx' | 'html', signal: AbortSignal) {
    if (!download) {
      throw new Error('当前窗口无法下载文件。');
    }
    if (dirty) {
      throw new Error('请完成编辑并等待保存后再导出。');
    }

    const file = await service.export(
      { workbookId: saved.workbookId, revision: saved.revision, format },
      signal,
    );

    return downloadWork(download, file, signal);
  }

  return (
    <main className="workbook-surface">
      <WorkHeader
        title={saved.title}
        titleEditor={historical ? undefined : title.editor}
        onBack={handleBack}
        status={
          <span className="workbook-surface__status" role="status">
            {status === '已保存' && <Check size={15} aria-hidden="true" />}
            {status}
          </span>
        }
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
            <WorkbookShare
              workbook={saved}
              historical={historical}
              onDownload={download ? handleDownload : undefined}
            />
            {notes.tools}
          </>
        }
      />
      {historical && (
        <div className="workbook-surface__notice workbook-surface__history" role="status">
          <span>正在预览历史版 r{String(saved.revision)}</span>
          <Button label="返回最新版" onActivate={() => onSelect()} />
        </div>
      )}
      <WorkbookAlerts
        renameIssue={title.failure}
        saveIssue={error}
        onReload={() => setReload(true)}
        onRetryRename={title.retry}
        onRetrySave={() => void retrySave()}
      />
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
        noteSelection={notes.selection}
        noteDestination={noteDestination}
        onAddNote={notes.startNote}
      />
      {notes.overlay}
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
  const [noteDestination, setNoteDestination] = useState<WorkbookNote>();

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

  function handleSelect(next?: bigint, note?: WorkbookNote) {
    setLoaded(undefined);
    setFailure('');
    setRevision(next);
    setNoteDestination(note);
    setAttempt((current) => current + 1);
  }

  if (loaded) {
    return (
      <WorkbookSession
        {...props}
        loaded={loaded}
        historical={revision !== undefined}
        onSelect={handleSelect}
        noteDestination={noteDestination}
        onNoteHistory={(note) => handleSelect(note.revision, note)}
        onReopen={handleSelect}
      />
    );
  }

  return (
    <main className="workbook-surface">
      <WorkHeader title="表格工作簿" onBack={onBack} />
      {failure ? (
        <StatePanel
          kind="error"
          title="无法打开工作簿"
          detail={failure}
          action={
            <>
              <Button label="重试" onActivate={() => handleSelect(revision, noteDestination)} />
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
