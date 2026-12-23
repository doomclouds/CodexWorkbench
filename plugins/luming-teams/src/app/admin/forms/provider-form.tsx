import { useState, type ReactNode, type Ref } from 'react';
import { ChevronRight, RefreshCw } from 'lucide-react';
import type { ManagedMember } from '../../../contracts/admin.ts';
import {
  hasInlineCredentials,
  type Member,
  type ProviderDraft,
} from '../../../contracts/configuration.ts';
import type { ProviderOption } from '../../../contracts/provider.ts';
import type { ProviderState } from '../../../contracts/provider-state.ts';
import { modelChoices, modelAvailability } from './model-labels.ts';
import { raisesWorkspaceWrite } from '../../../contracts/permissions.ts';
import { permissionOptions } from '../permission-labels.ts';
import {
  ConnectionStatus,
  ServiceTime,
  ServiceTimes,
  type ConnectionState,
} from './service-status.tsx';
import {
  Avatar,
  Button,
  Select,
  StatusText,
  TextArea,
  TextField,
  type TextControlHandle,
} from '../../ui/index.ts';

const credentialError = '启动设置不能包含明文凭据，请在适配器中单独配置。';

export interface ProviderFormProps {
  value: ProviderDraft;
  initial: ProviderDraft;
  onChange: (value: ProviderDraft) => void;
  members: readonly ManagedMember[];
  connection?: ConnectionState;
  service?: ProviderState;
  diagnosticMessage?: string;
  options: readonly ProviderOption[];
  onTest: () => Promise<void>;
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  launchLocked?: boolean;
  creating?: boolean;
  nameRef: Ref<TextControlHandle>;
  nameError?: string;
  onOpenMember?: (id: string) => void;
  maintaining?: boolean;
  diagnosticsDisabled?: boolean;
  credentials?: ReactNode;
}

const providerTypes = [
  { id: 'deepseek-harness', label: 'DeepSeek Harness' },
  { id: 'acp', label: '本机 ACP' },
];

function TimeoutField({
  label,
  value,
  onChange,
  disabled,
  dshStartup,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  dshStartup?: boolean;
}) {
  const [entry, setEntry] = useState<{ raw: string; value: number }>();
  const formatted = Number.isFinite(value) ? String(value / 1000) : '';
  const raw = entry && Object.is(entry.value, value) ? entry.raw : formatted;

  function handleChange(input: string) {
    let millis = Number.NaN;
    if (/^\d+(?:\.\d{0,3})?$/.test(input)) {
      const [whole, fraction = ''] = input.split('.');
      const parsed = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'));
      if (parsed >= 1 && parsed <= 2147483647) {
        millis = parsed;
      }
    }
    setEntry({ raw: input, value: millis });
    onChange(millis);
  }

  return (
    <TextField
      label={label}
      value={raw}
      onValueChange={handleChange}
      disabled={disabled}
      description={dshStartup ? '受管 DSH 启动握手至少等待 60 秒。' : undefined}
      required
      error={Number.isFinite(value) ? undefined : '请输入 0.001～2147483.647 秒，最多三位小数。'}
    />
  );
}

