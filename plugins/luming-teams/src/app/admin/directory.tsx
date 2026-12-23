import { useLayoutEffect, useRef, useState } from 'react';
import { Bot, Copy, ArrowUp, ArrowDown, Power, Plus, Search, Server, Trash2 } from 'lucide-react';
import type { ManagedMember, ManagedProvider } from '../../contracts/admin.ts';
import type { ProviderState } from '../../contracts/provider-state.ts';
import {
  ActionMenu,
  Avatar,
  Button,
  StatusText,
  TextField,
  type TextControlHandle,
  type ActionMenuItem,
  type FocusHandle,
} from '../ui/index.ts';
import { type AdminController, providerDiagnostic, providerOptions } from './controller.ts';
import { dirty } from './editor.ts';
import {
  distinguishModelIdentities,
  modelChoiceIndex,
  modelIdentityFromChoice,
} from './forms/index.ts';
import { modelAvailability } from './forms/model-labels.ts';
import { ConnectionStatus, ServiceTime, type ConnectionState } from './forms/service-status.tsx';

type State = ReturnType<AdminController['getState']>;

export function memberActions(
  member: ManagedMember,
  state: State,
  blocked = false,
): ActionMenuItem[] {
  const members = state.catalog?.members ?? [];
  const index = members.findIndex((item) => item.id === member.id);

  return [
    { id: 'copy', label: '复制成员', icon: <Copy />, disabled: blocked },
    { id: 'up', label: '上移', icon: <ArrowUp />, disabled: blocked || index <= 0 },
    {
      id: 'down',
      label: '下移',
      icon: <ArrowDown />,
      disabled: blocked || index >= members.length - 1,
    },
    {
      id: 'disable',
      label: '停用成员',
      icon: <Power />,
      disabled: blocked || !member.enabled,
      separatorBefore: true,
    },
    { id: 'delete', label: '删除成员', icon: <Trash2 />, tone: 'danger', disabled: blocked },
  ];
}

export function providerActions(blocked: boolean): ActionMenuItem[] {
  return [
    { id: 'delete', label: '删除提供方', icon: <Trash2 />, tone: 'danger', disabled: blocked },
  ];
}

export function ProviderIcon({
  provider,
  profile = false,
}: {
  provider: { kind: string };
  profile?: boolean;
}) {
  return (
    <span className="admin-provider-icon" data-profile={profile || undefined} aria-hidden="true">
      {provider.kind === 'deepseek-harness' ? <Bot /> : <Server />}
    </span>
  );
}

function DirectoryService({
  connection,
  service,
  unavailable,
}: {
  connection?: ConnectionState;
  service?: ProviderState;
  unavailable?: boolean;
}) {
  return (
    <small className="teams-admin-fields__directory-service">
      <ConnectionStatus connection={connection} />
      {unavailable && <StatusText tone="warning">模型已不可用</StatusText>}
      {service?.checkedAt !== undefined && (
        <span>
          最近检测 <ServiceTime timestamp={service.checkedAt} />
        </span>
      )}
      {service?.lastTaskAt !== undefined && (
        <span>
          最近成功执行 <ServiceTime timestamp={service.lastTaskAt} />
        </span>
      )}
    </small>
  );
}

function MemberRow({
  member,
  model,
  unavailable,
  state,
  controller,
}: {
  member: ManagedMember;
  model: ReturnType<typeof modelIdentityFromChoice>;
  unavailable: boolean;
  state: State;
  controller: AdminController;
}) {
  const selected = state.editor?.base?.id === member.id;
  const blocked = state.pending || Boolean(state.conflict);
  const modelTitle =
    !model.channel && model.name !== member.modelId
      ? model.name + ' · ' + member.modelId
      : model.label;
  const provider = state.catalog?.providers.find((item) => item.id === member.providerId);
  const condition = provider && providerDiagnostic(state, provider);

  return (
    <li className="admin-directory-row" data-selected={selected || undefined}>
      <button
        type="button"
        className="admin-directory-target"
        aria-current={selected ? 'true' : undefined}
        aria-description={
          !model.channel && model.compactLabel !== member.modelId
            ? '模型 ID：' + member.modelId
            : undefined
        }
        disabled={state.pending}
        onClick={() => controller.select('members', member.id)}
      >
        <Avatar avatar={member.avatar} />
        <span className="admin-directory-text">
          <strong>{member.name}</strong>
          <span title={modelTitle || undefined}>{model.compactLabel || '未选择模型'}</span>
          <DirectoryService
            connection={member.enabled ? condition?.connection : 'disabled'}
            service={condition?.service}
            unavailable={unavailable}
          />
        </span>
      </button>
      <ActionMenu
        label={member.name + '更多操作'}
        disabled={blocked}
        items={memberActions(member, state, false)}
        onAction={(action) => controller.rowAction('members', member.id, action)}
        className="admin-row-menu"
      />
    </li>
  );
}

function ProviderRow({
  provider,
  state,
  controller,
}: {
  provider: ManagedProvider;
  state: State;
  controller: AdminController;
}) {
  const selected = state.editor?.base?.id === provider.id;
  const condition = providerDiagnostic(state, provider);

  return (
    <li className="admin-directory-row" data-selected={selected || undefined}>
      <button
        type="button"
        className="admin-directory-target"
        aria-current={selected ? 'true' : undefined}
        disabled={state.pending}
        onClick={() => controller.select('providers', provider.id)}
      >
        <ProviderIcon provider={provider} />
        <span className="admin-directory-text">
          <strong>{provider.name}</strong>
          <DirectoryService connection={condition?.connection} service={condition?.service} />
        </span>
      </button>
      <ActionMenu
        label={provider.name + '更多操作'}
        items={providerActions(state.pending || Boolean(state.conflict))}
        onAction={(action) => controller.rowAction('providers', provider.id, action)}
        className="admin-row-menu"
      />
    </li>
  );
}

