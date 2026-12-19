import type { ManagedMember, ManagedProvider } from '../../contracts/admin.ts';
import { Button, Dialog, StatusText } from '../ui/index.ts';
import { providerOptions, type AdminController } from './controller.ts';
import { differences, type Editor, type MemberModelConfiguration } from './editor.ts';
import { effortChoices, inheritEffortLabel, modelIdentity } from './forms/index.ts';

type State = ReturnType<AdminController['getState']>;

function hasReferences(editor: Editor) {
  if (editor.kind === 'member') {
    return Boolean(editor.base?.references.bindings || editor.base?.references.tasks);
  }

  const refs = editor.base?.references;
  return Boolean(refs && (refs.members || refs.bindings || refs.tasks));
}

function ReferenceList({
  editor,
  state,
  controller,
}: {
  editor: Editor;
  state: State;
  controller: AdminController;
}) {
  const record = editor.base;
  if (!record) {
    return null;
  }

  return (
    <div className="admin-dialog-references">
      <dl className="admin-detail-metadata">
        {editor.kind === 'provider' && (
          <>
            <dt>关联成员</dt>
            <dd>{editor.base?.references.members ?? 0}</dd>
          </>
        )}
        <dt>长期会话</dt>
        <dd>{record.references.bindings}</dd>
        <dt>历史任务</dt>
        <dd>{record.references.tasks}</dd>
      </dl>
      {editor.kind === 'provider' && (
        <div className="admin-reference-members">
          {state.catalog?.members
            .filter((member) => member.providerId === record.id)
            .map((member) => (
              <Button
                key={member.id}
                label={member.name}
                variant="ghost"
                onActivate={() => controller.select('members', member.id)}
              />
            ))}
        </div>
      )}
    </div>
  );
}

function DeletionDialog({
  editor,
  state,
  controller,
}: {
  editor: Editor;
  state: State;
  controller: AdminController;
}) {
  const label = editor.kind === 'member' ? '成员' : '提供方';
  const record = editor.base as ManagedMember | ManagedProvider;
  const blocked = hasReferences(editor);
  const title = blocked ? '无法删除' + label : '删除' + label;
  let description = '删除所有项目共享的「' + record.name + '」配置？';
  if (blocked) {
    description = '「' + record.name + '」仍有关联记录，无法删除。';
  }

  return (
    <Dialog
      open
      title={title}
      description={description}
      onRequestClose={() => controller.closeDialog()}
      footer={
        blocked ? (
          <Button
            label="确定"
            variant="primary"
            autoFocus
            onActivate={() => controller.closeDialog()}
          />
        ) : (
          <>
            <Button label="取消" autoFocus onActivate={() => controller.closeDialog()} />
            <Button label={title} tone="danger" onActivate={() => void controller.remove()} />
          </>
        )
      }
    >
      <ReferenceList editor={editor} state={state} controller={controller} />
      {blocked && editor.kind === 'member' && (
        <StatusText>可以停用该成员，并保留会话和任务历史。</StatusText>
      )}
      {!blocked && editor.kind === 'provider' && (
        <StatusText>删除此配置会保留本机程序及第三方会话。</StatusText>
      )}
      {!blocked && editor.kind === 'member' && (
        <StatusText>删除后该职位将从团队中移除。</StatusText>
      )}
    </Dialog>
  );
}

function describeModel(state: State, configuration: MemberModelConfiguration) {
  const { providerId, modelId, reasoningEffort } = configuration;
  const provider = state.catalog?.providers.find((item) => item.id === providerId);
  const providerName = provider?.name ?? (providerId ? '已删除或不可用的提供方' : '未选择提供方');
  const options = providerOptions(state, providerId, modelId);
  const model = modelId ? modelIdentity(options, modelId).label : '未选择模型';
  const effort = effortChoices(options).find((choice) => choice.id === reasoningEffort);
  const effortName =
    reasoningEffort == null ? inheritEffortLabel : effort?.label || reasoningEffort || '默认';

  return `提供方：${providerName}\n模型：${model}\n推理强度：${effortName}`;
}

