import type { Catalog, ManagedMember, ManagedProvider } from '../../contracts/admin.ts';
import {
  defaultControlTimeoutMs,
  defaultPromptTimeoutMs,
  hasInlineCredentials,
  memberSchema,
  providerDraftSchema,
  type MemberDraft,
  type ProviderDraft,
} from '../../contracts/configuration.ts';
import { permissionLabel } from './permission-labels.ts';

export type Section = 'members' | 'providers';

export interface MemberEditor {
  kind: 'member';
  base?: ManagedMember;
  createdFirstMember?: boolean;
  initial: MemberDraft;
  draft: MemberDraft;
  key: number;
  editingIdentity?: boolean;
}

export interface ProviderEditor {
  kind: 'provider';
  base?: ManagedProvider;
  initial: ProviderDraft;
  draft: ProviderDraft;
  key: number;
  focusName?: boolean;
}

export type Editor = MemberEditor | ProviderEditor;

export type MemberModelConfiguration = Pick<
  MemberDraft,
  'providerId' | 'modelId' | 'reasoningEffort'
>;

function memberModelConfiguration({
  providerId,
  modelId,
  reasoningEffort,
}: MemberDraft): MemberModelConfiguration {
  return { providerId, modelId, reasoningEffort };
}

export function equalValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function dirty(editor?: Editor) {
  return Boolean(
    editor && !equalValue(comparableFields(editor.initial), comparableFields(editor.draft)),
  );
}

export function validEditor(editor: Editor) {
  return editor.kind === 'member'
    ? memberSchema.safeParse(editor.draft).success
    : providerDraftSchema.safeParse(editor.draft).success;
}

function memberDraft(member: ManagedMember): MemberDraft {
  const {
    name,
    description,
    avatar,
    enabled,
    sortOrder,
    providerId,
    modelId,
    reasoningEffort,
    permissionMode,
    instructions,
  } = member;

  return {
    name,
    description,
    avatar,
    enabled,
    sortOrder,
    providerId,
    modelId,
    reasoningEffort,
    permissionMode,
    instructions,
  };
}

function providerDraft(provider: ManagedProvider): ProviderDraft {
  const { kind, name, enabled, settings } = provider;
  return { kind, name, enabled, settings };
}

export function editMember(member: ManagedMember, key: number): MemberEditor {
  const initial = memberDraft(member);
  return { kind: 'member', base: member, initial, draft: initial, key };
}

export function editProvider(provider: ManagedProvider, key: number): ProviderEditor {
  const initial = providerDraft(provider);
  return { kind: 'provider', base: provider, initial, draft: initial, key };
}

export function newMember(catalog: Catalog, key: number, from?: MemberDraft): MemberEditor {
  const provider = catalog.providers.find((item) => item.enabled);
  const sortOrder = Math.max(0, ...catalog.members.map((item) => item.sortOrder)) + 1;
  const initial: MemberDraft = {
    name: '',
    description: '',
    avatar: 'whale',
    enabled: true,
    sortOrder,
    providerId: provider?.id ?? '',
    modelId: '',
    reasoningEffort: null,
    instructions: '',
    ...from,
  };
  initial.name = '';
  initial.sortOrder = sortOrder;
  initial.permissionMode = 'read-only';

  return { kind: 'member', draft: initial, initial, key, editingIdentity: true };
}

export function newProvider(key: number): ProviderEditor {
  const initial: ProviderDraft = {
    kind: 'acp',
    name: '',
    enabled: true,
    settings: {
      entryPath: null,
      args: [],
      permissionMode: 'read-only',
      controlTimeoutMs: defaultControlTimeoutMs,
      promptTimeoutMs: defaultPromptTimeoutMs,
    },
  };

  return { kind: 'provider', draft: initial, initial, key, focusName: true };
}

export function latestEditor(catalog: Catalog, editor: Editor): Editor | undefined {
  if (editor.kind === 'member') {
    const member = catalog.members.find((item) => item.id === editor.base?.id);
    return member && editMember(member, editor.key);
  }

  const provider = catalog.providers.find((item) => item.id === editor.base?.id);
  return provider && editProvider(provider, editor.key);
}

function rebaseFields<T extends object>(initial: T, local: T, latest: T): T {
  const draft = { ...latest };

  for (const key of Object.keys(local) as Array<keyof T>) {
    const changed =
      key === 'permissionMode'
        ? (local[key] ?? 'read-only') !== (initial[key] ?? 'read-only')
        : !equalValue(local[key], initial[key]);

    if (changed) {
      draft[key] = local[key];
    }
  }

  return draft;
}

