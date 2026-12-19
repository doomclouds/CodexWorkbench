import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  avatars,
  type MemberDraft,
  type ProviderConfiguration,
} from '../../../contracts/configuration.ts';
import type { ProviderOption } from '../../../contracts/provider.ts';
import {
  Avatar,
  Button,
  Select,
  StatusText,
  TextArea,
  TextField,
  type FocusHandle,
  type SelectOption,
  type TextControlHandle,
} from '../../ui/index.ts';

export interface MemberFormProps {
  value: MemberDraft;
  onChange: (value: MemberDraft) => void;
  providers: readonly ProviderConfiguration[];
  options: readonly ProviderOption[];
  onDiscover: (providerId: string, modelId?: string) => Promise<readonly ProviderOption[]>;
  disabled?: boolean;
  providerLocked?: boolean;
  focusName?: boolean;
}

const avatarLabels: Readonly<Record<MemberDraft['avatar'], string>> = {
  whale: '蓝鲸',
  chick: '黄鸡',
  owl: '猫头鹰',
  fox: '狐狸',
  frog: '青蛙',
  rabbit: '兔子',
  panda: '熊猫',
  bear: '小熊',
};

function choicesFor(options: readonly ProviderOption[], id: string): SelectOption[] {
  return (
    options
      .find((option) => option.id === id)
      ?.choices.map((choice) => ({ id: choice.value, label: choice.name || choice.value })) ?? []
  );
}

function modelPlaceholder(hasModels: boolean, refreshed: boolean) {
  if (hasModels) {
    return '请选择模型';
  }

  return refreshed ? '提供方未列出可选模型' : '请刷新并选择模型';
}

function ModelFields({
  value,
  onChange,
  options,
  onDiscover,
  disabled,
}: Pick<MemberFormProps, 'value' | 'onChange' | 'options' | 'onDiscover' | 'disabled'>) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [refreshed, setRefreshed] = useState(false);
  const modelControl = useRef<FocusHandle>(null);
  const refreshButton = useRef<FocusHandle>(null);
  const focusModel = useRef(false);
  const active = useRef(true);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const models = choicesFor(options, 'model');
  const hasDiscoveredModels = refreshed || models.length > 0;
  const missingModel =
    value.modelId && hasDiscoveredModels && !models.some((model) => model.id === value.modelId);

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
  const efforts = value.modelId
    ? choicesFor(options, 'reasoning_effort').map((choice) => ({
        ...choice,
        id: explicitId(choice.id),
        label: choice.label || '默认',
      }))
    : [];

  const missingEffort = effort != null && !efforts.some((item) => item.id === explicitId(effort));

  async function refresh(modelId?: string, refreshModels = false) {
    setPending(true);
    setError('');
    try {
      if (refreshModels) {
        const discovered = await onDiscover(value.providerId);
        if (!active.current) {
          return;
        }

        const discoveredModels = choicesFor(discovered, 'model');
        setRefreshed(true);
        if (!modelId) {
          focusModel.current = discoveredModels.length > 0;
          return;
        }
        if (!discoveredModels.some((option) => option.id === modelId)) {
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
    <>
      <div className="teams-admin-fields__pair">
        <div className="teams-admin-fields__model">
          <Select
            ref={modelControl}
            required
            label="模型"
            options={models}
            value={value.modelId}
            placeholder={modelPlaceholder(models.length > 0, refreshed)}
            description={missingModel ? '提供方未列出已保存的模型，请核对。' : undefined}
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
            onActivate={() => void refresh(value.modelId || undefined, true)}
          />
        </div>
        <Select
          label="推理强度"
          description={
            options.length && missingEffort && !pending
              ? '当前模型尚未确认支持原推理强度，请核对后选择。'
              : undefined
          }
          value={value.reasoningEffort == null ? inheritId : explicitId(value.reasoningEffort)}
          unlistedLabel={effort || '默认'}
          options={[{ id: inheritId, label: '沿用会话配置' }, ...efforts]}
          disabled={disabled || pending || !value.modelId}
          onValueChange={(id) =>
            onChange({
              ...value,
              reasoningEffort: id === inheritId ? null : id.slice('choice:'.length),
            })
          }
        />
      </div>
      {error && (
        <div className="teams-admin-fields__message" role="alert">
          <StatusText tone="danger">{error}</StatusText>
        </div>
      )}
    </>
  );
}

export function MemberForm({
  value,
  onChange,
  providers,
  options,
  onDiscover,
  disabled,
  providerLocked,
  focusName,
}: MemberFormProps) {
  const name = useRef<TextControlHandle>(null);
  useEffect(() => {
    if (focusName) {
      name.current?.focus();
      name.current?.select();
    }
  }, [focusName]);

  const selectedProvider = providers.find((provider) => provider.id === value.providerId);
  const description =
    selectedProvider?.kind === 'acp' ? '读取模型和推理选项可能留下诊断会话。' : undefined;

  return (
    <div className="teams-admin-fields">
      <TextField
        ref={name}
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
            onChange({ ...value, providerId, modelId: '', reasoningEffort: null })
          }
        />
      </div>
      <ModelFields
        key={value.providerId}
        value={value}
        onChange={onChange}
        options={options}
        onDiscover={onDiscover}
        disabled={disabled}
      />
      <TextArea
        label="职责指令"
        rows={4}
        value={value.instructions}
        onValueChange={(instructions) => onChange({ ...value, instructions })}
        disabled={disabled}
        required
      />
      <section className="teams-admin-fields__avatars">
        <h3>成员头像</h3>
        <div className="teams-admin-fields__avatar-options" role="group" aria-label="成员头像">
          {avatars.map((avatar) => (
            <Button
              key={avatar}
              variant="ghost"
              className="teams-admin-fields__avatar-button"
              icon={<Avatar avatar={avatar} />}
              label={avatarLabels[avatar]}
              iconOnly
              pressed={value.avatar === avatar}
              disabled={disabled}
              onActivate={() => onChange({ ...value, avatar })}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
