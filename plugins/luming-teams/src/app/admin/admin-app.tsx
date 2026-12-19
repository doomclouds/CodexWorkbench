import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { ArrowLeft, Network, UsersRound } from 'lucide-react';
import { Avatar, Button, Checkbox, StatusText, Tabs } from '../ui/index.ts';
import { type AdminController, providerDiagnostic, providerOptions } from './controller.ts';
import { AdminDialogs } from './dialogs.tsx';
import { Directory, EditorMenu, Projects, ProviderIcon } from './directory.tsx';
import {
  dirty,
  validEditor,
  type MemberEditor,
  type ProviderEditor,
  type Section,
} from './editor.ts';
import { MemberForm, ProviderForm } from './forms/index.ts';
import { HistoryPanel } from './history.tsx';
import './styles.css';

type State = ReturnType<AdminController['getState']>;

const sections = [
  { id: 'members', label: '成员', icon: <UsersRound /> },
  { id: 'providers', label: '提供方', icon: <Network /> },
];

function MemberFields({
  editor,
  state,
  controller,
}: {
  editor: MemberEditor;
  state: State;
  controller: AdminController;
}) {
  const references = editor.base?.references;
  return (
    <>
      <MemberForm
        key={editor.key}
        value={editor.draft}
        onChange={(draft) => controller.changeMember(draft)}
        providers={state.catalog?.providers ?? []}
        options={providerOptions(state, editor.draft.providerId, editor.draft.modelId)}
        onDiscover={(providerId, modelId) => controller.discover(providerId, modelId)}
        focusName={editor.focusName}
        providerLocked={Boolean(references?.bindings || references?.tasks)}
        disabled={state.pending}
      />
      <Projects state={state} controller={controller} />
    </>
  );
}

function ProviderFields({
  editor,
  state,
  controller,
}: {
  editor: ProviderEditor;
  state: State;
  controller: AdminController;
}) {
  const provider = editor.base;
  const references = provider?.references;
  const condition = provider && providerDiagnostic(state, provider);
  const changed = dirty(editor);

  return (
    <ProviderForm
      key={editor.key}
      value={editor.draft}
      onChange={(draft) => controller.changeProvider(draft)}
      members={state.catalog?.members.filter((member) => member.providerId === provider?.id) ?? []}
      options={provider ? providerOptions(state, provider.id) : []}
      connection={changed ? 'unknown' : condition?.connection}
      diagnosticMessage={changed ? undefined : condition?.message}
      diagnosticsDisabled={changed}
      onTest={async () => {
        if (provider) {
          await controller.testConnection(provider);
        }
      }}
      onRefresh={async () => {
        if (provider) {
          await controller.discover(provider.id);
        }
      }}
      onOpenMember={(id) => controller.select('members', id)}
      focusName={editor.focusName}
      creating={!provider}
      launchLocked={provider?.kind === 'acp' && Boolean(references?.bindings || references?.tasks)}
      disabled={state.pending}
    />
  );
}

function FirstDelegationHint({ state }: { state: State }) {
  const { editor, catalog, notice } = state;
  const firstMember = editor?.kind === 'member' && editor.createdFirstMember;
  if (!firstMember || !notice || !catalog?.projectName) {
    return null;
  }

  const member = editor.base;
  if (!member?.enabled || member.references.tasks || member.references.bindings) {
    return null;
  }
  if (
    !catalog.providers.some((provider) => provider.id === member.providerId && provider.enabled)
  ) {
    return null;
  }

  return (
    <div className="admin-first-delegation" role="status">
      <StatusText>回到对话输入 @team，选中「鹿鸣团队」后按 Tab，选择职位并发送任务。</StatusText>
    </div>
  );
}

