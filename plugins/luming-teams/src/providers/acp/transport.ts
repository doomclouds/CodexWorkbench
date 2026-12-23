import { spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { ClientApp, ndJsonStream, type SessionNotification } from '@agentclientprotocol/sdk';
import { agentEnvironment } from './environment.ts';

export interface AgentCommand {
  readonly command: string;
  readonly args: string[];
  readonly env?: NodeJS.ProcessEnv;
  readonly sendCredential?: () => string;
  readonly initializeTimeoutMs?: number;
  readonly controlTimeoutMs?: number;
  readonly promptTimeoutMs?: number;
}

export function connect(
  command: AgentCommand,
  cwd: string,
  update?: (event: SessionNotification) => void,
) {
  const child = spawn(command.command, command.args, {
    cwd,
    env: command.env ?? agentEnvironment(),
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore', command.sendCredential ? 'pipe' : 'ignore'],
  });
  const exited = new Promise<void>((resolve) => {
    child.once('close', () => resolve());
  });
  const { stdin, stdout } = child;
  if (!stdin || !stdout) {
    child.once('error', () => child.kill());
    child.kill();
    throw new Error('ACP process pipes unavailable.');
  }
  const stream = ndJsonStream(Writable.toWeb(stdin), Readable.toWeb(stdout));
  const connection = new ClientApp()
    .onRequest('session/request_permission', () => ({ outcome: { outcome: 'cancelled' } }))
    .onNotification('session/update', ({ params }) => update?.(params))
    .connect(stream);
  child.once('error', (error) => connection.close(error));
  stdin.on('error', (error) => connection.close(error));
  if (command.sendCredential) {
    const pipe = child.stdio[3];
    if (pipe instanceof Writable) {
      pipe.once('error', () => connection.close(new Error('Credential transfer failed.')));
      pipe.end(command.sendCredential());
    } else {
      child.kill();
      connection.close(new Error('Private credential pipe unavailable.'));
    }
  }

  const dispose = async () => {
    connection.close();
    stdin.end();
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 2000);

    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
  };

  return { connection, dispose };
}
