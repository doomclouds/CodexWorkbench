import type { ProviderChoice, ProviderOption } from '../../../contracts/provider.ts';
import type { SelectOption } from '../../ui/index.ts';

function models(options: readonly ProviderOption[]) {
  return options.find((option) => option.id === 'model')?.choices ?? [];
}

function choiceName(choice: ProviderChoice) {
  return choice.name || choice.value;
}

function labels(
  choices: readonly ProviderChoice[],
  format: 'compact' | 'full',
  reserved?: string,
): (SelectOption & { abbreviated?: boolean })[] {
  const suffixes = new Map<string, string>();
  for (const [name, group] of Map.groupBy(choices, choiceName)) {
    if (name !== reserved && group.length === 1) {
      continue;
    }

    const ids = group.map((choice) => choice.value);
    const suffix = format === 'compact' ? compactModelIds(ids) : ids;
    ids.forEach((id, index) => suffixes.set(id, suffix[index] || '默认'));
  }

  return choices.map((choice) => {
    const name = choiceName(choice);
    const suffix = suffixes.get(choice.value);

    return {
      id: choice.value,
      label: suffix ? name + ' · ' + suffix : name || '默认',
      ...(format === 'compact' && suffix && suffix !== choice.value && { abbreviated: true }),
    };
  });
}

export function modelChoices(options: readonly ProviderOption[]) {
  return labels(models(options), 'compact');
}

export const inheritEffortLabel = '沿用会话配置';

export function effortChoices(options: readonly ProviderOption[]) {
  const effort = options.find((option) => option.id === 'reasoning_effort');
  return labels(effort?.choices ?? [], 'full', inheritEffortLabel);
}

function commonPrefixLength(values: readonly string[][]) {
  const first = values[0]!;
  const mismatch = first.findIndex((character, index) =>
    values.some((value) => value[index] !== character),
  );

  return mismatch === -1 ? first.length : mismatch;
}

function compactModelIds(ids: readonly string[]) {
  if (ids.every((id) => id.length <= 24)) {
    return ids;
  }

  const separator = ids.every((id) => id.includes('/')) ? '/' : '';
  const values = ids.map((id) => (separator ? id.split(separator) : Array.from(id)));
  const prefix = commonPrefixLength(values);
  const remainders = values.map((value) => value.slice(prefix));
  const suffix = commonPrefixLength(remainders.map((value) => value.slice().reverse()));
  const fragments = values.map((value) =>
    value.slice(prefix, value.length - suffix).join(separator),
  );
  const captions = fragments.map((fragment, index) => {
    if (ids[index]!.length <= 24) {
      return ids[index]!;
    }

    const characters = Array.from(fragment);

    return (
      (prefix ? '…' : '') +
      (characters.length > 18
        ? characters.slice(0, 9).join('') + '…' + characters.slice(-9).join('')
        : fragment) +
      (suffix ? '…' : '')
    );
  });

  if (new Set(captions).size === ids.length) {
    return captions;
  }

  return ids;
}

export function modelIdentity(options: readonly ProviderOption[], modelId: string) {
  const choices = models(options);
  const choice = choices.find((item) => item.value === modelId);
  const name = choice ? choiceName(choice) : modelId;
  const ids = choices.filter((item) => choiceName(item) === name).map((item) => item.value);
  const duplicate = Boolean(choice && ids.some((id) => id !== modelId));
  const label = duplicate ? name + ' · ' + modelId : name;

  return {
    name,
    label,
    compactLabel: duplicate ? name + ' · ' + compactModelIds(ids)[ids.indexOf(modelId)] : name,
  };
}