function ConnectionCheck({
  connection,
  service,
  diagnosticMessage,
  launchLocked,
  disabled,
  error,
  busy,
  onTest,
}: Pick<
  ProviderFormProps,
  'connection' | 'service' | 'diagnosticMessage' | 'launchLocked' | 'disabled'
> & {
  error?: string;
  busy: boolean;
  onTest: () => void;
}) {
  const message = error ?? diagnosticMessage;
  let tone: 'warning' | 'danger' | 'muted' = connection === 'failed' || error ? 'danger' : 'muted';
  if (connection === 'auth' || connection === 'partial') {
    tone = 'warning';
  }

  return (
    <section className="teams-admin-fields__service" role="status">
      <div className="teams-admin-fields__service-heading">
        <div className="teams-admin-fields__service-title">
          <h3>服务状态</h3>
          <ConnectionStatus connection={busy ? 'checking' : connection} />
        </div>
        <Button
          label="重新检测"
          disabled={disabled}
          busy={busy}
          retainFocusWhileBusy
          onActivate={onTest}
        />
      </div>
      <ServiceTimes service={service} />
      {message && (
        <div className="teams-admin-fields__service-message">
          <p className="teams-admin-fields__notice">
            <StatusText tone={tone}>{message}</StatusText>
          </p>
          {launchLocked && connection === 'failed' && (
            <p className="teams-admin-fields__notice">
              若启动文件已移走，可恢复原路径的文件后重新检测。必须更换路径时，返回目录添加提供方并检测服务。打开原成员，使用「复制成员」，在副本中选择新提供方和模型并保存。旧成员和历史保留。
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function LauncherField({
  value,
  onChange,
  disabled,
  launchLocked,
}: Pick<ProviderFormProps, 'value' | 'onChange' | 'disabled' | 'launchLocked'>) {
  const isDsh = value.kind === 'deepseek-harness';
  const pathDescription = isDsh
    ? '留空自动定位 DeepSeek Harness。自定义脚本请填写绝对路径，并单独配置认证。'
    : '填写受信任的本机只读 ACP 适配器绝对路径。';
  const entryPath = value.settings.entryPath ?? '';
  const field = {
    label: isDsh ? '启动文件' : '启动程序',
    value: entryPath,
    error: hasInlineCredentials(entryPath) ? credentialError : undefined,
    required: !isDsh,
    placeholder: isDsh ? '自动定位' : '绝对路径',
    description: launchLocked
      ? '已有会话或任务记录，启动配置已锁定。可选中复制完整路径。'
      : pathDescription,
    onValueChange: (entryPath: string) =>
      onChange({ ...value, settings: { ...value.settings, entryPath: entryPath || null } }),
    disabled,
  };

  return launchLocked ? (
    <TextArea {...field} className="teams-admin-fields__locked-path" rows={3} readOnly />
  ) : (
    <TextField {...field} />
  );
}

function displayedModels(
  options: readonly ProviderOption[],
  kind: ProviderDraft['kind'],
  members: readonly ManagedMember[],
  service?: ProviderState,
) {
  const current = options.find((option) => option.id === 'model')?.choices ?? [];
  const { confirmed, unavailable } = modelAvailability(options, kind);
  const referenced = new Set(members.map((member) => member.modelId));
  const historical = new Map<string, { value: string; name: string; group?: string }>();
  for (const { id, name, channel } of service?.models ?? []) {
    if (!confirmed.has(id) && (!unavailable(id) || referenced.has(id))) {
      historical.set(id, { value: id, name, group: channel });
    }
  }
  for (const { modelId, modelName } of members) {
    if (unavailable(modelId) && !historical.has(modelId)) {
      historical.set(modelId, { value: modelId, name: modelName ?? modelId });
    }
  }
  const choices = [...current, ...historical.values()];

  return modelChoices([{ id: 'model', currentValue: '', choices }], kind).map((model) => ({
    ...model,
    confirmed: confirmed.has(model.id),
    unavailable: unavailable(model.id),
  }));
}

function ModelCounts({
  count,
  uncertain,
  unavailable,
  stale,
}: {
  count: number;
  uncertain: number;
  unavailable: number;
  stale: boolean;
}) {
  return (
    <div className="teams-admin-fields__model-counts">
      <span>
        {stale ? '上次获取' : '本次获取'} {count - uncertain - unavailable} 个模型
      </span>
      {uncertain > 0 && <StatusText tone="warning">{uncertain} 个待确认</StatusText>}
      {unavailable > 0 && <StatusText tone="warning">{unavailable} 个模型已不可用</StatusText>}
    </div>
  );
}

function ModelRefreshSummary({
  service,
  count,
  uncertain,
  unavailable,
  busy,
  error,
  savedConfiguration,
  previousResult,
}: {
  service?: ProviderState;
  count: number;
  uncertain: number;
  unavailable: number;
  busy: boolean;
  error?: string;
  savedConfiguration?: boolean;
  previousResult: boolean;
}) {
  const { refreshedAt, attemptedAt, completeAt } = service ?? {};
  const failed =
    Boolean(error) ||
    (attemptedAt !== undefined && (refreshedAt === undefined || attemptedAt > refreshedAt));
  const stale = busy || failed || savedConfiguration || previousResult;
  const hasRead = refreshedAt !== undefined || count > 0;

  return (
    <div className="teams-admin-fields__model-summary" role="status">
      {busy ? (
        <StatusText tone="link">
          {hasRead ? '正在刷新模型，保留上次读取结果。' : '正在读取模型…'}
        </StatusText>
      ) : (
        <>
          {error && <StatusText tone="danger">{error}</StatusText>}
          {failed && (
            <StatusText tone="warning">
              {hasRead
                ? '本次刷新未取得结果，保留上次读取结果。'
                : '本次刷新未取得模型，请重新刷新。'}
            </StatusText>
          )}
        </>
      )}
      {savedConfiguration && <StatusText>以下为已保存配置的模型清单。</StatusText>}
      {hasRead && (
        <ModelCounts count={count} uncertain={uncertain} unavailable={unavailable} stale={stale} />
      )}
      {refreshedAt !== undefined && (
        <div className="teams-admin-fields__service-times">
          <span>
            最近读取 <ServiceTime timestamp={refreshedAt} />
          </span>
          <span>
            上次完整更新{' '}
            {completeAt === undefined ? '暂无' : <ServiceTime timestamp={completeAt} />}
          </span>
        </div>
      )}
    </div>
  );
}

function AvailableModels({
  kind,
  options,
  service,
  connection,
  members,
  onOpenMember,
  onRefresh,
  disabled,
  busy,
  error,
  savedConfiguration,
}: Pick<
  ProviderFormProps,
  'options' | 'service' | 'connection' | 'members' | 'onOpenMember' | 'disabled'
> & {
  kind: ProviderDraft['kind'];
  onRefresh: () => void;
  busy: boolean;
  error?: string;
  savedConfiguration?: boolean;
}) {
  const models = displayedModels(options, kind, members, service);
  const groups = Map.groupBy(models, (model) => model.channel ?? '');
  const grouped = models.some((model) => model.channel);
  const uncertain = models.filter((model) => !model.confirmed && !model.unavailable).length;
  const unavailable = models.filter((model) => model.unavailable).length;
  const previousResult = ['checking', 'auth', 'failed', 'disabled'].includes(connection ?? '');

  return (
    <section className="teams-admin-fields__section">
      <div className="teams-admin-fields__section-heading">
        <h3>可用模型</h3>
        <Button
          label="刷新模型"
          icon={<RefreshCw />}
          busy={busy}
          disabled={disabled}
          retainFocusWhileBusy
          onActivate={onRefresh}
        />
      </div>
      {kind === 'acp' && (
        <p className="teams-admin-fields__notice">
          请使用受信任的只读适配器。刷新模型可能在适配器中留下诊断会话。
        </p>
      )}
      <ModelRefreshSummary
        service={service}
        count={models.length}
        uncertain={uncertain}
        unavailable={unavailable}
        busy={busy}
        error={error}
        savedConfiguration={savedConfiguration}
        previousResult={previousResult}
      />
      {models.length > 0 ? (
        <div className="teams-admin-fields__model-list" data-grouped={grouped || undefined}>
          {Array.from(groups, ([channel, group]) => {
            const groupName = channel || '其他模型';
            const duplicates = Map.groupBy(group, (model) => model.name);
            return (
              <section
                className="teams-admin-fields__model-group"
                aria-label={grouped ? groupName : undefined}
                key={channel}
              >
                {grouped && (
                  <div className="teams-admin-fields__model-group-heading">
                    <h4>{groupName}</h4>
                    <span>{group.filter((model) => !model.unavailable).length} 个模型</span>
                  </div>
                )}
                {group.map((model) => (
                  <div
                    className="teams-admin-fields__model-row"
                    key={model.id}
                    data-unconfirmed={!model.confirmed || undefined}
                  >
                    <div className="teams-admin-fields__model-description">
                      <span
                        className="teams-admin-fields__model-name"
                        title={model.channel ?? model.id}
                      >
                        {model.channel ? model.name : model.label}
                      </span>
                      {!model.confirmed && (
                        <StatusText
                          tone="warning"
                          className="teams-admin-fields__model-unconfirmed"
                        >
                          {model.unavailable ? '模型已不可用' : '待确认'}
                        </StatusText>
                      )}
                    </div>
                    <RelatedMembers
                      members={members.filter((member) => member.modelId === model.id)}
                      onOpenMember={onOpenMember}
                    />
                    {(model.abbreviated ||
                      (model.channel && duplicates.get(model.name)!.length > 1)) && (
                      <span className="teams-admin-fields__model-id">{model.id}</span>
                    )}
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        !busy && (
          <p className="teams-admin-fields__notice">
            <StatusText>
              {service?.refreshedAt !== undefined || options.some((option) => option.id === 'model')
                ? '未返回可用模型。'
                : '尚未读取模型。'}
            </StatusText>
          </p>
        )
      )}
    </section>
  );
}

function RelatedMembers({
  members,
  onOpenMember,
}: Pick<ProviderFormProps, 'members' | 'onOpenMember'>) {
  return (
    <div className="teams-admin-fields__related">
      {members.map((member) =>
        onOpenMember ? (
          <Button
            key={member.id}
            icon={<Avatar avatar={member.avatar} />}
            variant="ghost"
            iconOnly
            label={member.name}
            onActivate={() => onOpenMember(member.id)}
          />
        ) : (
          <Avatar key={member.id} avatar={member.avatar} label={member.name} />
        ),
      )}
    </div>
  );
}

function ProviderPermission({
  value,
  initial,
  onChange,
  members,
  disabled,
}: Pick<ProviderFormProps, 'value' | 'initial' | 'onChange' | 'members' | 'disabled'>) {
  if (value.kind !== 'deepseek-harness') {
    return (
      <div className="teams-admin-fields__static-row">
        <span>权限上限</span>
        <span>只读</span>
      </div>
    );
  }

  const raising = raisesWorkspaceWrite(initial, value);

  return (
    <>
      <Select
        label="权限上限"
        value={value.settings.permissionMode ?? 'read-only'}
        disabled={disabled}
        options={permissionOptions}
        description="允许成员选择的最高权限。保存后下次执行生效，切换权限时创建新会话。正在执行的任务沿用启动权限。"
        onValueChange={(permissionMode) =>
          onChange({
            ...value,
            settings: {
              ...value.settings,
              permissionMode:
                permissionMode === 'workspace-write' ? 'workspace-write' : 'read-only',
            },
          })
        }
      />
      {raising && (
        <div className="teams-admin-fields__message" role="status">
          <StatusText tone="warning">{permissionImpact(members, value.enabled)}</StatusText>
        </div>
      )}
    </>
  );
}

function permissionImpact(members: readonly Member[], enabled: boolean) {
  const writers = members.filter((member) => member.permissionMode === 'workspace-write');
  const active = writers.filter((member) => member.enabled).map((member) => member.name);
  const inactive = writers.filter((member) => !member.enabled).map((member) => member.name);

  return [
    active.length
      ? `${enabled ? '保存后' : '保存并启用提供方后'}，${active.length} 位已启用成员将恢复工作区可写资格（${active.join('、')}）。`
      : '没有已启用的成员会恢复写权限。',
    inactive.length
      ? `另有 ${inactive.length} 位已停用成员（${inactive.join('、')}），启用后才可执行。`
      : '',
    '其他关联成员的权限不变。每次任务仍须显式授权才能写入工作区。',
  ].join('');
}

export function ProviderForm({
  value,
  initial,
  onChange,
  members,
  connection,
  service,
  diagnosticMessage,
  options,
  onTest,
  onRefresh,
  disabled,
  launchLocked,
  creating,
  nameRef,
  nameError,
  onOpenMember,
  diagnosticsDisabled,
  maintaining,
  credentials,
}: ProviderFormProps) {
  const [pending, setPending] = useState<'test' | 'refresh'>();
  const [error, setError] = useState<{
    action: 'test' | 'refresh';
    draft: ProviderDraft;
    message: string;
  }>();

  const isDsh = value.kind === 'deepseek-harness';
  const unavailable = disabled || creating || diagnosticsDisabled;
  const controlsDisabled = unavailable || maintaining || !value.enabled;
  const entryField = (
    <LauncherField
      value={value}
      onChange={onChange}
      disabled={disabled}
      launchLocked={launchLocked}
    />
  );

  function changeSettings(settings: Partial<ProviderDraft['settings']>) {
    onChange({ ...value, settings: { ...value.settings, ...settings } });
  }

  function errorFor(action: 'test' | 'refresh') {
    return error?.draft === value && error.action === action ? error.message : undefined;
  }

  async function runDiagnostic(action: 'test' | 'refresh') {
    setPending(action);
    setError(undefined);
    try {
      if (action === 'test') {
        await onTest();
      } else {
        await onRefresh();
      }
    } catch (cause) {
      setError({
        action,
        draft: value,
        message: cause instanceof Error ? cause.message : '提供方诊断失败。',
      });
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="teams-admin-fields teams-admin-fields--provider">
      <TextField
        ref={nameRef}
        error={nameError}
        required
        label="名称"
        value={value.name}
        disabled={disabled}
        onValueChange={(name) => onChange({ ...value, name })}
      />
      {creating && (
        <div className="teams-admin-fields__pair">
          <Select
            label="类型"
            value={value.kind}
            options={providerTypes}
            disabled={disabled}
            onValueChange={(kind) =>
              onChange({
                ...value,
                kind: kind === 'deepseek-harness' ? 'deepseek-harness' : 'acp',
                settings: {
                  ...value.settings,
                  entryPath: null,
                  args: [],
                  permissionMode: 'read-only',
                },
              })
            }
          />
        </div>
      )}
      {!isDsh && (
        <>
          <div className="teams-admin-fields__static-row">
            <span>协议</span>
            <span>ACP · 本机</span>
          </div>
          {entryField}
          <TextArea
            label="启动参数"
            error={value.settings.args?.some(hasInlineCredentials) ? credentialError : undefined}
            rows={3}
            value={value.settings.args?.join('\n') ?? ''}
            placeholder="每行一个参数"
            description="每行作为独立参数传递，请勿填写密钥。"
            onValueChange={(input) => changeSettings({ args: input ? input.split('\n') : [] })}
            disabled={disabled}
            readOnly={launchLocked}
          />
        </>
      )}
      {credentials}
      <ConnectionCheck
        connection={connection}
        service={diagnosticsDisabled ? undefined : service}
        diagnosticMessage={diagnosticMessage}
        launchLocked={launchLocked}
        disabled={controlsDisabled || pending === 'refresh'}
        error={errorFor('test')}
        busy={pending === 'test'}
        onTest={() => void runDiagnostic('test')}
      />
      {(creating || diagnosticsDisabled) && (
        <div className="teams-admin-fields__message">
          <StatusText>保存配置后可以重新检测和刷新模型。</StatusText>
        </div>
      )}
      {isDsh && (
        <>
          <div className="teams-admin-fields__static-row">
            <span>会话存储</span>
            <span>与 DeepSeek Harness 共享</span>
          </div>
        </>
      )}
      <ProviderPermission
        value={value}
        initial={initial}
        onChange={onChange}
        members={members}
        disabled={disabled}
      />

      <AvailableModels
        kind={value.kind}
        options={options}
        service={service}
        connection={connection}
        members={members}
        onOpenMember={onOpenMember}
        onRefresh={() => void runDiagnostic('refresh')}
        disabled={controlsDisabled || pending === 'test'}
        busy={pending === 'refresh'}
        error={errorFor('refresh')}
        savedConfiguration={!creating && diagnosticsDisabled}
      />
      <details className="teams-admin-fields__advanced">
        <summary>
          <span>高级配置</span>
          <ChevronRight aria-hidden="true" />
        </summary>
        <div className="teams-admin-fields__advanced-body">
          {isDsh && entryField}
          <TimeoutField
            label="控制超时（秒）"
            value={value.settings.controlTimeoutMs}
            onChange={(controlTimeoutMs) => changeSettings({ controlTimeoutMs })}
            disabled={disabled}
            dshStartup={isDsh}
          />
          <TimeoutField
            label="任务超时（秒）"
            value={value.settings.promptTimeoutMs}
            onChange={(promptTimeoutMs) => changeSettings({ promptTimeoutMs })}
            disabled={disabled}
          />
        </div>
      </details>
      <section className="teams-admin-fields__static-row teams-admin-fields__relations">
        <h3>关联成员</h3>
        {members.length ? (
          <RelatedMembers members={members} onOpenMember={onOpenMember} />
        ) : (
          <StatusText>暂无关联成员</StatusText>
        )}
      </section>
    </div>
  );
}
