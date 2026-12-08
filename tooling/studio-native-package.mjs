import { createHash, randomUUID } from 'node:crypto';
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const template = new URL('./studio-native-launcher.mjs', import.meta.url);
const supported = ['darwin-arm64', 'darwin-x64', 'win32-arm64', 'win32-x64'];
const digestToken = '__STUDIO_NATIVE_DIGESTS__';
const machCpu = { 'darwin-arm64': 0x0100000c, 'darwin-x64': 0x01000007 };
const peMachine = { 'win32-arm64': 0xaa64, 'win32-x64': 0x8664 };

export function nativeName(platform) {
  return platform.startsWith('win32-') ? 'studio-mcp.exe' : 'studio-mcp';
}

function validatePlatform(platform) {
  if (!supported.includes(platform)) {
    throw new Error('Unsupported Studio II native platform ' + platform + '.');
  }
}

async function atomic(path, change) {
  const scratch = path + '.building-' + randomUUID();
  try {
    await change(scratch);
    await rename(scratch, path);
  } finally {
    await rm(scratch, { force: true });
  }
}

async function addBinary(nativeRoot, platform, file) {
  validatePlatform(platform);
  const target = join(nativeRoot, platform, nativeName(platform));
  if (resolve(file) === target) {
    return;
  }

  await mkdir(dirname(target), { recursive: true });
  if (!(await lstat(dirname(target))).isDirectory()) {
    throw new Error('Studio II native platform must be packaged as a regular directory.');
  }

  await atomic(target, async (scratch) => {
    await copyFile(file, scratch);
    await chmod(scratch, 0o755);
  });
}

function matchesMachO(contents, platform) {
  if (contents.length < 32 || contents.readUInt32LE(0) !== 0xfeedfacf) {
    return false;
  }

  return contents.readUInt32LE(4) === machCpu[platform] && contents.readUInt32LE(12) === 2;
}

function matchesPe(contents, platform) {
  if (contents.length < 64 || contents.readUInt16LE(0) !== 0x5a4d) {
    return false;
  }

  const offset = contents.readUInt32LE(0x3c);
  if (offset < 64 || offset + 26 > contents.length) {
    return false;
  }

  return (
    contents.readUInt32LE(offset) === 0x4550 &&
    contents.readUInt16LE(offset + 4) === peMachine[platform] &&
    contents.readUInt16LE(offset + 24) === 0x20b
  );
}

function assertNativeArchitecture(contents, platform) {
  const matches = platform.startsWith('win32-')
    ? matchesPe(contents, platform)
    : matchesMachO(contents, platform);

  if (!matches) {
    throw new Error(
      'The native executable format or architecture does not match ' + platform + '.',
    );
  }
}

async function nativeDigests(nativeRoot, requireAll = false) {
  const subdirectories = await readdir(nativeRoot, { withFileTypes: true });
  const names = new Set(subdirectories.map((entry) => entry.name));
  if (requireAll && supported.some((platform) => !names.has(platform))) {
    throw new Error('The marketplace runtime must include every supported Studio II platform.');
  }

  const digests = {};
  for (const entry of subdirectories.toSorted((left, right) =>
    left.name.localeCompare(right.name),
  )) {
    validatePlatform(entry.name);
    if (!entry.isDirectory()) {
      throw new Error('Studio II native platform must be packaged as a directory.');
    }

    const file = join(nativeRoot, entry.name, nativeName(entry.name));
    if (!(await lstat(file)).isFile()) {
      throw new Error('Missing Studio II native executable for ' + entry.name + '.');
    }

    const contents = await readFile(file);
    if (requireAll) {
      assertNativeArchitecture(contents, entry.name);
    }

    digests[entry.name] = createHash('sha256').update(contents).digest('hex');
  }

  if (!Object.keys(digests).length) {
    throw new Error('No Studio II native executables were supplied.');
  }

  return digests;
}

export async function prepareNativeRuntime(runtime, binaries) {
  const nativeRoot = join(resolve(runtime), 'native');
  await mkdir(nativeRoot, { recursive: true });
  for (const [platform, file] of binaries) {
    await addBinary(nativeRoot, platform, file);
  }

  const digests = await nativeDigests(nativeRoot);
  const launcher = await renderedLauncher(digests);
  await atomic(join(runtime, 'server.mjs'), (scratch) => writeFile(scratch, launcher));

  return digests;
}

async function renderedLauncher(digests) {
  const source = await readFile(template, 'utf8');

  return source.replace(digestToken, JSON.stringify(digests));
}

export async function verifyNativeRuntime(runtime, requireAll = false) {
  const digests = await nativeDigests(join(runtime, 'native'), requireAll);
  const launcher = await readFile(join(runtime, 'server.mjs'), 'utf8');
  if (launcher !== (await renderedLauncher(digests))) {
    throw new Error('The Studio II launcher does not match the packaged executables.');
  }

  return digests;
}

function binaryArgument(entry) {
  const separator = entry.indexOf('=');
  if (separator <= 0 || separator === entry.length - 1) {
    throw new Error('Expected platform-architecture=/path/to/studio-mcp.');
  }

  return [entry.slice(0, separator), entry.slice(separator + 1)];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , runtime, ...entries] = process.argv;
  if (!runtime) {
    throw new Error(
      'Usage: node ' + fileURLToPath(import.meta.url) + ' RUNTIME [PLATFORM=FILE ...]',
    );
  }

  const digests = await prepareNativeRuntime(runtime, entries.map(binaryArgument));
  console.log(Object.keys(digests).join(', '));
}
