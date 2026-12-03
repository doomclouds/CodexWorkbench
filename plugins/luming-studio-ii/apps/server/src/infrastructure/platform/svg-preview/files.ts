import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const maximumPngBytes = 512 * 1024;
const maximumCacheBytes = 256 * 1024 * 1024;
const maximumFiles = 4096;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10] as const;
const namePattern = /^[a-f0-9]{64}\.png$/u;

function absent(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

function isPng(png: Uint8Array, edge: number) {
  if (png.byteLength < 24 || png.byteLength > maximumPngBytes) {
    return false;
  }
  if (!pngSignature.every((byte, index) => png[index] === byte)) {
    return false;
  }

  const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = header.getUint32(16);
  const height = header.getUint32(20);

  return width > 0 && height > 0 && Math.max(width, height) <= edge + 1;
}

export function svgPreviewFileName(
  namespace: string,
  boardId: string,
  objectId: string,
  payloadVersion: bigint,
  edge: number,
) {
  const identity = JSON.stringify([namespace, boardId, objectId, String(payloadVersion), edge]);

  return createHash('sha256').update(identity).digest('hex') + '.png';
}

export function createSvgPreviewFiles(directory: string) {
  const files = new Map<string, number>();
  let initialized: Promise<void> | undefined;
  let bytes = 0;

  function remember(name: string, size: number) {
    bytes += size - (files.get(name) ?? 0);
    files.delete(name);
    files.set(name, size);
  }

  async function initialize() {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const entries = await readdir(directory, { withFileTypes: true });
    const ordered: { name: string; size: number; modified: number }[] = [];
    for (const { name } of entries.filter((entry) => entry.isFile())) {
      const path = join(directory, name);
      if (name.endsWith('.partial')) {
        await rm(path, { force: true });
      } else if (namePattern.test(name)) {
        const { size, mtimeMs } = await lstat(path);
        ordered.push({ name, size, modified: mtimeMs });
      }
    }

    for (const { name, size } of ordered.sort((a, b) => a.modified - b.modified)) {
      remember(name, size);
    }
    await trim();
  }

  async function trim() {
    for (const [name, size] of files) {
      if (files.size <= maximumFiles && bytes <= maximumCacheBytes) {
        break;
      }

      await rm(join(directory, name), { force: true });
      files.delete(name);
      bytes -= size;
    }
  }

  async function read(name: string, edge: number) {
    const path = join(directory, name);
    try {
      const stat = await lstat(path);
      if (!stat.isFile() || stat.size > maximumPngBytes) {
        return undefined;
      }

      const png = await readFile(path);
      if (!isPng(png, edge)) {
        return undefined;
      }

      if (files.has(name)) {
        remember(name, png.byteLength);
      }

      return png;
    } catch (error) {
      if (!absent(error)) {
        throw error;
      }

      return undefined;
    }
  }

  async function write(name: string, edge: number, png: Uint8Array, current: () => boolean) {
    if (!isPng(png, edge)) {
      return false;
    }

    initialized ??= initialize();
    await initialized;
    const temporary = join(directory, randomUUID() + '.partial');
    try {
      await writeFile(temporary, png, { flag: 'wx', mode: 0o600 });
      if (!current()) {
        return false;
      }

      await rename(temporary, join(directory, name));
      remember(name, png.byteLength);
      await trim();

      return true;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  return { read, write };
}