export function rebaseEditor(editor: Editor, latest: Editor): Editor {
  if (editor.kind === 'member' && latest.kind === 'member') {
    const draft = rebaseFields(editor.initial, editor.draft, latest.draft);
    const initial = memberModelConfiguration(editor.initial);
    const local = memberModelConfiguration(editor.draft);
    const configuration = equalValue(initial, local)
      ? memberModelConfiguration(latest.draft)
      : local;

    if (local.providerId !== latest.draft.providerId) {
      draft.permissionMode =
        configuration.providerId === local.providerId
          ? editor.draft.permissionMode
          : latest.draft.permissionMode;
    }

    return {
      ...latest,
      editingIdentity: editor.editingIdentity,
      draft: { ...draft, ...configuration },
    };
  }
  if (editor.kind === 'provider' && latest.kind === 'provider') {
    const draft = rebaseFields(editor.initial, editor.draft, latest.draft);
    draft.settings = rebaseFields(
      editor.initial.settings,
      editor.draft.settings,
      latest.draft.settings,
    );

    return { ...latest, draft };
  }

  throw new Error('配置类型不一致');
}

const labels: Record<string, string> = {
  name: '名称',
  description: '简介',
  avatar: '头像',
  enabled: '启用',
  sortOrder: '排序',
  instructions: '职责指令',
  kind: '类型',
  settings: '启动设置',
  permissionMode: '默认权限',
  permissionLimit: '权限上限',
};

export interface ChangeRow {
  key: string;
  label: string;
  local: string;
  latest: string;
  localChange: boolean;
}

function launcherSettings(settings: ProviderDraft['settings']) {
  const launch = { ...settings };
  delete launch.permissionMode;
  return launch;
}

function comparableFields(draft: MemberDraft | ProviderDraft): Record<string, unknown> {
  if (!('settings' in draft)) {
    return { ...draft, permissionMode: draft.permissionMode ?? 'read-only' };
  }

  return {
    ...draft,
    settings: launcherSettings(draft.settings),
    permissionLimit: draft.settings.permissionMode ?? 'read-only',
  };
}

function readable(editor: Editor, key: string): string {
  if (editor.kind === 'member' && key === 'permissionMode') {
    return permissionLabel(editor.draft.permissionMode);
  }
  if (editor.kind === 'provider' && key === 'permissionLimit') {
    return permissionLabel(editor.draft.settings.permissionMode);
  }

  if (editor.kind === 'provider' && key === 'settings') {
    const settings = launcherSettings(editor.draft.settings);
    const hidden = '（含明文凭据，已隐藏）';
    if (settings.entryPath && hasInlineCredentials(settings.entryPath)) {
      settings.entryPath = hidden;
    }
    if (settings.args?.some(hasInlineCredentials)) {
      settings.args = [hidden];
    }

    return JSON.stringify(settings, null, 2);
  }

  const fields: Record<string, unknown> = editor.draft;
  const value = fields[key];
  if (typeof value === 'boolean') {
    return value ? '已启用' : '已停用';
  }
  if (typeof value === 'string') {
    return value || '（空）';
  }

  return value == null ? '（空）' : JSON.stringify(value, null, 2);
}

export function differences(
  editor: Editor,
  latest: Editor,
  describeModel: (configuration: MemberModelConfiguration) => string,
): ChangeRow[] {
  const rows: ChangeRow[] = [];
  const kept = rebaseEditor(editor, latest);
  const localModel = editor.kind === 'member' ? memberModelConfiguration(editor.draft) : undefined;
  if (localModel && latest.kind === 'member' && kept.kind === 'member') {
    const latestModel = memberModelConfiguration(latest.draft);
    if (!equalValue(localModel, latestModel)) {
      rows.push({
        key: 'execution',
        label: '执行配置',
        local: describeModel(localModel),
        latest: describeModel(latestModel),
        localChange: !equalValue(memberModelConfiguration(kept.draft), latestModel),
      });
    }
  }

  const latestFields = comparableFields(latest.draft);
  const retainedFields = comparableFields(kept.draft);
  for (const [key, value] of Object.entries(comparableFields(editor.draft))) {
    if (localModel && key in localModel) {
      continue;
    }

    const current = latestFields[key];
    if (!equalValue(value, current)) {
      rows.push({
        key,
        label: labels[key] ?? key,
        local: readable(editor, key),
        latest: readable(latest, key),
        localChange: !equalValue(retainedFields[key], current),
      });
    }
  }

  return rows;
}
