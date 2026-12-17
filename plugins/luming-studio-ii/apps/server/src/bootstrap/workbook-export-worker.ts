import { parentPort } from 'node:worker_threads';
import { exportWorkbookXlsx } from '../infrastructure/adapters/workbooks/index.js';

const channel = parentPort;
if (!channel) {
  throw new Error('The workbook exporter requires a worker channel.');
}

channel.on('message', (snapshot: Parameters<typeof exportWorkbookXlsx>[0]) => {
  exportWorkbookXlsx(snapshot)
    .then((bytes) => channel.postMessage(bytes, [bytes.buffer]))
    .catch((error: unknown) =>
      channel.postMessage(error instanceof Error ? error : new Error('Workbook export failed.')),
    );
});
