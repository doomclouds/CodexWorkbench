import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ArrowUpRight, ChevronRight, RefreshCw } from 'lucide-react';
import type { MemberDraft, ProviderConfiguration } from '../../../contracts/configuration.ts';
import type { ProviderOption } from '../../../contracts/provider.ts';
import type { ProviderState } from '../../../contracts/provider-state.ts';
import {
  Button,
  Select,
  StatusText,
  TextArea,
  TextField,
  type FocusHandle,
  type SelectOption,
  type TextControlHandle,
} from '../../ui/index.ts';
import {
  effortChoices,
  effortLabel,
  inheritEffortLabel,
  modelChoiceIndex,
  modelIdentityFromChoice,
} from './model-labels.ts';
import { ConnectionStatus, ServiceTimes, type ConnectionState } from './service-status.tsx';
import { allowsWorkspaceWrite, permissionOptions } from '../permission-labels.ts';

type DiscoveredOptions = readonly ProviderOption[];

export interface MemberFormProps {
  value: MemberDraft;
  savedName?: string;
  onChange: (value: MemberDraft) => void;
  providers: readonly ProviderConfiguration[];
  options: DiscoveredOptions;
  onDiscover: (providerId: string, modelId?: string) => Promise<DiscoveredOptions | undefined>;
  disabled?: boolean;
  providerLocked?: boolean;
  selectionIssue?: 'pending' | 'model' | 'effort' | 'retired';
  unavailable: boolean;
  editingIdentity?: boolean;
  nameRef: Ref<TextControlHandle>;
  nameError?: string;
  connection?: ConnectionState;
  service?: ProviderState;
  onOpenProvider: (id: string) => void;
}

function modelDescription(
  models: readonly SelectOption[],
  id: string,
  refreshed: boolean,
  unavailable: boolean,
) {
  if (unavailable) {
    return '模型已不可用，请重新选择模型。';
  }
  if (!id) {
    return undefined;
  }

  const model = models.find((item) => item.id === id);
  if (!model && (refreshed || models.length)) {
    return '提供方未列出已保存的模型，请核对。';
  }

  return undefined;
}

function modelPlaceholder(hasModels: boolean, refreshed: boolean) {
  if (hasModels) {
    return '请选择模型';
  }

  return refreshed ? '提供方未列出可选模型' : '请刷新并选择模型';
}

function modelSelectionError(issue: MemberFormProps['selectionIssue'], unavailable: boolean) {
  if (issue === 'retired') {
    return '原渠道已停用，请重新选择模型。';
  }
  if (issue === 'model' && unavailable) {
    return '模型已不可用，请重新选择模型。';
  }

  return issue === 'model' ? '提供方未列出该模型，请重新选择或刷新模型。' : undefined;
}

function modelFeedback(
  models: readonly SelectOption[],
  id: string,
  refreshed: boolean,
  issue: MemberFormProps['selectionIssue'],
  unavailable: boolean,
) {
  const error = modelSelectionError(issue, unavailable);
  return error ? { error } : { description: modelDescription(models, id, refreshed, unavailable) };
}

