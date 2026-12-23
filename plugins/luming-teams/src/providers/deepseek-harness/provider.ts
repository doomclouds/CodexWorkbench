import { dirname, join, sep } from 'node:path';
import { env, execPath, platform } from 'node:process';
import type { PermissionMode, ProviderInput } from '../../contracts/configuration.ts';
import { dshStartupTimeoutMs, isAccountModel, requireDshModel } from '../../contracts/dsh.ts';
import type { ProviderId } from '../../contracts/identity.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import type { OpenMemberBridge, SessionProvider } from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from '../acp/client.ts';
import { agentEnvironment } from '../acp/environment.ts';
import { readSessionOptions, validateEntry } from '../acp/provider.ts';
import { findWindowsDshEntry } from './entry.ts';

type WritePatch = (contents: string) => { path: string; dispose(): void };

interface Grant {
  desktopExecutable?: string;
  script: string;
  sendCredential: () => string;
}

export interface ManagedDsh {
  launcher: string;
  sessions: string;
  authorize(entry: string | null): Promise<Grant | undefined>;
}

function isolatedEnvironment(mode: PermissionMode, patch: string) {
  const home = join(dirname(patch), 'dsh-home');
  const environment: NodeJS.ProcessEnv = {
    DSH_HOME: home,
    DSH_AGENTS_HOME: join(home, 'agents'),
    DSH_PERMISSION_MODE: mode,
    DSH_TELEMETRY_DISABLED: '1',
  };

  for (const name of [
    'SystemRoot',
    'WINDIR',
    'OS',
    'PATH',
    'ComSpec',
    'PATHEXT',
    'TEMP',
    'TMP',
    'TMPDIR',
    'USERPROFILE',
    'HOME',
    'APPDATA',
    'LOCALAPPDATA',
    'ProgramData',
    'ProgramFiles',
    'LANG',
    'LC_ALL',
    'USER',
    'USERNAME',
  ]) {
    if (env[name] !== undefined) {
      environment[name] = env[name];
    }
  }
  return environment;
}

function startupPatch(mode: PermissionMode, resuming = false) {
  return [
    { id: 'acp', inject: ['acpAppStartup', 'credentials'] },
    { id: 'deepseek-account', disabled: true },
    ...(resuming ? [] : [{ id: 'llm-deepseek-account', disabled: true }]),
    { id: 'sandbox-policy', config: { mode } },
    { id: 'approval', config: { policy: 'ask' } },
    {
      id: 'permission',
      config: {
        defaultPreset: mode,
        presets: {
          'read-only': { sandbox: 'read-only', approval: 'ask' },
          'workspace-write': { sandbox: 'workspace-write', approval: 'ask' },
        },
      },
    },
  ];
}

function availableOptions(options: readonly ProviderOption[]) {
  const model = options.find((item) => item.id === 'model');
  if (!model) {
    return options;
  }

  const invalid = isAccountModel(model.currentValue);
  const choices = model.choices.filter((choice) => !isAccountModel(choice.value));
  if (!invalid && choices.length === model.choices.length) {
    return options;
  }

  return options
    .filter((item) => !invalid || item.id !== 'reasoning_effort')
    .map((item) =>
      item === model
        ? { ...model, choices, currentValue: invalid ? '' : model.currentValue }
        : item,
    );
}

async function authorize(settings: ProviderInput['settings'], managed?: ManagedDsh) {
  validateEntry(settings.entryPath ?? undefined);
  const grant = await managed?.authorize(settings.entryPath);
  return grant && managed
    ? { ...grant, launcher: managed.launcher, sessions: managed.sessions }
    : undefined;
}

