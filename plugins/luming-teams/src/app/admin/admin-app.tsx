import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import { ArrowLeft, ClipboardList, Network, Pencil, UsersRound } from 'lucide-react';
import {
  Button,
  Checkbox,
  StatusText,
  Tabs,
  type FocusHandle,
  type TextControlHandle,
} from '../ui/index.ts';
import { AvatarPicker } from './avatar-picker.tsx';
import {
  type AdminController,
  selectionIssue,
  providerDiagnostic,
  providerOptions,
} from './controller.ts';
import { AdminDialogs, DiscardDialog } from './dialogs.tsx';
import { Directory, EditorMenu, ProviderIcon } from './directory.tsx';
import {
  dirty,
  validEditor,
  type Editor,
  type MemberEditor,
  type ProviderEditor,
  type Section,
} from './editor.ts';
import { MemberForm, ProviderForm } from './forms/index.ts';
import { modelAvailability } from './forms/model-labels.ts';
import { ProviderCredentials } from './forms/provider-credentials.tsx';
import { TaskWorkspace } from './task-workspace.tsx';
import './styles.css';

type State = ReturnType<AdminController['getState']>;
interface NameFieldProps {
  nameRef: RefObject<TextControlHandle | null>;
  nameError?: string;
}

const sections = [
  { id: 'tasks', label: '任务', icon: <ClipboardList /> },
  { id: 'members', label: '成员', icon: <UsersRound /> },
  { id: 'providers', label: '提供方', icon: <Network /> },
];

function MemberFields({
  editor,
  state,
  controller,
  nameRef,
  nameError,
}: NameFieldProps & {
  editor: MemberEditor;
  state: State;
  controller: AdminController;
}) {
  const references = editor.base?.references;
  const provider = state.catalog?.providers.find((item) => item.id === editor.draft.providerId);
  const condition = provider && providerDiagnostic(state, provider);
  return (
    <>
      <MemberForm
        key={editor.key}
        value={editor.draft}
        savedName={
          editor.base?.providerId === editor.draft.providerId &&
          editor.base.modelId === editor.draft.modelId
            ? editor.base.modelName
            : undefined
        }
        onChange={(draft) => controller.changeMember(draft)}
        providers={state.catalog?.providers ?? []}
        options={providerOptions(state, editor.draft.providerId, editor.draft.modelId)}
        selectionIssue={selectionIssue(state)}
        unavailable={modelAvailability(
          providerOptions(state, editor.draft.providerId),
          provider?.kind,
        ).unavailable(editor.draft.modelId)}
        onDiscover={(providerId, modelId) => controller.discover(providerId, modelId)}
        nameRef={nameRef}
        nameError={nameError}
        editingIdentity={editor.editingIdentity}
        connection={editor.draft.enabled ? condition?.connection : 'disabled'}
        service={condition?.service}
        onOpenProvider={(id) => controller.select('providers', id)}
        providerLocked={Boolean(references?.bindings || references?.tasks)}
        disabled={state.pending}
      />
    </>
  );
}

