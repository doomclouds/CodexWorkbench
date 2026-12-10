import { catalogWorkSummary, catalogWorkId } from '../../data/catalog/index.js';
import { useEffect, useId, useReducer, useRef, useState, type CSSProperties } from 'react';
import { MoreHorizontal, Plus, Search } from 'lucide-react';
import {
  defaultCatalogTagColor,
  type CatalogDirectory,
  type CatalogProject,
  type CatalogProjectService,
  type CatalogPurpose,
  type CatalogPurposeInput,
  type CatalogWork,
} from '../../data/catalog/index.js';
import {
  AnchoredPopover,
  Button,
  Dialog,
  TextField,
  type TextFieldHandle,
} from '../../ui/base/index.js';
import { WorkbenchMenu } from './WorkbenchMenu.js';
import './workbench-tags.css';

interface ProjectTagResult {
  readonly project?: CatalogProject;
  readonly purposes: readonly CatalogPurpose[];
}

type TagInput = Omit<CatalogPurposeInput, 'projectId' | 'commandId'>;
type TagResult = Awaited<ReturnType<CatalogProjectService['managePurpose']>>;

interface TagPanelProps {
  readonly service: CatalogProjectService;
  readonly freshProjectService?: Pick<CatalogProjectService, 'resolve'>;
  readonly projectId: string;
  readonly trigger: HTMLButtonElement;
  readonly onClose: () => void;
  readonly restoreFocus: () => void;
  readonly onChanged: (cursor?: string) => void;
  readonly observeChanges?: CatalogDirectory['subscribeChanges'];
  readonly createCommandId: () => string;
}

export interface TagDialogTarget {
  readonly projectId: string;
  readonly trigger: HTMLButtonElement;
}

const tagColors = [
  { name: '灰色', value: defaultCatalogTagColor },
  { name: '绿色', value: '#86A879' },
  { name: '橙色', value: '#D68A4D' },
  { name: '蓝色', value: '#6B98C0' },
  { name: '紫色', value: '#A786C5' },
  { name: '红色', value: '#C36B6B' },
] as const;

export function TagDot({ color }: Pick<CatalogPurpose, 'color'>) {
  const style = { '--workbench-tag-color': color ?? defaultCatalogTagColor } as CSSProperties;

  return <span className="studio-workbench-tag-dot" style={style} aria-hidden="true" />;
}

function nameError(name: string) {
  if (!name) {
    return '请输入标签名称。';
  }
  if (name.length > 200 || /\p{Cc}/u.test(name)) {
    return '标签名称最多 200 个字符，不能含控制字符。';
  }

  return undefined;
}

const failedActions: Record<TagInput['action'], string> = {
  create: '未能新建标签。',
  update: '未能保存标签更改。',
  attach: '未能添加标签。',
  detach: '未能移除标签。',
  previewRetire: '未能读取停用影响范围。',
  retire: '未能停用标签。请重新查看影响范围。',
  undoRetire: '未能撤销停用。',
};

function errorMessage(message: string, cause: unknown) {
  return cause instanceof Error ? message + ' ' + cause.message : message;
}

function mergeTag(data: ProjectTagResult | undefined, tag: CatalogPurpose) {
  if (!data) {
    return data;
  }

  const previous = data.purposes.find((item) => item.purposeId === tag.purposeId);
  if (previous && previous.version > tag.version) {
    return data;
  }

  const purposes = previous
    ? data.purposes.map((item) => (item.purposeId === tag.purposeId ? tag : item))
    : [...data.purposes, tag];

  return { ...data, purposes };
}

