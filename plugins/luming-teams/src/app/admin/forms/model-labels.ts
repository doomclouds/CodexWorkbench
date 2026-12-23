import type { ProviderConfiguration } from '../../../contracts/configuration.ts';
import { missingDshModel, parseDshModel } from '../../../contracts/dsh.ts';
import type { ProviderChoice, ProviderOption } from '../../../contracts/provider.ts';
import type { SelectOption } from '../../ui/index.ts';

type ProviderKind = ProviderConfiguration['kind'];

const channelNames = new Map([
  ['deepseek-account', '原渠道已停用'],
  ['deepseek-official', 'DeepSeek API'],
]);

function channelModel(id: string, kind?: ProviderKind) {
  if (kind !== 'deepseek-harness') {
    return;
  }

  const route = parseDshModel(id);
  if (!route) {
    return;
  }

  return { ...route, channel: channelNames.get(route.source) ?? route.source };
}

export function effortLabel(effort: string) {
  return ['off', 'low', 'medium', 'high', 'max'].includes(effort)
    ? effort.charAt(0).toUpperCase() + effort.slice(1)
    : effort || '默认';
}

function models(options: readonly ProviderOption[]) {
  return options.find((option) => option.id === 'model')?.choices ?? [];
}

export function modelAvailability(options: readonly ProviderOption[], kind?: ProviderKind) {
  const choices = models(options);
  const confirmed = new Set(choices.map((choice) => choice.value));
  const sources = new Set(
    choices.flatMap(({ value }) => {
      const route = kind === 'deepseek-harness' && parseDshModel(value);
      return route ? [route.source] : [];
    }),
  );

  return {
    confirmed,
    unavailable: (id: string) =>
      sources.size > 0 && !confirmed.has(id) && missingDshModel(id, sources),
  };
}

function choiceName(choice: ProviderChoice) {
  return choice.name || choice.value;
}

function labels(
  choices: readonly (ProviderChoice & { channel?: string; model?: string })[],
  format: 'compact' | 'full',
  reserved?: string,
): (SelectOption & { name: string; abbreviated?: boolean; channel?: string })[] {
  const suffixes = new Map<string, string>();
  for (const [name, group] of Map.groupBy(choices, choiceName)) {
    if (name !== reserved && group.length === 1) {
      continue;
    }

    const ids = group.map((choice) => choice.value);
    const channels = group.map((item) => item.channel ?? '');
    if (channels.every(Boolean)) {
      const byChannel = new Set(channels).size === group.length;
      group.forEach(({ value, channel, model }) =>
        suffixes.set(value, byChannel ? channel! : channel + ' · ' + model),
      );
      continue;
    }

    const suffix = format === 'compact' ? compactModelIds(ids) : ids;
    ids.forEach((id, index) => suffixes.set(id, suffix[index] || '默认'));
  }

  return choices.map((choice) => {
    const name = choiceName(choice);
    const suffix = suffixes.get(choice.value);

    return {
      id: choice.value,
      name,
      channel: choice.channel,
      label: suffix ? name + ' · ' + suffix : name || '默认',
      ...(format === 'compact' &&
        !choice.channel &&
        suffix &&
        suffix !== choice.value && { abbreviated: true }),
    };
  });
}

export function modelChoices(options: readonly ProviderOption[], kind?: ProviderKind) {
  const choices = models(options).map(({ name, value, group }) => {
    const route = channelModel(value, kind);
    const displayName = name.trim() && name !== value ? name : (route?.model ?? value);
    return {
      value,
      name: displayName,
      channel: route?.channel ?? group,
      model: route?.model ?? value,
    };
  });

  return labels(choices, 'compact');
}

export function modelChoiceIndex(options: readonly ProviderOption[], kind?: ProviderKind) {
  const choices = modelChoices(options, kind);
  const byId = new Map<string, (typeof choices)[number]>();
  for (const choice of choices) {
    if (!byId.has(choice.id)) {
      byId.set(choice.id, choice);
    }
  }

  return { choices, byId };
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

export function modelIdentityFromChoice(
  choice: ReturnType<typeof modelChoices>[number] | undefined,
  modelId: string,
  kind?: ProviderKind,
  savedName?: string,
) {
  const route = channelModel(modelId, kind);
  const saved = savedName && savedName !== modelId ? savedName : undefined;
  const name = choice?.name ?? saved ?? route?.model ?? modelId;
  const compactLabel = choice?.label ?? name;
  const channel = route?.channel ?? choice?.channel;
  let label = compactLabel !== name ? name + ' · ' + modelId : name;
  if (channel) {
    label = compactLabel !== name ? compactLabel : name + ' · ' + channel;
  }

  return {
    id: modelId,
    model: route?.model ?? modelId,
    name,
    channel,
    label,
    compactLabel: route?.source === 'deepseek-account' ? label : compactLabel,
  };
}

export function distinguishModelIdentities(
  identities: readonly ReturnType<typeof modelIdentityFromChoice>[],
) {
  for (const group of Map.groupBy(identities, ({ label }) => label).values()) {
    const ids = new Set(group.map(({ id }) => id));
    if (ids.size <= 1) {
      continue;
    }

    const distinctModels = new Set(group.map(({ model }) => model)).size === ids.size;
    for (const identity of group) {
      identity.label += ' · ' + (distinctModels ? identity.model : identity.id);
      identity.compactLabel = identity.label;
    }
  }
}