function EditorPanel({ state, controller }: { state: State; controller: AdminController }) {
  const editor = state.editor;
  const headingTarget = useRef<HTMLHeadingElement>(null);
  const saveFeedback = useRef<HTMLDivElement>(null);
  const previousPane = useRef(state.showPane);
  const focusName = Boolean(editor?.focusName);
  useLayoutEffect(() => {
    const enteringPane = state.showPane && !previousPane.current;
    const feedbackFocused =
      saveFeedback.current?.ownerDocument.activeElement === saveFeedback.current;

    if (enteringPane && !focusName && !feedbackFocused) {
      headingTarget.current?.focus();
    }
    previousPane.current = state.showPane;
  }, [state.showPane, focusName]);

  if (!editor) {
    return <EmptyPane state={state} controller={controller} />;
  }

  const member = editor.kind === 'member';
  const label = member ? '新建成员' : '添加提供方';
  const heading = editor.base?.name ?? label;
  const changed = dirty(editor);
  const disabled = state.pending || !changed || !validEditor(editor) || Boolean(state.conflict);

  const handleEnabled = (enabled: boolean) => {
    if (editor.kind === 'member') {
      controller.changeMember({ ...editor.draft, enabled });
    } else {
      controller.changeProvider({ ...editor.draft, enabled });
    }
  };

  return (
    <section className="admin-editor">
      <div className="admin-pane-scroll" hidden={Boolean(state.history)}>
        <Button
          label="返回目录"
          icon={<ArrowLeft />}
          variant="ghost"
          className="admin-back admin-back-directory"
          onActivate={() => controller.backToDirectory()}
        />
        <header className="admin-pane-heading">
          {member ? (
            <Avatar avatar={editor.draft.avatar} size="profile" />
          ) : (
            <ProviderIcon provider={editor.draft} profile />
          )}
          <h2 ref={headingTarget} tabIndex={-1}>
            {heading}
          </h2>
          <div className="admin-pane-actions">
            <Checkbox
              label="已启用"
              checked={editor.draft.enabled}
              onCheckedChange={handleEnabled}
              disabled={state.pending}
            />
            <EditorMenu state={state} controller={controller} />
          </div>
        </header>
        {state.conflict && (
          <div className="admin-conflict-banner" role="alert">
            <StatusText tone="warning">配置已在其他对话中更新</StatusText>
            <Button label="核对更改" onActivate={() => controller.compareConflict()} />
          </div>
        )}
        {state.error && (
          <div className="admin-error" role="alert">
            {state.error}
          </div>
        )}
        {editor.kind === 'member' ? (
          <MemberFields editor={editor} state={state} controller={controller} />
        ) : (
          <ProviderFields editor={editor} state={state} controller={controller} />
        )}
      </div>
      <footer hidden={Boolean(state.history)} className="admin-editor-footer">
        <FirstDelegationHint state={state} />
        <div ref={saveFeedback} role="status" tabIndex={-1} className="admin-editor-note">
          <StatusText>所有项目共享</StatusText>
          {state.notice && <StatusText tone="success">{state.notice}</StatusText>}
          {changed && !state.notice && <StatusText>未保存的更改</StatusText>}
        </div>
        <Button
          label="取消"
          disabled={state.pending || (!changed && Boolean(editor.base))}
          onActivate={() => controller.cancelEditor()}
        />
        <Button
          label="保存更改"
          variant="primary"
          disabled={disabled}
          busy={state.pending}
          onActivate={(event) => {
            if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
              saveFeedback.current?.focus();
            }
            return void controller.save();
          }}
        />
      </footer>
      {state.history && <HistoryPanel state={state} controller={controller} />}
    </section>
  );
}

function EmptyPane({ state, controller }: { state: State; controller: AdminController }) {
  const member = state.section === 'members';
  if (!state.catalog) {
    return (
      <div className="admin-empty">
        {state.error ? (
          <>
            <StatusText tone="danger">{state.error}</StatusText>
            <Button label="重新读取" onActivate={() => void controller.refresh()} />
          </>
        ) : (
          <p role="status">正在读取团队…</p>
        )}
      </div>
    );
  }

  return (
    <div className="admin-empty">
      <Button
        label="返回目录"
        icon={<ArrowLeft />}
        variant="ghost"
        className="admin-back admin-back-directory"
        onActivate={() => controller.backToDirectory()}
      />
      <h2>{member ? '组建你的鹿鸣团队' : '配置团队提供方'}</h2>
      <p>{member ? '添加一个成员，为项目委派任务。' : '添加本机 ACP 提供方，供成员执行任务。'}</p>
      <Button
        label={member ? '添加成员' : '添加提供方'}
        variant="ink"
        onActivate={() => controller.add()}
      />
    </div>
  );
}

export function AdminApp({ controller }: { controller: AdminController }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  return (
    <div className="admin-shell" data-pane={state.showPane || !state.catalog || undefined}>
      <nav className="admin-rail" aria-label="团队导航">
        <span className="admin-brand" aria-hidden="true">
          L
        </span>
        <Tabs
          label="团队管理"
          value={state.section}
          items={sections}
          onValueChange={(section) => controller.selectSection(section as Section)}
          orientation="vertical"
          panelId="teams-workspace"
        />
      </nav>
      <div
        className="admin-workspace"
        id="teams-workspace"
        role="tabpanel"
        aria-label={state.section === 'members' ? '成员管理' : '提供方管理'}
      >
        <Directory state={state} controller={controller} />
        <main className="admin-pane">
          <EditorPanel state={state} controller={controller} />
        </main>
      </div>
      <AdminDialogs state={state} controller={controller} />
    </div>
  );
}
