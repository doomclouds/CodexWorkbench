import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { buildThumbnailDocument } from '@codexworkbench/luming-studio-ii-contracts/html-pages/preview';

const width = 1280;
const height = 800;
const scale = 0.5;
const cancellationCheckMs = 100;

type CancelIfUnused = (allowReturn?: boolean) => boolean;

function candidates() {
  if (process.platform === 'darwin') {
    return ['/Applications', join(homedir(), 'Applications')].flatMap((root) =>
      ['Google Chrome', 'Microsoft Edge'].map((name) =>
        join(root, name + '.app', 'Contents', 'MacOS', name),
      ),
    );
  }
  if (process.platform === 'win32') {
    return [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
    ].flatMap((root) =>
      root
        ? [
            join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
            join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
          ]
        : [],
    );
  }

  return [];
}

async function browserPath() {
  for (const path of candidates()) {
    try {
      await access(path);
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
  throw new Error('HTML 缩略图需要本机安装 Chrome 或 Edge。');
}

async function capture(
  browser: string,
  directory: string,
  document: string,
  output: string,
  cancelIfUnused: CancelIfUnused,
) {
  const child = spawn(
    browser,
    [
      '--headless',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--proxy-server=http://127.0.0.1:9',
      '--proxy-bypass-list=<-loopback>',
      '--webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--use-mock-keychain',
      '--mute-audio',
      '--js-flags=--max-old-space-size=96',
      `--window-size=${width},${height}`,
      `--force-device-scale-factor=${scale}`,
      '--hide-scrollbars',
      '--virtual-time-budget=500',
      '--user-data-dir=' + join(directory, 'profile'),
      '--screenshot=' + output,
      pathToFileURL(document).href,
    ],
    { stdio: 'ignore', windowsHide: true, timeout: 10000, killSignal: 'SIGKILL' },
  );

  return new Promise<boolean>((resolve, reject) => {
    let canceled = false;
    const cancellationCheck = setInterval(() => {
      if (cancelIfUnused(true)) {
        canceled = true;
        clearInterval(cancellationCheck);
        child.kill('SIGKILL');
      }
    }, cancellationCheckMs);
    child.once('error', (error) => {
      clearInterval(cancellationCheck);
      if (!canceled) {
        reject(error);
      }
    });
    child.once('close', (code) => {
      clearInterval(cancellationCheck);
      if (canceled) {
        resolve(false);
      } else if (code === 0) {
        resolve(true);
      } else {
        reject(new Error('HTML 缩略图渲染失败或超时。'));
      }
    });
  });
}

export async function renderHtmlThumbnail(source: string, cancelIfUnused: CancelIfUnused) {
  const browser = await browserPath();
  if (cancelIfUnused()) {
    return;
  }

  const directory = await mkdtemp(join(tmpdir(), 'studio-html-'));
  const document = join(directory, 'index.html');
  const output = join(directory, 'preview.png');
  try {
    await writeFile(document, buildThumbnailDocument(source, width, height));
    if (
      cancelIfUnused() ||
      !(await capture(browser, directory, document, output, cancelIfUnused))
    ) {
      return;
    }
    if ((await stat(output)).size > 1024 * 1024) {
      throw new Error('HTML 缩略图超过大小限制。');
    }

    const bytes = await readFile(output);
    const png = bytes.length >= 24 && bytes.readUInt32BE(0) === 0x89504e47;
    if (
      !png ||
      bytes.readUInt32BE(16) !== width * scale ||
      bytes.readUInt32BE(20) !== height * scale
    ) {
      throw new Error('HTML 缩略图格式或尺寸错误。');
    }

    return bytes;
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