function useProjectTags({
  service,
  freshProjectService,
  projectId,
  createCommandId,
  onChanged,
  observeChanges,
}: TagPanelProps) {
  const [data, setData] = useState<ProjectTagResult>();
  const [readError, setReadError] = useState<string>();
  const [writeError, setWriteError] = useState<string>();
  const [revision, reload] = useReducer((value: number) => value + 1, 0);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ key: string; id: string }>(undefined);
  const pending = useRef<AbortController>(undefined);
  const rejectedEdit = useRef<{ input: TagInput; message: string }>(undefined);
  const project = data?.project;
  const canWrite = Boolean(project && !project.archived && !readError);

  useEffect(() => {
    const read = new AbortController();
    const rejected = rejectedEdit.current;
    const projectSource = rejected && freshProjectService ? freshProjectService : service;

    projectSource
      .resolve(projectId, read.signal)
      .then((result) => {
        if (!read.signal.aborted) {
          setData(result);
          setReadError(result.project ? undefined : '项目不存在。');
          if (rejected) {
            const latest = result.purposes.find(
              (tag) => tag.purposeId === rejected.input.purposeId,
            );

            if (latest && !latest.retired && latest.version === rejected.input.expectedVersion) {
              setWriteError(rejected.message);
            }
          }
        }
      })
      .catch((cause: unknown) => {
        if (!read.signal.aborted) {
          setReadError(errorMessage('无法读取项目标签。', cause));
        }
      })
      .finally(() => {
        if (rejected && !read.signal.aborted) {
          rejectedEdit.current = undefined;
          pending.current = undefined;
          setBusy(false);
        }
      });

    return () => read.abort();
  }, [service, projectId, freshProjectService, revision]);
  useEffect(() => observeChanges?.(reload), [observeChanges]);
  useEffect(() => () => pending.current?.abort(), []);

  function refresh(cursor?: string) {
    if (!observeChanges) {
      reload();
    }
    onChanged(cursor);
  }

  function apply(input: TagInput, complete?: (result: TagResult) => void) {
    if (pending.current || !canWrite) {
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    setWriteError(undefined);
    const preview = input.action === 'previewRetire';

    function send() {
      const key = JSON.stringify({ ...input, expectedVersion: input.expectedVersion?.toString() });
      if (!preview && attempt.current?.key !== key) {
        attempt.current = { key, id: createCommandId() };
      }

      return service.managePurpose(
        { ...input, projectId, commandId: preview ? undefined : attempt.current?.id },
        signal,
      );
    }

    function finish() {
      pending.current = undefined;
      setBusy(false);
    }

    function received(result: TagResult) {
      if (signal.aborted) {
        return;
      }

      finish();
      complete?.(result);
      if (!preview) {
        attempt.current = undefined;
        if (result.purpose) {
          const updated = result.purpose;
          setData((current) => mergeTag(current, updated));
        }
        refresh(result.catalogCursor);
      }
    }

    function failed(cause: unknown) {
      if (signal.aborted) {
        return;
      }

      const name =
        input.name ?? data?.purposes.find((item) => item.purposeId === input.purposeId)?.name;
      const actionError = (name ? '「' + name + '」' : '') + failedActions[input.action];
      const message = errorMessage(actionError, cause);
      const status = cause instanceof Error && 'status' in cause ? cause.status : undefined;
      if (input.action === 'update' && status === 409) {
        rejectedEdit.current = { input, message };
        reload();
        return;
      }

      finish();
      setWriteError(message);
      refresh();
    }

    Promise.resolve().then(send).then(received).catch(failed);
  }

  return { data, project, canWrite, readError, writeError, busy, reload, apply };
}

type ProjectTagsState = ReturnType<typeof useProjectTags>;

function TagPanelStatus({ data, readError, writeError, reload }: ProjectTagsState) {
  return (
    <>
      {readError && (
        <div className="studio-workbench-tag-error" role="alert">
          {readError} <Button label="重试" onActivate={reload} />
        </div>
      )}
      {writeError && (
        <div className="studio-workbench-tag-error" role="alert">
          {writeError}
        </div>
      )}
      {!data && !readError && <p role="status">正在读取项目标签</p>}
    </>
  );
}

function TagCheckbox({
  tag,
  checked,
  blocked,
  onChange,
}: {
  readonly tag: CatalogPurpose;
  readonly checked: boolean;
  readonly blocked: boolean;
  readonly onChange: (tag: CatalogPurpose, checked: boolean) => void;
}) {
  return (
    <label className="studio-workbench-tag-choice">
      <TagDot color={tag.color} />
      <span>{tag.name}</span>
      <input
        type="checkbox"
        checked={checked}
        aria-disabled={blocked}
        onChange={(event) => onChange(tag, event.currentTarget.checked)}
      />
    </label>
  );
}

