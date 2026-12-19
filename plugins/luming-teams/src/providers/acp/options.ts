import type { SessionConfigOption } from '@agentclientprotocol/sdk';
import type { ProviderChoice, ProviderOption } from '../../contracts/provider.ts';

export function selectOptions(options?: SessionConfigOption[] | null): ProviderOption[] {
  const result: ProviderOption[] = [];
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
    result.push({ id: option.id, currentValue: option.currentValue, choices });
  }

  return result;
}
