export interface WorkDownload {
  readonly filename: string;
  readonly mimeType: string;
  readonly content: Uint8Array;
}

interface DownloadNotice {
  readonly kind: 'requested' | 'unavailable';
  readonly message: string;
}

type DownloadResult = DownloadNotice | void;

export interface RequestWorkDownload {
  (file: WorkDownload, signal?: AbortSignal): DownloadResult | Promise<DownloadResult>;
  readonly confirmation?: 'host';
}

export async function downloadWork(
  download: RequestWorkDownload,
  file: WorkDownload,
  signal?: AbortSignal,
): Promise<string | undefined> {
  signal?.throwIfAborted();
  const result = await download(file, signal);
  if (result?.kind === 'unavailable') {
    throw new Error(result.message);
  }

  return result?.message;
}
