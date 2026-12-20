import type { SessionConfigOption } from '@agentclientprotocol/sdk';
import type { ProviderChoice, ProviderOption } from '../../contracts/provider.ts';

interface AcpOption {
  readonly protocolId: string;
  readonly view: ProviderOption;
}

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

export function readOptions(options?: SessionConfigOption[] | null): AcpOption[] {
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

    const choices: ProviderChoice[] = [];
    for (const item of option.options) {
      for (const { value, name } of 'group' in item ? item.options : [item]) {
        const group = 'group' in item ? item.name?.trim() || item.group : undefined;
        choices.push({ value, name, ...(group && id === 'model' && { group }) });
      }
    }

    result.push({
      protocolId: option.id,
      view: { id, currentValue: option.currentValue, choices },
    });
  }

  return result;
}
