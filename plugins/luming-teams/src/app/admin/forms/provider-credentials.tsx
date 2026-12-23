import { useEffect, useState } from 'react';
import type { CredentialResult, ManagedProvider } from '../../../contracts/admin.ts';
import { Button, StatusText } from '../../ui/index.ts';
import type { AdminController } from '../controller.ts';

interface CredentialProps {
  provider?: ManagedProvider;
  controller: AdminController;
  launchChanged: boolean;
  disabled: boolean;
}

interface CredentialRead {
  result?: CredentialResult;
  error?: string;
}

function CredentialState({ read }: { read?: CredentialRead }) {
  const result = read?.result;
  if (result && !result.canManage) {
    return <StatusText tone="warning">启动入口未获授权</StatusText>;
  }
  if (result) {
    return (
      <StatusText tone={result.configured ? 'success' : 'warning'}>
        {result.configured ? '已配置' : '未配置'}
      </StatusText>
    );
  }

  return (
    <StatusText tone={read?.error ? 'warning' : 'muted'}>
      {read ? '状态暂不可用' : '正在读取'}
    </StatusText>
  );
}

function CredentialGuidance({
  launchChanged,
  result,
}: {
  launchChanged: boolean;
  result?: CredentialResult;
}) {
  if (launchChanged) {
    return <p className="teams-admin-fields__notice">保存启动配置后重新验证入口。</p>;
  }
  if (result?.canManage) {
    return (
      <p className="teams-admin-fields__notice">
        凭据仅用于当前受信任的 DSH 安装和 DeepSeek 官方
        API。同一安装共用。设置、更新和删除需在本机系统窗口确认。
      </p>
    );
  }
  if (result) {
    return (
      <p className="teams-admin-fields__notice">
        <StatusText tone="warning">{result.reason ?? '当前入口无法管理系统凭据。'}</StatusText>
      </p>
    );
  }

  return null;
}

function CredentialFeedback({
  pending,
  read,
  launchChanged,
}: {
  pending: boolean;
  read?: CredentialRead;
  launchChanged: boolean;
}) {
  const result = read?.result;
  return (
    <div className="teams-admin-fields__service-message">
      {pending && (
        <p className="teams-admin-fields__notice" role="status">
          请在本机系统窗口完成操作。
        </p>
      )}
      {result?.status === 'changed' && !pending && (
        <p className="teams-admin-fields__notice" role="status">
          <StatusText tone="success">{result.configured ? '凭据已更新' : '凭据已删除'}</StatusText>
        </p>
      )}
      {result?.status === 'cancelled' && !pending && (
        <p className="teams-admin-fields__notice" role="status">
          已取消，凭据未更改。
        </p>
      )}
      {read?.error && (
        <p className="teams-admin-fields__notice" role="status">
          <StatusText tone="warning">{read.error}</StatusText>
        </p>
      )}
      <CredentialGuidance launchChanged={launchChanged} result={result} />
    </div>
  );
}

function CredentialActions({
  provider,
  controller,
  launchChanged,
  disabled,
}: CredentialProps & { provider: ManagedProvider }) {
  const { id, revision } = provider;
  const [read, setRead] = useState<CredentialRead>();
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState<'set' | 'delete'>();

  useEffect(() => {
    let active = true;
    void controller.providerCredentialStatus(id, revision).then(
      (result) => {
        if (active) {
          setRead({ result });
        }
      },
      (cause: unknown) => {
        if (active) {
          setRead({ error: cause instanceof Error ? cause.message : '读取认证状态失败，请重试。' });
        }
      },
    );

    return () => {
      active = false;
    };
  }, [controller, id, revision, refresh]);

  const result = read?.result;
  const loading = read === undefined;
  const canManage = result?.canManage && !launchChanged && !disabled;
  const configured = result?.configured;

  async function change(action: 'set' | 'delete') {
    if (!canManage || pending) {
      return;
    }

    setPending(action);
    try {
      const result = await controller.changeProviderCredential(provider, action);
      setRead({ result });
    } catch (cause) {
      setRead({
        error: cause instanceof Error ? cause.message : '凭据操作未完成，请刷新认证状态后重试。',
      });
    } finally {
      setPending(undefined);
    }
  }

  return (
    <>
      <div className="teams-admin-fields__row-action">
        <div className="teams-admin-fields__service-title" role="status">
          <span>凭据状态</span>
          <CredentialState read={read} />
        </div>
        <Button
          label="刷新认证状态"
          busy={loading}
          retainFocusWhileBusy
          disabled={disabled || launchChanged || Boolean(pending)}
          onActivate={() => {
            setRead(undefined);
            setRefresh((value) => value + 1);
          }}
        />
      </div>
      <div className="teams-admin-fields__credential-actions">
        <Button
          label={configured ? '更新 API Key' : '设置 API Key'}
          busy={pending === 'set'}
          retainFocusWhileBusy
          disabled={pending !== 'set' && (!canManage || pending === 'delete')}
          onActivate={() => void change('set')}
        />
        <Button
          label="删除 API Key"
          tone="danger"
          busy={pending === 'delete'}
          retainFocusWhileBusy
          disabled={pending !== 'delete' && (!canManage || !configured || pending === 'set')}
          onActivate={() => void change('delete')}
        />
      </div>
      <CredentialFeedback pending={Boolean(pending)} read={read} launchChanged={launchChanged} />
    </>
  );
}

export function ProviderCredentials(props: CredentialProps) {
  const { provider } = props;
  return (
    <section className="teams-admin-fields__service" aria-label="认证">
      <h3>认证</h3>
      <div className="teams-admin-fields__service-times">
        <span>认证方式 API Key</span>
        <span>凭据来源 系统凭据管理器</span>
      </div>
      {provider ? (
        <CredentialActions
          key={JSON.stringify([provider.id, provider.revision])}
          {...props}
          provider={provider}
        />
      ) : (
        <StatusText>保存提供方并验证启动入口后可设置系统凭据。</StatusText>
      )}
    </section>
  );
}