export function EditWorkTags({ work, ...props }: TagPanelProps & { readonly work: CatalogWork }) {
  const tags = useProjectTags(props);
  const { trigger, onClose, restoreFocus } = props;
  const entry = catalogWorkSummary(work);
  const workId = catalogWorkId(work);
  const [receipt, setReceipt] = useState<{ entry: typeof entry; ids: ReadonlySet<string> }>();
  const assigned =
    receipt?.entry === entry ? receipt.ids : new Set(entry.purposes?.map((tag) => tag.purposeId));
  const [search, setSearch] = useState('');
  const [validation, setValidation] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const name = search.trim();
  const tagsInProject = tags.data?.purposes ?? [];
  const choices = tagsInProject.filter(
    (tag) => !tag.retired && tag.name.toLocaleLowerCase().includes(name.toLocaleLowerCase()),
  );
  const sameName = tagsInProject.find((tag) => tag.name === name);
  const blocked = tags.busy || !tags.canWrite;

  function applyMembership(result: TagResult) {
    setReceipt({ entry, ids: new Set(result.purposes.map(({ purposeId }) => purposeId)) });
  }

  function handleTagMembership(tag: CatalogPurpose, checked: boolean) {
    if (blocked) {
      return;
    }

    tags.apply(
      {
        action: checked ? 'attach' : 'detach',
        purposeId: tag.purposeId,
        expectedVersion: tag.version,
        workKind: work.kind,
        workId,
      },
      applyMembership,
    );
  }

  function addTag() {
    if (blocked || sameName) {
      return;
    }

    const error = nameError(name);
    if (error) {
      setValidation(error);
      return;
    }

    tags.apply({ action: 'create', name, workKind: work.kind, workId }, (result) => {
      applyMembership(result);
      setSearch('');
      input.current?.focus();
    });
  }

  return (
    <AnchoredPopover
      open
      anchor={trigger}
      label="编辑标签"
      align="end"
      placement="top"
      portalRoot={trigger.closest<HTMLElement>('.studio-workbench')}
      initialFocus={() => input.current?.focus()}
      restoreFocus={restoreFocus}
      onRequestClose={(reason) => {
        if (!tags.busy || reason === 'anchor-hidden') {
          onClose();
        }
      }}
    >
      <div className="studio-workbench-edit-tags">
        <h2>编辑标签</h2>
        <TagPanelStatus {...tags} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            addTag();
          }}
        >
          <label className="studio-workbench-tag-search">
            <Search size={16} aria-hidden="true" />
            <input
              ref={input}
              aria-label="查找或新建标签"
              placeholder="查找或新建标签"
              value={search}
              readOnly={tags.busy}
              onChange={(event) => {
                setSearch(event.currentTarget.value);
                setValidation(undefined);
              }}
            />
          </label>
          {validation && (
            <p className="studio-workbench-tag-error" role="alert">
              {validation}
            </p>
          )}
          <div className="studio-workbench-tag-choices" aria-busy={tags.busy}>
            {choices.map((tag) => (
              <TagCheckbox
                key={tag.purposeId}
                tag={tag}
                checked={assigned.has(tag.purposeId)}
                blocked={blocked}
                onChange={handleTagMembership}
              />
            ))}
          </div>
          {sameName?.retired && <p className="studio-workbench-tag-hint">同名标签已停用。</p>}
          {name && !sameName && tags.canWrite && (
            <Button
              label={'新建「' + name + '」并添加'}
              type="submit"
              icon={<Plus size={16} />}
              disabled={blocked}
            />
          )}
          {!name && choices.length === 0 && tags.project && (
            <p className="studio-workbench-tag-hint">此项目还没有可用标签。</p>
          )}
          {tags.busy && (
            <span className="studio-workbench-sr-only" role="status">
              正在保存标签
            </span>
          )}
        </form>
      </div>
    </AnchoredPopover>
  );
}

type TagEdit = { kind: 'create' } | { kind: 'rename' | 'color'; tag: CatalogPurpose };

interface RetirePreview {
  readonly tag: CatalogPurpose;
  readonly count: number;
}

