import { spawn } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { ClientApp, ndJsonStream, type SessionNotification } from '@agentclientprotocol/sdk';

export interface AgentCommand {
  readonly command: string;
  readonly args: string[];
  readonly env?: NodeJS.ProcessEnv;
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
    env: command.env,
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const exited = new Promise<void>((resolve) => {
    child.once('close', () => resolve());
  });
  const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout));
  const connection = new ClientApp()
    .onRequest('session/request_permission', () => ({ outcome: { outcome: 'cancelled' } }))
    .onNotification('session/update', ({ params }) => update?.(params))
    .connect(stream);
  child.once('error', (error) => connection.close(error));
  child.stdin.on('error', (error) => connection.close(error));

  async function dispose() {
    connection.close();
    child.stdin.end();
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, 2000);

    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
  }

  return { connection, dispose };
}