function ProviderFields({
  editor,
  state,
  controller,
  nameRef,
  nameError,
}: NameFieldProps & {
  editor: ProviderEditor;
  state: State;
  controller: AdminController;
}) {
  const provider = editor.base;
  const references = provider?.references;
  const condition = provider && providerDiagnostic(state, provider);
  const changed = dirty(editor);
  const savedConnection = changed ? 'unknown' : condition?.connection;
  const connection = editor.draft.enabled ? savedConnection : 'disabled';

  return (
    <ProviderForm
      key={editor.key}
      value={editor.draft}
      initial={editor.initial}
      onChange={(draft) => controller.changeProvider(draft)}
      members={state.catalog?.members.filter((member) => member.providerId === provider?.id) ?? []}
      options={provider ? providerOptions(state, provider.id) : []}
      connection={connection}
      service={condition?.service}
      diagnosticMessage={changed ? undefined : condition?.message}
      diagnosticsDisabled={changed}
      maintaining={condition?.automatic}
      credentials={
        editor.draft.kind === 'deepseek-harness' && (
          <ProviderCredentials
            provider={provider}
            controller={controller}
            launchChanged={editor.draft.settings.entryPath !== editor.initial.settings.entryPath}
            disabled={state.pending || Boolean(state.conflict)}
          />
        )
      }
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
      nameRef={nameRef}
      nameError={nameError}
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

interface PanelProps {
  state: State;
  controller: AdminController;
}

interface HeadingProps extends PanelProps {
  editor: Editor;
  headingTarget: RefObject<HTMLHeadingElement | null>;
  onAvatarEdit: (trigger: FocusHandle | null) => void;
}

function EditorHeading({ editor, state, controller, headingTarget, onAvatarEdit }: HeadingProps) {
  const member = editor.kind === 'member';
  const viewingProfile = member && !editor.editingIdentity;
  const heading = editor.base?.name ?? (member ? '新建成员' : '添加提供方');
  const handleEnabled = (enabled: boolean) => {
    if (editor.kind === 'member') {
      controller.changeMember({ ...editor.draft, enabled });
    } else {
      controller.changeProvider({ ...editor.draft, enabled });
    }
  };

  return (
    <header className="admin-pane-heading" data-member={member || undefined}>
      {member ? (
        <AvatarPicker
          key={editor.key}
          value={editor.draft.avatar}
          disabled={state.pending}
          onChange={(avatar, trigger) => {
            onAvatarEdit(trigger);
            controller.changeMember({ ...editor.draft, avatar });
          }}
        />
      ) : (
        <ProviderIcon provider={editor.draft} profile />
      )}
      <h2 ref={headingTarget} tabIndex={-1}>
        {member && editor.base && editor.editingIdentity ? '编辑职位与简介' : heading}
      </h2>
      {viewingProfile && editor.draft.description && (
        <p className="admin-role-summary">{editor.draft.description}</p>
      )}
      {viewingProfile && (
        <Button
          variant="ghost"
          className="admin-edit-identity"
          label="编辑职位与简介"
          icon={<Pencil />}
          disabled={state.pending}
          onActivate={() => controller.editIdentity()}
        />
      )}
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
  );
}

function duplicateNameError({ editor, error, catalog }: State) {
  if (!error || !editor) {
    return undefined;
  }

  const records = editor.kind === 'member' ? catalog?.members : catalog?.providers;
  const duplicate = records?.some(
    (record) => record.id !== editor.base?.id && record.name === editor.draft.name.trim(),
  );

  return duplicate ? error : undefined;
}

function PanelError({ state, nameRef, nameError }: NameFieldProps & { state: State }) {
  const { error, editor } = state;
  if (!error || !editor) {
    return null;
  }

  return (
    <div className="admin-error">
      <span role={nameError ? undefined : 'alert'}>{error}</span>
      {nameError && (
        <Button
          label={editor.kind === 'member' ? '定位职位名称' : '定位名称'}
          onActivate={() => {
            nameRef.current?.focus();
            nameRef.current?.select();
          }}
        />
      )}
    </div>
  );
}

function restoreEditFocus(
  mode: 'resume' | 'dismiss',
  field: HTMLElement | FocusHandle | null,
  heading: HTMLHeadingElement | null,
) {
  const active = heading?.ownerDocument.activeElement;
  const triggerRestored =
    active && active !== active.ownerDocument.body && !active.closest('dialog');

  if (mode === 'dismiss' && triggerRestored) {
    return;
  }

  if (field instanceof HTMLElement) {
    const details = field.closest('details');
    if (details) {
      details.open = true;
    }
    field.focus();
    if (field.ownerDocument.activeElement === field) {
      return;
    }
  } else if (field) {
    field.focus();
    if (field.isFocused()) {
      return;
    }
  }
  heading?.focus();
}

function EditorPanel({ state, controller }: PanelProps) {
  const editor = state.editor;
  const editorKey = editor?.key;
  const panel = useRef<HTMLElement>(null);
  const lastEdit = useRef<HTMLElement | FocusHandle>(null);
  const headingTarget = useRef<HTMLHeadingElement>(null);
  const nameRef = useRef<TextControlHandle>(null);
  const saveFeedback = useRef<HTMLDivElement>(null);
  const previousPane = useRef(state.showPane);
  const focusName = editor?.kind === 'member' ? editor.editingIdentity : editor?.focusName;
  useLayoutEffect(() => {
    lastEdit.current = null;
  }, [editorKey]);
  useLayoutEffect(() => {
    if (focusName) {
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  }, [focusName, editorKey]);
  useLayoutEffect(() => {
    const enteringPane = state.showPane && !previousPane.current;
    const pane = panel.current;

    if (enteringPane && !focusName && !pane?.contains(pane.ownerDocument.activeElement)) {
      headingTarget.current?.focus();
    }
    previousPane.current = state.showPane;
  }, [state.showPane, focusName]);

  if (!editor) {
    return <EmptyPane state={state} controller={controller} />;
  }

  const changed = dirty(editor);
  const disabled =
    state.pending ||
    !changed ||
    !validEditor(editor) ||
    Boolean(state.conflict) ||
    Boolean(selectionIssue(state));
  const nameField = { nameRef, nameError: duplicateNameError(state) };

  return (
    <section
      ref={panel}
      className="admin-editor"
      onFocusCapture={() => controller.focusEditor()}
      onChangeCapture={({ target }) => {
        if (target instanceof HTMLElement) {
          lastEdit.current = target;
        }
      }}
    >
      <div className="admin-pane-scroll">
        <Button
          label="返回目录"
          icon={<ArrowLeft />}
          variant="ghost"
          className="admin-back admin-back-directory"
          onActivate={() => controller.backToDirectory()}
        />
        <EditorHeading
          editor={editor}
          state={state}
          controller={controller}
          headingTarget={headingTarget}
          onAvatarEdit={(trigger) => {
            lastEdit.current = trigger;
          }}
        />
        {state.conflict && (
          <div className="admin-conflict-banner" role="alert">
            <StatusText tone="warning">配置已在其他对话中更新</StatusText>
            <Button label="核对更改" onActivate={() => controller.compareConflict()} />
          </div>
        )}
        {editor.kind === 'member' ? (
          <MemberFields editor={editor} state={state} controller={controller} {...nameField} />
        ) : (
          <ProviderFields editor={editor} state={state} controller={controller} {...nameField} />
        )}
      </div>
      <footer className="admin-editor-footer">
        <FirstDelegationHint state={state} />
        <div ref={saveFeedback} role="status" tabIndex={-1} className="admin-editor-note">
          <StatusText>所有项目共享</StatusText>
          {state.notice && <StatusText tone="success">{state.notice}</StatusText>}
          {changed && !state.notice && <StatusText>未保存的更改</StatusText>}
        </div>
        <PanelError state={state} {...nameField} />
        <Button
          label="取消"
          disabled={state.pending || (!changed && !focusName)}
          onActivate={() => {
            controller.cancelEditor();
            if (editor.base) {
              headingTarget.current?.focus();
            }
          }}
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
      {state.dialog?.kind === 'discard' && (
        <DiscardDialog
          editor={editor}
          controller={controller}
          onResume={(mode) => restoreEditFocus(mode, lastEdit.current, headingTarget.current)}
        />
      )}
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
  const directoryTitle = state.section === 'members' ? '成员管理' : '提供方管理';
  return (
    <div className="admin-shell" data-pane={state.showPane || !state.catalog || undefined}>
      <nav className="admin-rail" aria-label="团队导航">
        <span className="admin-brand" aria-hidden="true">
          L
        </span>
        <Tabs
          label="团队管理"
          value={state.history ? 'tasks' : state.section}
          items={sections}
          onValueChange={(section) =>
            section === 'tasks'
              ? controller.openHistory()
              : controller.selectSection(section as Section)
          }
          orientation="vertical"
          panelId="teams-workspace"
        />
      </nav>
      <div
        className="admin-workspace"
        id="teams-workspace"
        role="tabpanel"
        aria-label={state.history ? '任务' : directoryTitle}
      >
        {state.history ? (
          <TaskWorkspace state={state} history={state.history} controller={controller} />
        ) : (
          <>
            <Directory state={state} controller={controller} />
            <main className="admin-pane">
              <EditorPanel state={state} controller={controller} />
            </main>
          </>
        )}
      </div>
      <AdminDialogs state={state} controller={controller} />
    </div>
  );
}