function TagRow({
  tag,
  blocked,
  onEdit,
  onRetire,
  onUndo,
}: {
  readonly tag: CatalogPurpose;
  readonly blocked: boolean;
  readonly onEdit: (edit: TagEdit) => void;
  readonly onRetire: (tag: CatalogPurpose) => void;
  readonly onUndo: (tag: CatalogPurpose) => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement>();
  const [initialFocus, setInitialFocus] = useState<'first' | 'last'>('first');
  const menuId = useId();
  const label = '管理标签：' + tag.name;

  function choose(action: () => void) {
    setAnchor(undefined);
    anchor?.focus();
    action();
  }

  return (
    <li className="studio-workbench-tag-row">
      <TagDot color={tag.color} />
      <span>
        {tag.name}
        {tag.retired && <small>已停用</small>}
      </span>
      <span className="studio-workbench-tag-count">
        {tag.affectedWorks === undefined ? '使用数量未知' : tag.affectedWorks + ' 件'}
      </span>
      {tag.retired ? (
        <button
          type="button"
          className="studio-workbench-tag-undo"
          aria-label={'撤销停用：' + tag.name}
          disabled={blocked}
          onClick={() => onUndo(tag)}
        >
          撤销停用
        </button>
      ) : (
        <>
          <button
            type="button"
            className="studio-workbench-icon-button"
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={anchor !== undefined}
            aria-controls={anchor ? menuId : undefined}
            disabled={blocked}
            onClick={(event) => {
              setInitialFocus('first');
              setAnchor(anchor ? undefined : event.currentTarget);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setInitialFocus(event.key === 'ArrowUp' ? 'last' : 'first');
                setAnchor(event.currentTarget);
              }
            }}
          >
            <MoreHorizontal size={18} />
          </button>
          {anchor && (
            <WorkbenchMenu
              id={menuId}
              anchor={anchor}
              label={label}
              initialFocus={initialFocus}
              onClose={() => setAnchor(undefined)}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => choose(() => onEdit({ kind: 'rename', tag }))}
              >
                重命名
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => choose(() => onEdit({ kind: 'color', tag }))}
              >
                更改颜色
              </button>
              <button
                type="button"
                role="menuitem"
                data-tone="danger"
                onClick={() => choose(() => onRetire(tag))}
              >
                停用
              </button>
            </WorkbenchMenu>
          )}
        </>
      )}
    </li>
  );
}

function TagEditConflict({
  baseline,
  latest,
}: {
  readonly baseline: CatalogPurpose;
  readonly latest: CatalogPurpose;
}) {
  const originalColor = baseline.color ?? defaultCatalogTagColor;
  const currentColor = latest.color ?? defaultCatalogTagColor;

  return (
    <div className="studio-workbench-tag-conflict" role="alert">
      <p>标签已更新。</p>
      <p>当前名称「{latest.name}」</p>
      <p>
        当前颜色
        <TagDot color={currentColor} />
        {currentColor}
      </p>
      {baseline.name !== latest.name && <p>名称已更改。</p>}
      {originalColor !== currentColor && <p>颜色已更改。</p>}
    </div>
  );
}

function TagEditForm({
  edit,
  tags,
  onClose,
}: {
  readonly edit: TagEdit;
  readonly tags: ProjectTagsState;
  readonly onClose: () => void;
}) {
  const existing = edit.kind === 'create' ? undefined : edit.tag;
  const { name: originalName = '', color: originalColor = defaultCatalogTagColor } = existing ?? {};
  const [name, setName] = useState(originalName);
  const [color, setColor] = useState(originalColor);
  const [baseline, setBaseline] = useState(existing);
  const [validation, setValidation] = useState<string>();
  const latest = tags.data?.purposes.find((tag) => tag.purposeId === baseline?.purposeId);
  const conflict = baseline && latest && baseline.version !== latest.version;
  const unavailable = existing && (!latest || latest.retired);
  const blocked = tags.busy || !tags.canWrite || Boolean(unavailable);
  const field = useRef<TextFieldHandle>(null);
  const colors = useRef<HTMLFieldSetElement>(null);
  const group = useId();
  useEffect(() => {
    if (edit.kind === 'color') {
      (
        colors.current?.querySelector<HTMLInputElement>('input:checked') ??
        colors.current?.querySelector<HTMLInputElement>('input')
      )?.focus();
    } else {
      field.current?.select();
    }
  }, [edit.kind]);

  function handleSubmit() {
    if (blocked) {
      return;
    }

    const newName = name.trim();
    const duplicateName = tags.data?.purposes.find(
      (tag) => tag.name === newName && tag.purposeId !== existing?.purposeId,
    );
    const error = nameError(newName);
    if (edit.kind !== 'color' && (error || duplicateName)) {
      const duplicate =
        edit.kind === 'create'
          ? '已有同名标签，可以直接用于作品。'
          : '已有同名标签，请使用其他名称。';
      setValidation(error ?? (duplicateName?.retired ? '同名标签已停用。' : duplicate));
      return;
    }

    if (edit.kind === 'create') {
      tags.apply({ action: 'create', name: newName, color }, onClose);
      return;
    }

    if (!latest) {
      return;
    }

    const unchanged = edit.kind === 'rename' ? newName === originalName : color === originalColor;

    if (unchanged) {
      onClose();
      return;
    }

    setBaseline(latest);
    tags.apply(
      {
        action: 'update',
        purposeId: latest.purposeId,
        expectedVersion: latest.version,
        ...(edit.kind === 'rename' ? { name: newName } : { color }),
      },
      onClose,
    );
  }

  return (
    <form
      className="studio-workbench-tag-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!conflict) {
          handleSubmit();
        }
      }}
    >
      {edit.kind !== 'color' && (
        <TextField
          ref={field}
          label="标签名称"
          value={name}
          error={validation}
          onValueChange={(next) => {
            setName(next);
            setValidation(undefined);
          }}
          readOnly={tags.busy}
        />
      )}
      {edit.kind !== 'rename' && (
        <fieldset ref={colors} className="studio-workbench-tag-colors" disabled={tags.busy}>
          <legend>标签颜色</legend>
          {tagColors.map((swatch) => (
            <label key={swatch.value} title={swatch.name}>
              <input
                type="radio"
                name={group}
                checked={color === swatch.value}
                aria-label={swatch.name}
                onChange={() => setColor(swatch.value)}
              />
              <TagDot color={swatch.value} />
            </label>
          ))}
        </fieldset>
      )}
      {conflict && <TagEditConflict baseline={baseline} latest={latest} />}
      {unavailable && (
        <p className="studio-workbench-tag-error" role="alert">
          {latest?.retired ? '标签已停用。' : '标签已不存在。'}
        </p>
      )}
      <div className="studio-workbench-dialog-actions">
        <Button label="取消" disabled={tags.busy} onActivate={onClose} />
        {conflict ? (
          <Button
            key="confirm"
            label="按最新版本保存"
            variant="primary"
            disabled={blocked}
            onActivate={handleSubmit}
          />
        ) : (
          <Button
            key="save"
            label={existing ? '保存' : '新建'}
            type="submit"
            variant="primary"
            disabled={blocked}
          />
        )}
      </div>
    </form>
  );
}