function ModelFields({
  value,
  models,
  modelName,
  onChange,
  options,
  onDiscover,
  disabled,
  selectionIssue,
  unavailable,
}: Pick<
  MemberFormProps,
  'value' | 'onChange' | 'options' | 'onDiscover' | 'disabled' | 'selectionIssue'
> & { models: readonly SelectOption[]; modelName?: string; unavailable: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refreshed, setRefreshed] = useState(false);
  const modelControl = useRef<FocusHandle>(null);
  const refreshButton = useRef<FocusHandle>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const focusModel = useRef(false);
  const active = useRef(true);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (error && (refreshButton.current?.isFocused() || modelControl.current?.isFocused())) {
      feedback.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [error]);

  useLayoutEffect(() => {
    if (pending || !focusModel.current) {
      return;
    }

    focusModel.current = false;
    const canChooseModel = !disabled && models.length > 0;
    if (canChooseModel && !value.modelId && refreshButton.current?.isFocused()) {
      modelControl.current?.focus();
    }
  }, [pending, disabled, value.modelId, models.length]);

  const inheritId = 'inherit';
  const explicitId = (choice: string) => 'choice:' + choice;
  const effort = value.reasoningEffort;
  const selectableModelId = selectionIssue === 'retired' ? '' : value.modelId;
  const modelFeedbackProps = modelFeedback(
    models,
    value.modelId,
    refreshed,
    selectionIssue,
    unavailable,
  );
  const efforts = selectableModelId
    ? effortChoices(options).map(({ id, label }) => ({ id: explicitId(id), label }))
    : [];

  const missingEffort =
    !selectionIssue && effort != null && !efforts.some((item) => item.id === explicitId(effort));

  async function refresh(modelId?: string, refreshModels = false) {
    setPending(true);
    setError('');
    try {
      if (refreshModels) {
        const discovered = await onDiscover(value.providerId);
        if (!active.current || !discovered) {
          return;
        }

        const models = discovered.find((option) => option.id === 'model');
        setRefreshed(true);
        if (!modelId) {
          focusModel.current = Boolean(models?.choices.length);
          return;
        }
        if (
          models?.currentValue === modelId ||
          !models?.choices.some((choice) => choice.value === modelId)
        ) {
          return;
        }
      }
      await onDiscover(value.providerId, modelId);
    } catch (cause) {
      if (active.current) {
        setError(cause instanceof Error ? cause.message : '无法读取提供方选项。');
      }
    } finally {
      if (active.current) {
        setPending(false);
      }
    }
  }

  function handleModelChange(modelId: string) {
    onChange({ ...value, modelId });
    return void refresh(modelId);
  }

  return (
    <div className="teams-admin-fields__pair">
      <div className="teams-admin-fields__model">
        <Select
          ref={modelControl}
          required
          label="模型"
          options={models}
          value={value.modelId}
          unlistedLabel={modelName}
          placeholder={modelPlaceholder(models.length > 0, refreshed)}
          {...modelFeedbackProps}
          disabled={disabled || !value.providerId || !models.length}
          busy={pending && models.length > 0}
          onValueChange={handleModelChange}
        />
        <Button
          ref={refreshButton}
          variant="ghost"
          icon={<RefreshCw />}
          iconOnly
          label="刷新模型"
          busy={pending}
          retainFocusWhileBusy
          disabled={disabled || !value.providerId}
          onActivate={() => void refresh(selectableModelId || undefined, true)}
        />
        {error && (
          <div ref={feedback} className="teams-admin-fields__message" role="alert">
            <StatusText tone="danger">{error}</StatusText>
          </div>
        )}
      </div>
      <Select
        label="推理强度"
        description={
          options.length && missingEffort && !pending
            ? '当前模型尚未确认支持原推理强度，请核对后选择。'
            : undefined
        }
        error={
          selectionIssue === 'effort' && !pending
            ? '原强度尚未确认可用。请重新选择推理强度，或选择「沿用会话配置」。'
            : undefined
        }
        value={value.reasoningEffort == null ? inheritId : explicitId(value.reasoningEffort)}
        unlistedLabel={effortLabel(effort ?? '')}
        options={[{ id: inheritId, label: inheritEffortLabel }, ...efforts]}
        disabled={disabled || pending || !selectableModelId || unavailable}
        onValueChange={(id) =>
          onChange({
            ...value,
            reasoningEffort: id === inheritId ? null : id.slice('choice:'.length),
          })
        }
      />
    </div>
  );
}

function MemberPermission({
  provider,
  value,
  onChange,
  disabled,
}: Pick<MemberFormProps, 'value' | 'onChange' | 'disabled'> & {
  provider?: ProviderConfiguration;
}) {
  if (!provider) {
    return null;
  }
  if (allowsWorkspaceWrite(provider)) {
    return (
      <Select
        label="默认权限"
        value={value.permissionMode ?? 'read-only'}
        disabled={disabled}
        options={permissionOptions}
        description="保存后下次执行生效。切换权限时创建新会话，正在执行的任务沿用启动权限。"
        onValueChange={(permissionMode) =>
          onChange({
            ...value,
            permissionMode: permissionMode === 'workspace-write' ? 'workspace-write' : 'read-only',
          })
        }
      />
    );
  }

  return (
    <div className="teams-admin-fields__static-row teams-admin-fields__permission">
      <span>实际权限</span>
      <div className="teams-admin-fields__permission-details">
        <span>只读</span>
        {value.permissionMode === 'workspace-write' ? (
          <StatusText tone="warning">
            提供方权限上限为只读，已保留成员原默认权限为工作区可读写。
          </StatusText>
        ) : (
          <StatusText>提供方仅允许只读访问。</StatusText>
        )}
      </div>
    </div>
  );
}