function directoryMembers(state: State) {
  const providers = new Map(
    state.catalog?.providers.map((provider) => {
      const options = providerOptions(state, provider.id);
      const { byId } = modelChoiceIndex(options, provider.kind);
      const { unavailable } = modelAvailability(options, provider.kind);
      return [provider.id, { kind: provider.kind, models: byId, unavailable }];
    }),
  );
  const memberModels =
    state.catalog?.members.map((member) => {
      const provider = providers.get(member.providerId);
      return {
        member,
        kind: provider?.kind,
        unavailable: provider?.unavailable(member.modelId) ?? false,
        model: modelIdentityFromChoice(
          provider?.models.get(member.modelId),
          member.modelId,
          provider?.kind,
          member.modelName,
        ),
      };
    }) ?? [];
  const channelModels = memberModels
    .filter(({ kind, model }) => kind === 'deepseek-harness' && model.channel)
    .map(({ model }) => model);

  for (const group of Map.groupBy(channelModels, ({ name }) => name).values()) {
    if (new Set(group.map(({ channel }) => channel)).size > 1) {
      for (const model of group) {
        model.compactLabel = model.label;
      }
    }
  }
  distinguishModelIdentities(channelModels);

  return memberModels;
}

export function Directory({ state, controller }: { state: State; controller: AdminController }) {
  const directory = useRef<HTMLElement>(null);
  const search = useRef<TextControlHandle>(null);
  const addButton = useRef<FocusHandle>(null);
  const previousPane = useRef(state.showPane);
  const previousSection = useRef(state.section);
  const [memberQuery, setMemberQuery] = useState('');
  const [providerQuery, setProviderQuery] = useState('');
  useLayoutEffect(() => {
    if (previousPane.current && !state.showPane && previousSection.current === state.section) {
      const selected = directory.current?.querySelector<HTMLButtonElement>(
        '.admin-directory-target[aria-current="true"]',
      );

      if (selected) {
        selected.focus();
      } else {
        addButton.current?.focus();
      }
    }
    previousPane.current = state.showPane;
    previousSection.current = state.section;
  }, [state.showPane, state.section]);
  const memberTab = state.section === 'members';
  const memberMatches = memberQuery.trim().toLocaleLowerCase();
  const providerMatches = providerQuery.trim().toLocaleLowerCase();
  const members = directoryMembers(state).filter(({ member, model }) =>
    [member.name, member.description, member.modelId, model.name, model.label].some((value) =>
      value.toLocaleLowerCase().includes(memberMatches),
    ),
  );
  const providers =
    state.catalog?.providers.filter((provider) =>
      provider.name.toLocaleLowerCase().includes(providerMatches),
    ) ?? [];
  const label = memberTab ? '添加成员' : '添加提供方';
  const setQuery = memberTab ? setMemberQuery : setProviderQuery;
  function handleClearSearch() {
    setQuery('');
    search.current?.focus();
  }

  return (
    <aside
      ref={directory}
      className="admin-directory"
      aria-label={memberTab ? '成员目录' : '提供方目录'}
    >
      <header className="admin-directory-header">
        <h1>Luming Teams</h1>
        <Button
          label={label}
          ref={addButton}
          variant="ink"
          icon={<Plus />}
          iconOnly
          onActivate={() => controller.add()}
          disabled={!state.catalog || state.pending}
        />
      </header>
      <div className="admin-directory-search">
        <Search aria-hidden="true" />
        <TextField
          ref={search}
          label={memberTab ? '搜索成员' : '搜索提供方'}
          placeholder={memberTab ? '搜索成员' : '搜索提供方'}
          value={memberTab ? memberQuery : providerQuery}
          type="search"
          onValueChange={setQuery}
        />
      </div>
      <div className="admin-directory-list" hidden={!memberTab}>
        <ul aria-label="成员">
          {members.map(({ member, model, unavailable }) => (
            <MemberRow
              key={member.id}
              member={member}
              model={model}
              unavailable={unavailable}
              state={state}
              controller={controller}
            />
          ))}
        </ul>
        {!members.length && (
          <p className="admin-directory-empty">{memberMatches ? '未找到匹配成员' : '暂无成员'}</p>
        )}
        {!members.length && memberMatches && (
          <Button label="清除搜索" variant="ghost" onActivate={handleClearSearch} />
        )}
      </div>
      <div className="admin-directory-list" hidden={memberTab}>
        <ul aria-label="提供方">
          {providers.map((provider) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              state={state}
              controller={controller}
            />
          ))}
        </ul>
        {!providers.length && (
          <p className="admin-directory-empty">
            {providerMatches ? '未找到匹配提供方' : '暂无提供方'}
          </p>
        )}
        {!providers.length && providerMatches && (
          <Button label="清除搜索" variant="ghost" onActivate={handleClearSearch} />
        )}
      </div>
    </aside>
  );
}

export function EditorMenu({ state, controller }: { state: State; controller: AdminController }) {
  const editor = state.editor;
  if (!editor?.base) {
    return null;
  }

  const blocked = state.pending || dirty(editor) || Boolean(state.conflict);
  const label = editor.kind === 'member' ? '成员更多操作' : '提供方更多操作';
  const items =
    editor.kind === 'member'
      ? memberActions(editor.base, state, blocked)
      : providerActions(blocked);

  return <ActionMenu label={label} items={items} onAction={(id) => controller.editorAction(id)} />;
}
