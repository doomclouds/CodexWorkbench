import { Buffer, isUtf8 } from 'node:buffer';
import { spawn } from 'node:child_process';
import { dirname, win32 } from 'node:path';
import { env, platform } from 'node:process';
import { macCredentialScript } from './macos.ts';
import { windowsCredentialScript } from './windows.ts';

export interface SystemCredentialStore {
  has(): Promise<boolean>;
  read(): Promise<string | undefined>;
  write(value: string): Promise<void>;
  delete(): Promise<boolean>;
  promptUpdate(): Promise<'saved' | 'cancelled'>;
  promptDelete(): Promise<'deleted' | 'cancelled' | 'missing'>;
}

type Operation = 'has' | 'read' | 'write' | 'delete' | 'promptUpdate' | 'promptDelete';

const targetPattern =
  /^CodexWorkbench\/luming-teams\/(?:deepseek-api-key|test-credentials)\/[a-f0-9]{64}$/u;
const maxCredentialSize = 2560;
const maxReplySize = 8192;

function validateCredential(value: string) {
  const validText = value.length > 0 && !/[^\x21-\x7E]/u.test(value);
  if (!validText || value.length > maxCredentialSize) {
    throw new Error('Invalid DeepSeek API key.');
  }
}

function helperEnvironment() {
  const result: NodeJS.ProcessEnv = {};
  for (const name of [
    'SystemRoot',
    'WINDIR',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'HOME',
    'TMPDIR',
    'LANG',
  ]) {
    if (env[name] !== undefined) {
      result[name] = env[name];
    }
  }
  return result;
}

function helperCommand(operation: Operation, target: string) {
  const environment = helperEnvironment();
  if (platform === 'win32') {
    const root = env.SystemRoot;
    if (!root || !win32.isAbsolute(root)) {
      throw new Error('Windows Credential Manager requires the system PowerShell installation.');
    }

    const directory = win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0');
    environment.PSModulePath = win32.join(directory, 'Modules');
    const script = `$operation = '${operation}'\n$target = '${target}'\n${windowsCredentialScript}`;
    return {
      executable: win32.join(directory, 'powershell.exe'),
      args: [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64'),
      ],
      environment,
    };
  }
  if (platform === 'darwin') {
    return {
      executable: '/usr/bin/osascript',
      args: ['-l', 'JavaScript', '-e', macCredentialScript, operation, target],
      environment,
    };
  }

  throw new Error(
    'System credential storage requires Windows Credential Manager or macOS Keychain.',
  );
}

function invalidReply(operation: Operation) {
  return new Error(`Invalid response from system credential storage (${operation}).`);
}

function execute(operation: Operation, target: string, value?: string): Promise<string> {
  const { executable, args, environment } = helperCommand(operation, target);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: dirname(executable),
      env: environment,
      shell: false,
      windowsHide: !operation.startsWith('prompt'),
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    const timeout = setTimeout(
      () => {
        child.kill();
        reject(new Error(`System credential storage timed out (${operation}).`));
      },
      operation.startsWith('prompt') ? 300000 : 30000,
    );

    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxReplySize) {
        chunk.fill(0);
        child.kill();
        reject(invalidReply(operation));
        return;
      }
      chunks.push(chunk);
    });
    child.once('error', () => {
      reject(new Error(`Unable to start system credential storage (${operation}).`));
    });
    child.once('close', (code) => {
      clearTimeout(timeout);
      const reply = Buffer.concat(chunks);
      chunks.forEach((chunk) => chunk.fill(0));
      try {
        if (code !== 0) {
          reject(
            new Error(
              `System credential storage failed (${operation}, exit ${code ?? 'unknown'}).`,
            ),
          );
        } else {
          resolve(reply.toString('utf8').trim());
        }
      } finally {
        reply.fill(0);
      }
    });
    child.stdin.on('error', () => {
      child.kill();
      reject(new Error(`System credential storage input failed (${operation}).`));
    });
    child.stdin.end(value);
  });
}

function oneOf<const T extends string>(
  reply: string,
  allowed: readonly T[],
  operation: Operation,
): T {
  const result = allowed.find((value) => value === reply);
  if (result === undefined) {
    throw invalidReply(operation);
  }

  return result;
}

export function createSystemCredentialStore(target: string): SystemCredentialStore {
  if (targetPattern.exec(target)?.[0] !== target) {
    throw new Error('Invalid Teams credential target.');
  }

  return {
    async has() {
      const reply = await execute('has', target);
      return oneOf(reply, ['present', 'missing'], 'has') === 'present';
    },
    async read() {
      const reply = await execute('read', target);
      if (reply === 'missing') {
        return undefined;
      }

      const payload = /^read:([A-Za-z0-9+/]+={0,2})$/u.exec(reply)?.[1];
      if (payload === undefined) {
        throw invalidReply('read');
      }

      const bytes = Buffer.from(payload, 'base64');
      try {
        if (bytes.toString('base64') !== payload || !isUtf8(bytes)) {
          throw invalidReply('read');
        }

        const value = bytes.toString('utf8');
        validateCredential(value);
        return value;
      } finally {
        bytes.fill(0);
      }
    },
    async write(value) {
      validateCredential(value);
      oneOf(await execute('write', target, value), ['saved'], 'write');
    },
    async delete() {
      return oneOf(await execute('delete', target), ['deleted', 'missing'], 'delete') === 'deleted';
    },
    async promptUpdate() {
      return oneOf(await execute('promptUpdate', target), ['saved', 'cancelled'], 'promptUpdate');
    },
    async promptDelete() {
      return oneOf(
        await execute('promptDelete', target),
        ['deleted', 'cancelled', 'missing'],
        'promptDelete',
      );
    },
  };
}
