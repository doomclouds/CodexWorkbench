import type { SessionConfigOption, SessionConfigSelectOptions } from '@agentclientprotocol/sdk';
import {
  ProviderExecutionError,
  type ProviderChoice,
  type ProviderFailureCode,
  type ProviderOption,
} from '../../contracts/provider.ts';

interface AcpOption {
  readonly protocolId: string;
  readonly view: ProviderOption;
}

const optionFailureCodes = new Map<string, ProviderFailureCode>([
  ['model', 'provider_model_unavailable'],
  ['reasoning_effort', 'provider_reasoning_effort_unavailable'],
]);

export class AcpOptionError extends ProviderExecutionError {
  constructor(id: string, message: string, cause?: unknown) {
    const code = optionFailureCodes.get(id);
    super(code ?? 'provider_request_failed', undefined, cause);
    this.message = code === undefined ? message : `${message} for ${id}`;
  }
}

export class AcpOptionRejection extends AcpOptionError {}

function selectionId(option: SessionConfigOption) {
  if (option.category === 'model') {
    return 'model';
  }
  if (option.category === 'thought_level') {
    return 'reasoning_effort';
  }
  if (option.category != null && ['model', 'reasoning_effort'].includes(option.id)) {
    return undefined;
  }

  return option.id;
}

function readChoices(options: SessionConfigSelectOptions, id: string): ProviderChoice[] {
  if (!Array.isArray(options)) {
    throw new Error('Invalid ACP configuration choices for ' + id);
  }

  const choices: ProviderChoice[] = [];
  for (const item of options) {
    const entries = 'group' in item ? item.options : [item];
    if (!Array.isArray(entries)) {
      throw new Error('Invalid ACP configuration choices for ' + id);
    }

    for (const { value, name } of entries) {
      if (typeof value !== 'string' || typeof name !== 'string') {
        throw new Error('Invalid ACP configuration choice for ' + id);
      }

      const group = 'group' in item ? item.name?.trim() || item.group : undefined;
      choices.push({ value, name, ...(group && id === 'model' && { group }) });
    }
  }

  return choices;
}

export function readOptions(options?: SessionConfigOption[] | null): AcpOption[] {
  if (options != null && !Array.isArray(options)) {
    throw new Error('Invalid ACP configuration options.');
  }

  const result: AcpOption[] = [];
  const seen = new Set<string>();
  for (const option of options ?? []) {
    if (typeof option.id !== 'string' || !option.id) {
      throw new Error('Invalid ACP configuration option ID.');
    }
    if (seen.has(option.id)) {
      throw new Error('Duplicate ACP configuration option ID.');
    }

    seen.add(option.id);
    if (option.type !== 'select') {
      continue;
    }

    const id = selectionId(option);
    if (id === undefined) {
      continue;
    }
    if (result.some((entry) => entry.view.id === id)) {
      throw new Error('Ambiguous ACP configuration option: ' + id);
    }
    if (typeof option.currentValue !== 'string') {
      throw new Error('Invalid ACP configuration value for ' + id);
    }

    result.push({
      protocolId: option.id,
      view: { id, currentValue: option.currentValue, choices: readChoices(option.options, id) },
    });
  }

  return result;
}
