import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArchiveImportRejectedError,
  type ArchiveImportCommand,
  type ArchiveImportService,
} from '../../../data/archive-import/index.js';

interface ArchiveImportFeedback {
  readonly kind: 'error' | 'success' | 'info';
  readonly message: string;
  readonly dismissible?: boolean;
  readonly actions?: readonly { id: string; label: string; onActivate: () => void }[];
}

interface ArchiveImportOptions {
  readonly service?: ArchiveImportService;
  readonly createCommandId: () => string;
  readonly readRouteGeneration: () => number;
  readonly onOpenBoard: (boardId: string) => void;
}

const maxArchiveBytes = 128 * 1024 * 1024;
const failedConnection =
  /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/i;

function describeImportFailure(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (failedConnection.test(message)) {
    return '无法连接作品服务。';
  }

  return message || '作品备份未能导入。';
}

interface ImportAttempt {
  readonly command: ArchiveImportCommand;
  readonly controller: AbortController;
  readonly routeGeneration: number;
  openOnCompletion: boolean;
  running: boolean;
}

export function useArchiveImport({
  service,
  createCommandId,
  readRouteGeneration,
  onOpenBoard,
}: ArchiveImportOptions) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ArchiveImportFeedback>();
  const [catalogRefresh, setCatalogRefresh] = useState(0);
  const pendingImport = useRef<ImportAttempt | undefined>(undefined);
  const dismissFeedback = useCallback(() => setFeedback(undefined), []);

  useEffect(
    () => () => {
      pendingImport.current?.controller.abort();
      pendingImport.current = undefined;
    },
    [],
  );

  function reportFailure(error: unknown) {
    setFeedback({ kind: 'error', message: describeImportFailure(error) });
  }

  function releaseImport(attempt: ImportAttempt) {
    if (pendingImport.current !== attempt) {
      return;
    }

    pendingImport.current = undefined;
    setBusy(false);
  }

  function reportUnknown(attempt: ImportAttempt, message: string) {
    attempt.running = false;
    setFeedback({
      kind: 'error',
      message,
      dismissible: false,
      actions: [
        { id: 'check-import', label: '核对结果', onActivate: () => run('check') },
        { id: 'retry-import', label: '重试导入', onActivate: () => run('retry') },
      ],
    });
  }

  function run(action: 'submit' | 'check' | 'retry') {
    const attempt = pendingImport.current;
    if (!service || !attempt || attempt.running) {
      return;
    }

    const { command, controller } = attempt;
    const { signal } = controller;
    attempt.running = true;
    setFeedback({
      kind: 'info',
      message: action === 'check' ? '正在核对导入结果…' : '正在导入作品到「未归入项目」…',
      dismissible: false,
    });

    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return action === 'check'
          ? service.getReceipt(command.commandId, signal)
          : service.importArchive(command, signal);
      })
      .then((receipt) => {
        if (pendingImport.current !== attempt) {
          return;
        }

        if (!receipt?.boardId.trim()) {
          reportUnknown(attempt, '暂未确认导入结果。可继续核对结果或重试本次导入。');
          return;
        }

        releaseImport(attempt);
        setCatalogRefresh((current) => current + 1);
        const currentRoute =
          attempt.openOnCompletion && readRouteGeneration() === attempt.routeGeneration;

        if (currentRoute) {
          onOpenBoard(receipt.boardId);
        }

        setFeedback({
          kind: 'success',
          message: currentRoute
            ? '作品已导入到「未归入项目」，原作品保持完整。'
            : '作品已导入到「未归入项目」，可从 Luming Studio II 打开。',
          actions: currentRoute
            ? undefined
            : [
                {
                  id: 'open-import',
                  label: '打开作品',
                  onActivate() {
                    dismissFeedback();
                    onOpenBoard(receipt.boardId);
                  },
                },
              ],
        });
      })
      .catch((error: unknown) => {
        if (pendingImport.current !== attempt) {
          return;
        }

        if (error instanceof ArchiveImportRejectedError) {
          releaseImport(attempt);
          reportFailure(error);
          return;
        }

        reportUnknown(attempt, '导入结果未确认。' + describeImportFailure(error));
      });
  }

  function onFile(file: File) {
    if (!service || pendingImport.current) {
      return;
    }

    if (file.size > maxArchiveBytes) {
      reportFailure(new Error('作品备份超过 128 MB。'));
      return;
    }

    let commandId: string;
    try {
      commandId = createCommandId();
    } catch (error) {
      reportFailure(error);
      return;
    }

    pendingImport.current = {
      command: { file, commandId },
      controller: new AbortController(),
      routeGeneration: readRouteGeneration(),
      openOnCompletion: true,
      running: false,
    };
    setBusy(true);
    run('submit');
  }

  return {
    feedback,
    dismissFeedback,
    noteInteraction: () => {
      if (pendingImport.current) {
        pendingImport.current.openOnCompletion = false;
      }
    },
    workbench: service ? { busy, catalogRefresh, onFile } : undefined,
  };
}
