import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { constants } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packaged = JSON.parse('{"darwin-arm64":"468fcc2a1bd754ce3c2bcdce05f00abc2c71b8eb50b6d649d53f3cceeb601c23","darwin-x64":"17f0448faeeb7122b9d89b1ceceecf97890fc202b49695644366a8f82f7124d6","win32-arm64":"9996aa055be57930512e5f22f1095fd5ab9d2c6f7699fedb368c963d1203c80d","win32-x64":"3883652045c34bcedd525032cef2049668434889cdbae2d8bf382d6ec63d1c60"}');

async function executable(runtime) {
  const platform = process.platform + '-' + process.arch;
  const digest = packaged[platform];
  if (typeof digest !== 'string') {
    throw new Error('This Studio II package has no native MCP executable for ' + platform + '.');
  }

  const name = process.platform === 'win32' ? 'studio-mcp.exe' : 'studio-mcp';
  const path = join(runtime, 'native', platform, name);
  const actual = createHash('sha256')
    .update(await readFile(path))
    .digest('hex');

  if (actual !== digest) {
    throw new Error('The Studio II native MCP executable does not match its package digest.');
  }

  return path;
}

function waitForNative(file, args, env) {
  const child = spawn(file, args, { env, stdio: 'inherit', windowsHide: true });
  const signals = ['SIGINT', 'SIGTERM'];
  const forward = signals.map((signal) => [signal, () => child.kill(signal)]);
  for (const [signal, handler] of forward) {
    process.on(signal, handler);
  }

  function detachSignals() {
    for (const [signal, handler] of forward) {
      process.off(signal, handler);
    }
  }

  return new Promise((resolve, reject) => {
    child.once('error', (error) => {
      detachSignals();
      reject(error);
    });
    child.once('close', (code, signal) => {
      detachSignals();
      resolve(code ?? 128 + (constants.signals[signal] ?? 1));
    });
  });
}

async function launch() {
  const runtime = fileURLToPath(new URL('.', import.meta.url));
  const file = await executable(runtime);
  const args = process.argv.slice(2);
  const env = {
    ...process.env,
    LUMING_STUDIO_II_RUNTIME_DIR: runtime,
    LUMING_STUDIO_II_NODE: process.execPath,
  };

  if (process.platform === 'darwin') {
    if (typeof process.execve !== 'function') {
      throw new Error(
        'Studio II requires a Node.js runtime that can launch the native executable.',
      );
    }

    process.execve(file, [file, ...args], env);
    throw new Error('Studio II could not replace the Node launcher with its native executable.');
  }

  process.exitCode = await waitForNative(file, args, env);
}

try {
  await launch();
} catch (error) {
  process.stderr.write('Studio II MCP launch failed. ' + error.message + '\n');
  process.exitCode = 1;
}
