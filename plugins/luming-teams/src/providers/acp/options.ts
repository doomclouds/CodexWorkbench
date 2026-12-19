import type { SessionConfigOption } from '@agentclientprotocol/sdk';
import type { ProviderChoice, ProviderOption } from '../../contracts/provider.ts';

function optionId(option: SessionConfigOption) {
  if (option.category === 'model') {
    return 'model';
  }
  if (option.category === 'thought_level') {
    return 'reasoning_effort';
  }

  return option.id;
}

export function readOptions(options?: SessionConfigOption[] | null) {
  const result: ProviderOption[] = [];
  const protocolIds = new Map<string, string>();
  for (const option of options ?? []) {
    if (option.type !== 'select') {
      continue;
    }

    const choices: ProviderChoice[] = [];
    for (const item of option.options) {
      for (const { value, name } of 'group' in item ? item.options : [item]) {
        choices.push({ value, name });
      }
    }
    const id = optionId(option);
    if (protocolIds.has(id)) {
      throw new Error('Ambiguous ACP configuration option: ' + id);
    }

    protocolIds.set(id, option.id);
    result.push({ id, currentValue: option.currentValue, choices });
  }

  return { entries: result, protocolIds };
}