function ConflictDialog({ state, controller }: { state: State; controller: AdminController }) {
  const editor = state.editor;
  const latest = state.conflict?.latest;
  if (!editor) {
    return null;
  }

  const label = editor.kind === 'member' ? '成员' : '提供方';
  const comparing = state.dialog?.kind === 'conflict' && state.dialog.compare;
  if (!latest) {
    return (
      <Dialog
        open
        title={label + '已被删除'}
        description="另一个对话已删除此配置。当前草稿仍保留。"
        onRequestClose={() => controller.closeDialog()}
        footer={
          <Button
            label="放弃更改"
            tone="danger"
            onActivate={() => controller.resolveConflict(false)}
          />
        }
      />
    );
  }

  let description = '另一个对话更新了此配置。你的更改仍保留，请在保存前核对。';
  if (comparing) {
    description =
      editor.kind === 'member'
        ? '保留我的修改时，若改动过提供方、模型或推理强度，将保留草稿中的整组配置。其他未修改的字段采用最新值。采用最新配置会放弃草稿。'
        : '核对本地草稿与最新配置中的差异。';
  }
  return (
    <Dialog
      open
      title={label + '配置已更新'}
      description={description}
      onRequestClose={() => controller.closeDialog()}
      footer={
        comparing ? (
          <>
            <Button label="采用最新配置" onActivate={() => controller.resolveConflict(false)} />
            <Button
              label="保留我的修改"
              variant="primary"
              onActivate={() => controller.resolveConflict(true)}
            />
          </>
        ) : (
          <>
            <Button label="继续编辑" onActivate={() => controller.closeDialog()} />
            <Button
              label="核对更改"
              variant="primary"
              onActivate={() => controller.compareConflict()}
            />
          </>
        )
      }
    >
      {comparing && (
        <div className="admin-conflict-list">
          {differences(editor, latest, (configuration) => describeModel(state, configuration)).map(
            (row) => (
              <section key={row.label}>
                <h3>{row.label}</h3>
                <dl>
                  <dt>当前草稿</dt>
                  <dd>{row.local}</dd>
                  <dt>最新配置</dt>
                  <dd>{row.latest}</dd>
                </dl>
              </section>
            ),
          )}
        </div>
      )}
    </Dialog>
  );
}

export function AdminDialogs({ state, controller }: { state: State; controller: AdminController }) {
  const dialog = state.dialog;

  if (dialog?.kind === 'discard') {
    return (
      <Dialog
        open
        title="未保存的更改"
        description="当前表单仍有未保存的更改。"
        onRequestClose={() => controller.closeDialog()}
        footer={
          <>
            <Button
              label="继续编辑"
              variant="primary"
              autoFocus
              onActivate={() => controller.closeDialog()}
            />
            <Button label="放弃更改" onActivate={() => controller.discard()} />
          </>
        }
      />
    );
  }
  if (dialog?.kind === 'delete') {
    return <DeletionDialog editor={dialog.editor} state={state} controller={controller} />;
  }
  if (dialog?.kind === 'disable') {
    return (
      <Dialog
        open
        title="停用成员"
        description={
          '停用「' +
          dialog.member.name +
          '」后，所有项目的职位候选中都将不再显示该成员。正在执行的任务及历史记录会保留。'
        }
        onRequestClose={() => controller.closeDialog()}
        footer={
          <>
            <Button label="取消" autoFocus onActivate={() => controller.closeDialog()} />
            <Button label="停用成员" tone="danger" onActivate={() => void controller.disable()} />
          </>
        }
      />
    );
  }
  if (dialog?.kind === 'conflict') {
    return <ConflictDialog state={state} controller={controller} />;
  }

  return null;
}
