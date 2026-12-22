import { sep } from 'node:path';
import { RequestError } from '@agentclientprotocol/sdk';
import type { ProviderConfiguration } from '../../contracts/configuration.ts';
import type { Probe } from '../../contracts/provider-state.ts';
import { ProviderExecutionError } from '../../contracts/provider.ts';
import type {
  OpenMemberBridge,
  ProviderSession,
  SessionProvider,
} from '../../core/ports/provider.ts';
import { isFullyQualifiedPath } from '../../core/projects/paths.ts';
import { createAcpProvider, testAcpConnection } from './client.ts';
import { AcpOptionRejection } from './options.ts';

export interface ModelSelection {
  readonly model?: string;
  readonly reasoningEffort?: string;
}

export async function configure(session: ProviderSession, selection: ModelSelection) {
  if (selection.model !== undefined) {
    await session.setOption('model', selection.model);
  }
  if (selection.reasoningEffort !== undefined) {
    await session.setOption('reasoning_effort', selection.reasoningEffort);
    if (
      selection.model !== undefined &&
      session.options.find((item) => item.id === 'model')?.currentValue !== selection.model
    ) {
      throw new Error('The configured model changed while applying reasoning effort.');
    }
  }
}

export function validateEntry(entry?: string): void {
  if (entry !== undefined && !isFullyQualifiedPath(entry, sep)) {
    throw new Error('Expected an absolute provider entry path.');
  }
}

function command(configuration: ProviderConfiguration) {
  const { settings } = configuration;
  if (!settings.entryPath) {
    throw new Error('An ACP provider requires a local program.');
  }

  validateEntry(settings.entryPath);

  return {
    id: configuration.id,
    command: settings.entryPath,
    args: settings.args ?? [],
    controlTimeoutMs: settings.controlTimeoutMs,
    promptTimeoutMs: settings.promptTimeoutMs,
  };
}

export function createLocalAcpProvider(
  configuration: ProviderConfiguration,
  openMemberBridge?: OpenMemberBridge,
): SessionProvider {
  return createAcpProvider(command(configuration), openMemberBridge);
}

export async function testLocalConnection(configuration: ProviderConfiguration, cwd: string) {
  return testAcpConnection(command(configuration), cwd);
}

export async function discoverLocalOptions(
  configuration: ProviderConfiguration,
  cwd: string,
  modelId?: string,
) {
  return readSessionOptions(createLocalAcpProvider(configuration), cwd, modelId);
}

export async function readSessionOptions(provider: SessionProvider, cwd: string, modelId?: string) {
  const session = await provider.open(cwd);
  try {
    if (modelId !== undefined) {
      await setDiagnosticModel(session, modelId);
    }

    return session.options;
  } finally {
    await session.close();
  }
}

async function setDiagnosticModel(session: ProviderSession, modelId: string) {
  try {
    await session.setOption('model', modelId);
  } catch (error) {
    const requestFailed =
      error instanceof ProviderExecutionError && error.code === 'provider_request_failed';

    if (requestFailed && error.cause instanceof RequestError && error.cause.code === -32602) {
      throw new AcpOptionRejection(error.message, { cause: error });
    }

    throw error;
  }
}

export function diagnosticStatus(error: unknown): Probe['status'] {
  if (error instanceof AcpOptionRejection) {
    return 'ready';
  }

  return error instanceof ProviderExecutionError && error.code === 'provider_auth_required'
    ? 'auth'
    : 'failed';
}