export function MemberForm({
  savedName,
  value,
  onChange,
  providers,
  options,
  onDiscover,
  disabled,
  providerLocked,
  selectionIssue,
  unavailable,
  editingIdentity,
  nameRef,
  nameError,
  connection,
  service,
  onOpenProvider,
}: MemberFormProps) {
  const selectedProvider = providers.find((provider) => provider.id === value.providerId);
  const models = modelChoiceIndex(options, selectedProvider?.kind);
  const identity = modelIdentityFromChoice(
    models.byId.get(value.modelId),
    value.modelId,
    selectedProvider?.kind,
    savedName,
  );
  const unconfirmed = service?.models.some(
    (model) => model.id === value.modelId && !model.confirmed && !models.byId.has(value.modelId),
  );
  const description =
    selectedProvider?.kind === 'acp' ? '读取模型和推理选项可能留下诊断会话。' : undefined;

  return (
    <div className="teams-admin-fields teams-admin-fields--member">
      {editingIdentity && (
        <>
          <TextField
            ref={nameRef}
            error={nameError}
            label="职位名称"
            value={value.name}
            onValueChange={(name) => onChange({ ...value, name })}
            disabled={disabled}
            required
          />
          <TextField
            label="职责简介"
            value={value.description ?? ''}
            disabled={disabled}
            onValueChange={(description) => onChange({ ...value, description })}
          />
        </>
      )}
      <TextArea
        label="职责指令"
        rows={4}
        value={value.instructions}
        onValueChange={(instructions) => onChange({ ...value, instructions })}
        disabled={disabled}
        required
      />
      <div className="teams-admin-fields__section-heading teams-admin-fields__execution">
        <h3>执行配置</h3>
        {selectedProvider && (
          <div className="teams-admin-fields__provider-links">
            <ConnectionStatus connection={connection} />
            <Button
              variant="ghost"
              icon={<ArrowUpRight />}
              label="查看提供方"
              disabled={disabled}
              onActivate={() => onOpenProvider(value.providerId)}
            />
          </div>
        )}
      </div>
      {selectedProvider && <ServiceTimes service={service} />}
      <div className="teams-admin-fields__pair">
        <Select
          required
          label="提供方"
          value={value.providerId}
          disabled={disabled || providerLocked}
          description={providerLocked ? '已有会话或任务记录，无法更换提供方。' : description}
          options={providers.map((provider) => ({
            id: provider.id,
            label: provider.name + (provider.enabled ? '' : '（已停用）'),
          }))}
          onValueChange={(providerId) =>
            onChange({
              ...value,
              providerId,
              modelId: '',
              reasoningEffort: null,
              permissionMode: 'read-only',
            })
          }
        />
        {identity.channel && (
          <div className="teams-admin-fields__static-row">
            <span>渠道</span>
            <span className="teams-admin-fields__channel">{identity.channel}</span>
          </div>
        )}
      </div>
      <ModelFields
        key={value.providerId}
        value={value}
        modelName={identity.name || undefined}
        models={models.choices}
        onChange={onChange}
        options={options}
        onDiscover={onDiscover}
        selectionIssue={selectionIssue}
        disabled={disabled}
        unavailable={unavailable}
      />
      <MemberPermission
        provider={selectedProvider}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {unconfirmed && !unavailable && (
        <StatusText tone="warning">当前模型待确认，已保留原配置。执行前会重新核对。</StatusText>
      )}
      {value.modelId && (
        <details className="teams-admin-fields__advanced teams-admin-fields__model-details">
          <summary>
            <span>高级详情</span>
            <ChevronRight aria-hidden="true" />
          </summary>
          <div className="teams-admin-fields__advanced-body">
            <div>
              模型 ID：
              <code
                className="teams-admin-fields__model-id"
                tabIndex={0}
                onFocus={({ currentTarget }) =>
                  currentTarget.ownerDocument.getSelection()?.selectAllChildren(currentTarget)
                }
              >
                {value.modelId}
              </code>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