export function ProjectTags(props: TagPanelProps) {
  const tags = useProjectTags(props);
  const [edit, setEdit] = useState<TagEdit>();
  const [preview, setPreview] = useState<RetirePreview>();
  const blocked = tags.busy || !tags.canWrite;

  function previewRetire(tag: CatalogPurpose) {
    tags.apply({ action: 'previewRetire', purposeId: tag.purposeId }, (result) => {
      if (result.purpose) {
        setPreview({ tag: result.purpose, count: result.affectedWorks });
      }
    });
  }

  function confirmRetire(target: RetirePreview) {
    setPreview(undefined);
    tags.apply({
      action: 'retire',
      purposeId: target.tag.purposeId,
      expectedVersion: target.tag.version,
    });
  }

  return (
    <Dialog
      open
      title="管理标签"
      description={tags.data?.project?.name}
      closeLabel="关闭管理标签"
      restoreFocus={props.restoreFocus}
      onRequestClose={() => {
        if (!tags.busy) {
          props.onClose();
        }
      }}
    >
      <div className="studio-workbench-manage-tags">
        <TagPanelStatus {...tags} />
        {tags.data?.project?.archived && <p className="studio-workbench-tag-hint">项目已归档。</p>}
        {tags.data && (
          <>
            <ul className="studio-workbench-tag-rows" aria-label="项目标签">
              {tags.data.purposes.map((tag) => (
                <TagRow
                  key={tag.purposeId}
                  tag={tag}
                  blocked={blocked || Boolean(edit || preview)}
                  onEdit={setEdit}
                  onRetire={previewRetire}
                  onUndo={(item) =>
                    tags.apply({
                      action: 'undoRetire',
                      purposeId: item.purposeId,
                      expectedVersion: item.version,
                    })
                  }
                />
              ))}
            </ul>
            {tags.data.purposes.length === 0 && (
              <p className="studio-workbench-tag-hint">此项目还没有标签。</p>
            )}
            {preview && (
              <div className="studio-workbench-tag-form">
                <p>
                  停用「{preview.tag.name}」将从本项目 {preview.count} 件作品上撤掉此标签。
                </p>
                <div className="studio-workbench-dialog-actions">
                  <Button label="取消" onActivate={() => setPreview(undefined)} />
                  <Button
                    label="确认停用"
                    variant="primary"
                    onActivate={() => confirmRetire(preview)}
                  />
                </div>
              </div>
            )}
            {edit ? (
              <TagEditForm edit={edit} tags={tags} onClose={() => setEdit(undefined)} />
            ) : (
              <Button
                label="新建标签"
                icon={<Plus size={16} />}
                disabled={blocked || Boolean(preview)}
                onActivate={() => setEdit({ kind: 'create' })}
              />
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
