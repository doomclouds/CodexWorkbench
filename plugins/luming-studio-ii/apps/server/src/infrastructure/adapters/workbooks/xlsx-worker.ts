import { Worker } from 'node:worker_threads';
import type { WorkbookSnapshot } from '../../../modules/workbooks/domain/index.js';
import { exportWorkbookXlsx } from './xlsx.js';

const minimumExportCells = 8192;
const workerIdleMs = 15_000;

function largeWorkbook(snapshot: WorkbookSnapshot) {
  let cells = 0;
  for (const sheet of snapshot.sheets) {
    for (const row of sheet.rows) {
      cells += row.values.length;
      if (cells >= minimumExportCells) {
        return true;
      }
    }
  }

  return false;
}

export function createXlsxExporter(url: URL | undefined, onError: (error: unknown) => void) {
  let worker: Worker | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let tail: Promise<Uint8Array> | undefined;
  let retiring: Promise<number | void> | undefined;
  let pending: ((result: Uint8Array | Error) => void) | undefined;

  function launch(script: URL) {
    const instance = new Worker(script);
    worker = instance;
    instance.on('message', (result: Uint8Array | Error) => {
      if (worker === instance) {
        pending?.(result);
      }
    });
    instance.once('error', (error) => {
      if (worker === instance && pending) {
        worker = undefined;
        pending(error);
      } else {
        onError(error);
      }
    });
    instance.once('exit', (code) => {
      if (worker === instance) {
        worker = undefined;
        pending?.(new Error('Workbook export worker exited with code ' + code));
      }
    });

    return instance;
  }

  function render(script: URL, snapshot: WorkbookSnapshot) {
    const instance = worker ?? launch(script);
    return new Promise<Uint8Array>((resolve, reject) => {
      instance.postMessage(snapshot);
      pending = (result) => {
        pending = undefined;
        if (result instanceof Error) {
          reject(result);
        } else {
          resolve(result);
        }
      };
    });
  }

  async function encode(snapshot: WorkbookSnapshot) {
    if (!url || !largeWorkbook(snapshot)) {
      return exportWorkbookXlsx(snapshot);
    }

    clearTimeout(idle);
    const task = render(url, snapshot);
    tail = task;
    try {
      return await task;
    } finally {
      tail = undefined;
      idle = setTimeout(() => {
        retiring = worker?.terminate().catch(onError);
        worker = undefined;
      }, workerIdleMs).unref();
    }
  }

  async function close() {
    if (tail) {
      await Promise.allSettled([tail]);
    }

    clearTimeout(idle);
    await worker?.terminate();
    await retiring;
  }

  return { encode, close };
}
