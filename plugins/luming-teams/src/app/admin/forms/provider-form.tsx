import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronRight, CircleAlert, Circle, RefreshCw } from 'lucide-react';
import {
  hasInlineCredentials,
  type Member,
  type ProviderDraft,
} from '../../../contracts/configuration.ts';
import type { ProviderOption } from '../../../contracts/provider.ts';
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
  onChange: (value: ProviderDraft) => void;
  members: readonly Member[];
  connection?: 'unknown' | 'ready' | 'failed';
  diagnosticMessage?: string;
  options: readonly ProviderOption[];
  onTest: () => Promise<void>;
  onRefresh: () => Promise<void>;
  disabled?: boolean;
  launchLocked?: boolean;
  creating?: boolean;
  focusName?: boolean;
  onOpenMember?: (id: string) => void;
  diagnosticsDisabled?: boolean;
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
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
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
      required
      error={Number.isFinite(value) ? undefined : '请输入 0.001～2147483.647 秒，最多三位小数。'}
    />
  );
}

function ConnectionStatus({ connection }: { connection: ProviderFormProps['connection'] }) {
  if (connection === 'ready') {
    return (
      <StatusText tone="success" className="teams-admin-fields__diagnostic-state">
        <CheckCircle2 aria-hidden="true" />
        已连接
      </StatusText>
    );
  }
  if (connection === 'failed') {
    return (
      <StatusText tone="danger" className="teams-admin-fields__diagnostic-state">
        <CircleAlert aria-hidden="true" />
        连接失败
      </StatusText>
    );
  }

  return (
    <StatusText className="teams-admin-fields__diagnostic-state">
      <Circle aria-hidden="true" />
      尚未检测
    </StatusText>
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
    ? '留空自动定位 DeepSeek Harness，或填写可信的绝对路径。'
    : '填写受信任的本机只读 ACP 适配器绝对路径。';

  return (
    <TextField
      label={isDsh ? '启动文件' : '启动程序'}
      value={value.settings.entryPath ?? ''}
      error={hasInlineCredentials(value.settings.entryPath ?? '') ? credentialError : undefined}
      required={!isDsh}
      placeholder={isDsh ? '自动定位' : '绝对路径'}
      description={launchLocked ? '已有会话或任务记录，无法更改启动配置。' : pathDescription}
      onValueChange={(entryPath) =>
        onChange({ ...value, settings: { ...value.settings, entryPath: entryPath || null } })
      }
      disabled={disabled || launchLocked}
    />
  );
}

function AvailableModels({
  kind,
  options,
  members,
  onOpenMember,
  onRefresh,
  disabled,
  busy,
  error,
  connection,
  diagnosticMessage,
}: Pick<
  ProviderFormProps,
  'options' | 'members' | 'onOpenMember' | 'disabled' | 'connection' | 'diagnosticMessage'
> & {
  kind: ProviderDraft['kind'];
  onRefresh: () => void;
  busy: boolean;
  error: string;
}) {
  const models = options.find((option) => option.id === 'model')?.choices;

  return (
    <section className="teams-admin-fields__section">
      <div className="teams-admin-fields__section-heading">
        <h3>可用模型</h3>
        <Button
          label="刷新模型"
          icon={<RefreshCw />}
          busy={busy}
          disabled={disabled}
          onActivate={onRefresh}
        />
      </div>
      {kind === 'acp' && (
        <p className="teams-admin-fields__notice">
          请使用受信任的只读适配器。刷新模型可能在适配器中留下诊断会话。
        </p>
      )}
      {(error || diagnosticMessage) && (
        <p className="teams-admin-fields__notice" role="status">
          <StatusText tone={error || connection === 'failed' ? 'danger' : 'muted'}>
            {error || diagnosticMessage}
          </StatusText>
        </p>
      )}
      {models?.length ? (
        <div className="teams-admin-fields__model-list">
          {models.map((model) => (
            <div className="teams-admin-fields__model-row" key={model.value}>
              <span className="teams-admin-fields__model-name">{model.name || model.value}</span>
              <RelatedMembers
                members={members.filter((member) => member.modelId === model.value)}
                onOpenMember={onOpenMember}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="teams-admin-fields__notice">
          <StatusText>{models ? '未返回可用模型。' : '尚未读取模型。'}</StatusText>
        </p>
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

export function ProviderForm({
  value,
  onChange,
  members,
  connection,
  diagnosticMessage,
  options,
  onTest,
  onRefresh,
  disabled,
  launchLocked,
  creating,
  focusName,
  onOpenMember,
  diagnosticsDisabled,
}: ProviderFormProps) {
  const [pending, setPending] = useState<'test' | 'refresh'>();
  const [error, setError] = useState('');
  const name = useRef<TextControlHandle>(null);
  useEffect(() => {
    if (focusName) {
      name.current?.focus();
      name.current?.select();
    }
  }, [focusName]);

  const isDsh = value.kind === 'deepseek-harness';
  const controlsDisabled = disabled || creating || diagnosticsDisabled || pending !== undefined;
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

  async function runDiagnostic(action: 'test' | 'refresh') {
    setPending(action);
    setError('');
    try {
      if (action === 'test') {
        await onTest();
      } else {
        await onRefresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '提供方诊断失败。');
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="teams-admin-fields teams-admin-fields--provider">
      <TextField
        ref={name}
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
                settings: { ...value.settings, entryPath: null, args: [] },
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
            disabled={disabled || launchLocked}
          />
        </>
      )}
      <div className="teams-admin-fields__static-row">
        <span>连接状态</span>
        <div className="teams-admin-fields__row-action" role="status">
          <ConnectionStatus connection={connection} />
          <Button
            label="测试连接"
            disabled={controlsDisabled}
            busy={pending === 'test'}
            onActivate={() => void runDiagnostic('test')}
          />
        </div>
      </div>
      {(creating || diagnosticsDisabled) && (
        <div className="teams-admin-fields__message">
          <StatusText>保存配置后可以测试连接和刷新模型。</StatusText>
        </div>
      )}
      {isDsh && (
        <>
          <div className="teams-admin-fields__static-row">
            <span>会话存储</span>
            <span>与 DeepSeek Harness 共享</span>
          </div>
          <div className="teams-admin-fields__static-row">
            <span>权限模式</span>
            <span>只读</span>
          </div>
        </>
      )}

      <AvailableModels
        kind={value.kind}
        options={options}
        members={members}
        onOpenMember={onOpenMember}
        onRefresh={() => void runDiagnostic('refresh')}
        disabled={controlsDisabled}
        busy={pending === 'refresh'}
        error={error}
        connection={connection}
        diagnosticMessage={diagnosticMessage}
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