async function command(
  settings: ProviderInput['settings'],
  id: ProviderId,
  mode: PermissionMode,
  patch: string,
  grant: Awaited<ReturnType<typeof authorize>>,
) {
  const entry = settings.entryPath ?? undefined;
  if (!isFullyQualifiedPath(patch, sep)) {
    throw new Error('Expected an absolute permission patch path.');
  }

  const timeouts = {
    controlTimeoutMs: settings.controlTimeoutMs,
    promptTimeoutMs: settings.promptTimeoutMs,
  };

  if (grant) {
    const environment = isolatedEnvironment(mode, patch);
    const args = [grant.launcher, grant.script, patch];
    if (grant.desktopExecutable) {
      environment.ELECTRON_RUN_AS_NODE = '1';
      args.unshift('--expose-internals');
    }
    return {
      id,
      command: grant.desktopExecutable ?? execPath,
      args,
      env: environment,
      sendCredential: grant.sendCredential,
      initializeTimeoutMs: Math.max(dshStartupTimeoutMs, settings.controlTimeoutMs),
      ...timeouts,
    };
  }

  const script = entry ?? (platform === 'win32' ? await findWindowsDshEntry() : undefined);
  if (platform === 'win32' && !script) {
    throw new Error('DeepSeek Harness entry not found.');
  }

  return {
    id,
    command: script ? execPath : 'dsh',
    args: [...(script ? [script] : []), '--profile', 'acp', '--patch', patch],
    env: { ...agentEnvironment(), DSH_PERMISSION_MODE: mode },
    ...timeouts,
  };
}

export function createDeepSeekProvider(
  settings: ProviderInput['settings'],
  id: ProviderId,
  mode: PermissionMode,
  writePatch: WritePatch,
  openMemberBridge?: OpenMemberBridge,
  managed?: ManagedDsh,
): SessionProvider {
  return {
    id,
    async open(cwd, previous, observer) {
      const grant = await authorize(settings, managed);
      const policies = startupPatch(mode, previous !== undefined);
      const patch = writePatch(
        JSON.stringify(
          grant
            ? [...policies, { id: 'session-persistence-jsonl', config: { root: grant.sessions } }]
            : policies,
        ),
      );

      try {
        const provider = createAcpProvider(
          await command(settings, id, mode, patch.path, grant),
          openMemberBridge,
        );
        const session = await provider.open(cwd, previous, observer);
        return {
          id: session.id,
          get options() {
            return availableOptions(session.options);
          },
          async setOption(id, value) {
            if (id === 'model') {
              requireDshModel(value);
            }
            await session.setOption(id, value);
          },
          async prompt(text, controls) {
            const model = session.options.find((item) => item.id === 'model');
            if (model) {
              requireDshModel(model.currentValue);
            }
            return session.prompt(text, controls);
          },
          async close() {
            try {
              await session.close();
            } finally {
              patch.dispose();
            }
          },
        };
      } catch (error) {
        patch.dispose();
        throw error;
      }
    },
  };
}

export async function testConnection(
  settings: ProviderInput['settings'],
  cwd: string,
  id: ProviderId,
  writePatch: WritePatch,
  managed?: ManagedDsh,
) {
  const patch = writePatch(JSON.stringify(startupPatch('read-only')));
  try {
    return await testAcpConnection(
      await command(settings, id, 'read-only', patch.path, await authorize(settings, managed)),
      cwd,
    );
  } finally {
    patch.dispose();
  }
}

export async function discoverOptions(
  settings: ProviderInput['settings'],
  cwd: string,
  writeInput: (contents: string) => string,
  id: ProviderId,
  modelId?: string,
  managed?: ManagedDsh,
) {
  if (modelId !== undefined) {
    requireDshModel(modelId);
  }
  const patch = [
    ...startupPatch('read-only'),
    { id: 'session-persistence-jsonl', config: { root: join(cwd, 'sessions') } },
  ];
  const patchPath = writeInput(JSON.stringify(patch));
  const provider = createAcpProvider(
    await command(settings, id, 'read-only', patchPath, await authorize(settings, managed)),
  );

  return availableOptions(await readSessionOptions(provider, cwd, modelId));
}
