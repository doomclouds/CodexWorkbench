import { Fragment, useLayoutEffect, useRef } from 'react';
import type { ManagedMember, ManagedProvider } from '../../contracts/admin.ts';
import { Avatar, Button, Dialog, StatusText } from '../ui/index.ts';
import { avatarNames } from './avatar-picker.tsx';
import { providerOptions, type AdminController } from './controller.ts';
import {
  differences,
  type ChangeRow,
  type Editor,
  type MemberEditor,
  type MemberModelConfiguration,
} from './editor.ts';
import {
  distinguishModelIdentities,
  effortLabel,
  effortChoices,
  inheritEffortLabel,
  modelChoiceIndex,
  modelIdentityFromChoice,
} from './forms/index.ts';
import './conflict.css';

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

function describeModel(
  state: State,
  editor: MemberEditor,
  models: ReturnType<typeof modelChoiceIndex>['byId'],
) {
  const { providerId, modelId, reasoningEffort } = editor.draft;
  const provider = state.catalog?.providers.find((item) => item.id === providerId);
  const providerName = provider?.name ?? (providerId ? '已删除或不可用的提供方' : '未选择提供方');
  const options = providerOptions(state, providerId, modelId);
  const saved = state.catalog?.members.find(
    (member) => member.providerId === providerId && member.modelId === modelId && member.modelName,
  );
  const history =
    editor.base?.providerId === providerId && editor.base.modelId === modelId
      ? editor.base.modelName
      : undefined;
  const savedName =
    saved?.modelName ??
    provider?.service?.models.find((item) => item.id === modelId)?.name ??
    history;
  const model = modelIdentityFromChoice(models.get(modelId), modelId, provider?.kind, savedName);
  const effort = effortChoices(options).find((choice) => choice.id === reasoningEffort);
  const effortName =
    reasoningEffort == null ? inheritEffortLabel : effort?.label || effortLabel(reasoningEffort);

  return { providerName, model, effortName };
}

function describeModels(state: State, editor: Editor, latest: Editor) {
  if (editor.kind !== 'member' || latest.kind !== 'member') {
    return () => '';
  }

  const { providerId, modelId, reasoningEffort } = editor.draft;
  const providerIds = new Set([providerId, latest.draft.providerId]);
  const indexes = new Map(
    [...providerIds].map((id) => {
      const provider = state.catalog?.providers.find((item) => item.id === id);
      return [id, modelChoiceIndex(providerOptions(state, id), provider?.kind).byId];
    }),
  );
  const local = describeModel(state, editor, indexes.get(providerId)!);
  const remote = describeModel(state, latest, indexes.get(latest.draft.providerId)!);
  if (providerId === latest.draft.providerId) {
    distinguishModelIdentities([local.model, remote.model]);
  }

  return (configuration: MemberModelConfiguration) => {
    const description =
      configuration.providerId === providerId &&
      configuration.modelId === modelId &&
      configuration.reasoningEffort === reasoningEffort
        ? local
        : remote;
    const { providerName, model, effortName } = description;
    return `提供方：${providerName}\n模型：${model.id ? model.label : '未选择模型'}\n推理强度：${effortName}`;
  };
}

function conflictValue(row: ChangeRow, editor: Editor, value: string) {
  if (row.key !== 'avatar' || editor.kind !== 'member') {
    return value;
  }

  const { avatar } = editor.draft;
  return (
    <span className="admin-conflict-avatar">
      <Avatar avatar={avatar} />
      {avatarNames[avatar]}
    </span>
  );
}

function conflictSummary(rows: ChangeRow[]) {
  if (!rows.length) {
    return '当前草稿与最新配置一致。';
  }

  const fields = rows.map((row) => row.label).join('、');
  const local = rows
    .filter((row) => row.localChange)
    .map((row) => row.label)
    .join('、');
  const consequence = local
    ? `采用最新配置会放弃你对${local}的修改。`
    : '你的修改已包含在最新配置中。';

  return `${rows.length} 项差异（${fields}）。${consequence}`;
}

function ConflictDialog({ state, controller }: { state: State; controller: AdminController }) {
  const editor = state.editor;
  const latest = state.conflict?.latest;
  const revision = latest?.base?.revision;
  const dialog = state.dialog?.kind === 'conflict' ? state.dialog : undefined;
  const comparing = dialog?.compare;
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (comparing && list.current) {
      list.current.scrollTop = 0;
      list.current.focus();
    }
  }, [comparing, revision]);

  if (!editor) {
    return null;
  }

  const label = editor.kind === 'member' ? '成员' : '提供方';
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
            onActivate={() => controller.resolveConflict(false, undefined)}
          />
        }
      />
    );
  }

  const rows = comparing ? differences(editor, latest, describeModels(state, editor, latest)) : [];
  const reminder = dialog?.refreshed ? '配置再次更新，请重新核对。' : '';
  const description = comparing
    ? reminder + conflictSummary(rows)
    : '另一个对话更新了此配置。你的更改仍保留，请在保存前核对。';

  return (
    <Dialog
      open
      title={label + '配置已更新'}
      description={description}
      onRequestClose={() => controller.closeDialog()}
      footer={
        comparing ? (
          <Fragment key={revision}>
            <Button
              label="采用最新配置"
              onActivate={() => controller.resolveConflict(false, revision)}
            />
            <Button
              label="保留我的修改"
              variant="primary"
              onActivate={() => controller.resolveConflict(true, revision)}
            />
          </Fragment>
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
        <div
          ref={list}
          role="region"
          aria-label="配置差异"
          aria-description={reminder || undefined}
          tabIndex={0}
          className="admin-conflict-list"
        >
          {rows.length > 0 ? (
            <p>
              {rows.some((row) => row.key === 'execution')
                ? '「保留我的修改」将提供方、模型与推理强度视作一组。改过其中一项就保留整组草稿值，其他未改动的字段采用最新值。'
                : '选择「保留我的修改」后，未改动的字段采用最新值。'}
            </p>
          ) : (
            <p>两种选择的结果相同。</p>
          )}
          {rows.map((row) => (
            <section key={row.key}>
              <h3>{row.label}</h3>
              <dl>
                <dt>当前草稿</dt>
                <dd>{conflictValue(row, editor, row.local)}</dd>
                <dt>最新配置</dt>
                <dd>{conflictValue(row, latest, row.latest)}</dd>
              </dl>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}

export function DiscardDialog({
  editor,
  controller,
  onResume,
}: {
  editor: Editor;
  controller: AdminController;
  onResume: (reason: 'resume' | 'dismiss') => void;
}) {
  const resume = useRef<'resume' | 'dismiss' | null>(null);
  const name = editor.base?.name || editor.draft.name.trim();
  const subject = name ? '「' + name + '」' : '当前表单';
  return (
    <Dialog
      open
      title="未保存的更改"
      description={subject + '仍有未保存的更改。'}
      onRequestClose={() => {
        resume.current = 'dismiss';
        controller.closeDialog();
      }}
      restoreFocus={() => {
        if (resume.current) {
          onResume(resume.current);
        }
      }}
      footer={
        <>
          <Button
            label="继续编辑"
            variant="primary"
            autoFocus
            onActivate={() => {
              resume.current = 'resume';
              controller.closeDialog();
            }}
          />
          <Button label="放弃更改" onActivate={() => controller.discard()} />
        </>
      }
    />
  );
}

export function AdminDialogs({ state, controller }: { state: State; controller: AdminController }) {
  const dialog = state.dialog;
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
