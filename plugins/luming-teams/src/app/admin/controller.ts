import type { AdminClient } from '../../bridge/mcp/admin.ts';
import type {
  Catalog,
  HistoryDetail,
  ManagedMember,
  ManagedProvider,
} from '../../contracts/admin.ts';
import type { MemberDraft, ProviderDraft } from '../../contracts/configuration.ts';
import { isAccountModel } from '../../contracts/dsh.ts';
import { maintenanceDue, type ProviderState } from '../../contracts/provider-state.ts';
import type { ProviderOption } from '../../contracts/provider.ts';
import type { TaskGroup } from '../../contracts/task-groups.ts';
import type { TaskStatus } from '../../contracts/task.ts';
import {
  dirty,
  editMember,
  editProvider,
  equalValue,
  latestEditor,
  newMember,
  newProvider,
  rebaseEditor,
  validEditor,
  type Editor,
  type MemberEditor,
  type Section,
} from './editor.ts';
import { modelAvailability } from './forms/model-labels.ts';

export type PanelDialog =
  | { kind: 'discard'; proceed: () => void }
  | { kind: 'delete'; editor: Editor }
  | { kind: 'disable'; member: ManagedMember }
  | { kind: 'conflict'; compare: boolean; refreshed?: boolean };

interface HistoryPage {
  items: readonly TaskGroup[];
  selected?: TaskGroup;
  query: string;
  filter?: TaskStatus;
  pending: boolean;
  error?: string;
  groupError?: string;
  hasMore: boolean;
  detailId?: string;
  detail?: HistoryDetail;
  detailError?: string;
}

interface Diagnostic {
  connection: 'unknown' | 'ready' | 'failed' | 'checking' | 'auth' | 'partial' | 'disabled';
  service?: ProviderState;
  at?: number;
  automatic?: boolean;
  message?: string;
}

interface OptionRead {
  observedAt?: number;
  pending?: boolean;
  options?: readonly ProviderOption[];
}

type ModelReads = ReadonlyMap<string | undefined, OptionRead>;

interface PanelState {
  catalog?: Catalog;
  section: Section;
  editor?: Editor;
  selectedMember?: string;
  selectedProvider?: string;
  showPane: boolean;
  dialog?: PanelDialog;
  conflict?: { latest?: Editor };
  error?: string;
  notice?: string;
  pending: boolean;
  history?: HistoryPage;
  options: ReadonlyMap<string, ModelReads>;
  diagnostics: ReadonlyMap<string, Diagnostic>;
}

const pageSize = 20;

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function providerKey(provider: ManagedProvider) {
  return JSON.stringify([provider.id, provider.revision]);
}

function updateMap<T>(current: ReadonlyMap<string, T>, key: string, value: T) {
  return new Map(current).set(key, value);
}

function savedReads(service: ProviderState) {
  const reads = new Map<string | undefined, OptionRead>();
  const confirmed = service.models.filter((item) => item.confirmed);
  const choices = confirmed.map(({ id: value, name, channel }) => ({
    value,
    name,
    group: channel,
  }));

  if (service.refreshedAt !== undefined || choices.length) {
    reads.set(undefined, {
      observedAt: service.refreshedAt,
      options: [{ id: 'model', currentValue: '', choices }],
    });
  }
  for (const model of confirmed) {
    if (model.efforts?.length) {
      reads.set(model.id, {
        observedAt: model.effortsAt,
        options: [{ id: 'reasoning_effort', currentValue: '', choices: model.efforts }],
      });
    }
  }
  return reads;
}

function modelReads(state: PanelState, providerId: string) {
  const provider = state.catalog?.providers.find((item) => item.id === providerId);
  if (!provider) {
    return undefined;
  }

  const local = state.options.get(providerKey(provider));
  if (!provider.service) {
    return local;
  }

  const combined = savedReads(provider.service);
  for (const [id, read] of local ?? []) {
    const version = Math.max(provider.service.refreshedAt ?? 0, combined.get(id)?.observedAt ?? 0);
    if ((read.observedAt ?? 0) >= version) {
      combined.set(id, read);
    }
  }
  return combined;
}

export function providerOptions(state: PanelState, providerId: string, modelId?: string) {
  const reads = modelReads(state, providerId);
  const general = reads?.get(undefined)?.options;
  if (!modelId) {
    return general ?? [];
  }

  const catalog = reads?.get(undefined);
  if (catalog?.options && !offersChoice(catalog, 'model', modelId)) {
    return catalog.options.filter((item) => item.id === 'model');
  }

  const specific = reads?.get(modelId)?.options ?? [];
  if (!general || general === specific) {
    return specific;
  }

  return [
    ...general.filter((option) => option.id === 'model'),
    ...specific.filter((option) => option.id !== 'model'),
  ];
}

function catalogReads(read: OptionRead): ModelReads {
  const reads = new Map<string | undefined, OptionRead>([[undefined, read]]);
  const models = read.options?.find((option) => option.id === 'model');
  if (!read.pending && models?.choices.some((choice) => choice.value === models.currentValue)) {
    reads.set(models.currentValue, read);
  }

  return reads;
}

function offersChoice(read: OptionRead | undefined, optionId: string, value: string) {
  const option = read?.options?.find((item) => item.id === optionId);
  return option?.choices.some((choice) => choice.value === value);
}

export function providerDiagnostic(state: PanelState, provider: ManagedProvider): Diagnostic {
  const { service } = provider;
  if (provider.enabled === false) {
    return { connection: 'disabled', service };
  }

  const local = state.diagnostics.get(providerKey(provider));
  if (local?.connection === 'checking') {
    return { ...local, service };
  }

  const newer = (local?.at ?? 0) > (service?.checkedAt ?? 0);
  const status = newer ? local?.connection : service?.status;
  const detail = local?.connection === status ? local?.message : undefined;
  if (status === 'failed' || status === 'auth') {
    return { connection: status, service, message: detail };
  }

  const { unavailable } = modelAvailability(providerOptions(state, provider.id), provider.kind);
  if (service?.models.some((item) => !item.confirmed && !unavailable(item.id))) {
    return { connection: 'partial', service };
  }

  return { connection: status ?? 'unknown', message: detail, service };
}

function changedSelectionIssue(state: PanelState, editor: MemberEditor) {
  const { modelId, providerId, reasoningEffort } = editor.draft;
  const { initial } = editor;
  const sameConfiguration =
    initial.providerId === providerId &&
    initial.modelId === modelId &&
    initial.reasoningEffort === reasoningEffort;

  if (!modelId || (editor.base && sameConfiguration)) {
    return undefined;
  }

  const reads = modelReads(state, providerId);
  const catalog = reads?.get(undefined);
  const selected = reads?.get(modelId);
  if (catalog?.pending || selected?.pending) {
    return 'pending';
  }
  if (catalog?.options && !offersChoice(catalog, 'model', modelId)) {
    return 'model';
  }
  if (reasoningEffort != null && !offersChoice(selected, 'reasoning_effort', reasoningEffort)) {
    return 'effort';
  }

  return undefined;
}

export function selectionIssue(
  state: PanelState,
): 'pending' | 'model' | 'effort' | 'retired' | undefined {
  const editor = state.editor;
  if (editor?.kind !== 'member') {
    return undefined;
  }

  const { modelId, providerId } = editor.draft;
  const provider = state.catalog?.providers.find((item) => item.id === providerId);
  if (provider?.kind === 'deepseek-harness' && isAccountModel(modelId)) {
    return 'retired';
  }

  return changedSelectionIssue(state, editor);
}

export class AdminController {
  private readonly client: AdminClient;
  private state: PanelState = {
    section: 'members',
    showPane: false,
    pending: false,
    options: new Map(),
    diagnostics: new Map(),
  };
  private readonly listeners = new Set<() => void>();
  private key = 0;
  private catalogSequence = 0;
  private catalogRead?: Promise<void>;
  private historySequence = 0;
  private detailSequence = 0;
  private detailPending?: number;
  private catalogError?: string;
  private readonly maintenance = new Map<string, number>();

  constructor(client: AdminClient) {
    this.client = client;
  }

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(changes: Partial<PanelState>) {
    this.state = { ...this.state, ...changes };
    this.listeners.forEach((listener) => listener());
  }

  private nextKey() {
    this.key += 1;
    return this.key;
  }

  private selectEditor(section: Section, id?: string) {
    const catalog = this.state.catalog;
    if (!catalog) {
      return undefined;
    }

    const key = this.nextKey();
    if (section === 'members') {
      const member =
        id === undefined ? catalog.members[0] : catalog.members.find((item) => item.id === id);

      return member && editMember(member, key);
    }
    const provider =
      id === undefined ? catalog.providers[0] : catalog.providers.find((item) => item.id === id);

    return provider && editProvider(provider, key);
  }

  private activateEditor(editor?: Editor, section = this.state.section, showPane = true) {
    ++this.historySequence;
    ++this.detailSequence;
    const selection =
      section === 'members'
        ? { selectedMember: editor?.base?.id }
        : { selectedProvider: editor?.base?.id };
    this.update({
      ...selection,
      section,
      editor,
      showPane,
      history: undefined,
      dialog: undefined,
      conflict: undefined,
      error: undefined,
      notice: undefined,
    });

    if (!this.state.pending) {
      this.maintainSelection();
    }
  }

  private maintainSelection() {
    const { editor, catalog } = this.state;
    if (!editor || !catalog || dirty(editor)) {
      return;
    }

    const provider =
      editor.kind === 'provider'
        ? editor.base
        : catalog.providers.find((item) => item.id === editor.draft.providerId);

    if (!provider?.enabled) {
      return;
    }

    const due = maintenanceDue(provider.service);
    if (!due) {
      return;
    }

    const existingMember = editor.kind === 'member' && editor.base;
    const staleModels = provider.service?.refreshedAt !== undefined && due === 'discover';
    if (existingMember && !staleModels) {
      return;
    }

    this.maintain(provider);
  }

  private maintain(provider: ManagedProvider, forceDiscovery = false) {
    const key = providerKey(provider);
    const now = Date.now();
    if (this.state.diagnostics.get(key)?.connection === 'checking') {
      return;
    }
    if (!forceDiscovery && now - (this.maintenance.get(key) ?? 0) < 30000) {
      return;
    }

    this.maintenance.set(key, now);
    const pending: Diagnostic = { connection: 'checking', automatic: true };
    this.update({ diagnostics: updateMap(this.state.diagnostics, key, pending) });
    const finish = async (result?: Diagnostic) => {
      if (this.state.diagnostics.get(key) !== pending) {
        return;
      }

      const diagnostics = new Map(this.state.diagnostics);
      if (result) {
        diagnostics.set(key, result);
      } else {
        diagnostics.delete(key);
      }
      this.update({ diagnostics });
      await this.refresh();
    };
    const request = forceDiscovery
      ? this.discover(provider.id)
      : this.client.maintainProvider(provider);
    void request.then(
      () => finish(),
      (error: unknown) => finish({ connection: 'failed', at: now, message: message(error) }),
    );
  }

  private reconcile(editor: Editor, catalog: Catalog) {
    const latest = latestEditor(catalog, editor);
    if (!editor.base) {
      return;
    }

    if (latest?.base?.revision === editor.base.revision && latest) {
      this.refreshReferences(editor, latest);
      return;
    }

    if (dirty(editor)) {
      this.refreshConflict(latest);
      return;
    }

    if (latest) {
      if (latest.kind === 'member' && editor.kind === 'member') {
        latest.editingIdentity = editor.editingIdentity;
      }
      const dialog = this.state.dialog?.kind === 'conflict' ? undefined : this.state.dialog;
      this.update({ editor: latest, conflict: undefined, dialog });
    } else {
      this.activateEditor(this.selectEditor(this.state.section), this.state.section, false);
    }
  }

  private refreshReferences(editor: Editor, latest: Editor) {
    if (equalValue(editor.base, latest.base)) {
      return;
    }

    const changes: Partial<PanelState> = { editor: { ...editor, base: latest.base } as Editor };
    const dialog = this.state.dialog;
    if (
      dialog?.kind === 'delete' &&
      dialog.editor.base?.id === latest.base?.id &&
      dialog.editor.base?.revision === latest.base?.revision
    ) {
      changes.dialog = { kind: 'delete', editor: latest };
    }
    this.update(changes);
  }

  private refreshConflict(latest?: Editor) {
    const existing = this.state.conflict;
    const unchanged = existing && existing.latest?.base?.revision === latest?.base?.revision;
    if (unchanged && equalValue(existing.latest?.base, latest?.base)) {
      return;
    }

    let dialog = this.state.dialog;
    if (!unchanged && dialog?.kind === 'conflict' && dialog.compare) {
      dialog = { ...dialog, refreshed: true };
    } else if (!unchanged && !dialog) {
      dialog = { kind: 'conflict', compare: false };
    }
    this.update({ conflict: { latest }, dialog });
  }

  async refresh(force = false) {
    if (this.state.pending && !force) {
      return;
    }

    if (this.catalogRead && !force) {
      await this.catalogRead;
      return;
    }

    const read = this.readCatalog(++this.catalogSequence);
    this.catalogRead = read;
    try {
      await read;
    } finally {
      if (this.catalogRead === read) {
        this.catalogRead = undefined;
      }
    }
  }

  private async readCatalog(sequence: number) {
    try {
      const catalog = await this.client.catalog();
      if (sequence !== this.catalogSequence) {
        return;
      }

      const changes: Partial<PanelState> = {};
      if (!equalValue(this.state.catalog, catalog)) {
        changes.catalog = catalog;
      }
      if (this.catalogError && this.state.error === this.catalogError) {
        changes.error = undefined;
      }
      this.catalogError = undefined;
      if (Object.keys(changes).length) {
        this.update(changes);
      }
      if (this.state.history) {
        if (catalog.projectName) {
          await this.refreshHistory();
        }
        return;
      }
      const editor = this.state.editor;
      if (editor) {
        this.reconcile(editor, catalog);
      } else {
        const next = this.selectEditor(this.state.section);
        if (next) {
          this.activateEditor(next, this.state.section, false);
        }
      }
      if (!this.state.pending) {
        this.maintainSelection();
      }
    } catch (error) {
      if (sequence === this.catalogSequence) {
        this.reportCatalogError(error);
      }
    }
  }

  private reportCatalogError(error: unknown) {
    if (this.state.error && this.state.error !== this.catalogError) {
      return;
    }

    const failure = message(error);
    this.catalogError = failure;
    if (this.state.error !== failure) {
      this.update({ error: failure });
    }
  }

  private guard(proceed: () => void) {
    if (this.state.pending) {
      return;
    }

    if (dirty(this.state.editor)) {
      this.update({ dialog: { kind: 'discard', proceed } });
      return;
    }

    proceed();
  }

  select(section: Section, id?: string) {
    if (section === this.state.section && this.state.editor?.base?.id === id && id) {
      if (!this.selectEditor(section, id)) {
        this.update({ error: '目标配置已删除，请重新选择。' });
        return;
      }
      this.update({ showPane: true, dialog: undefined });
      return;
    }
    this.guard(() => {
      const target = this.selectEditor(section, id);
      if (id !== undefined && !target) {
        this.update({ error: '目标配置已删除，请重新选择。' });
        return;
      }

      this.activateEditor(target, section, true);
    });
  }

  selectSection(section: Section) {
    if (!this.state.history && section === this.state.section) {
      return;
    }

    const id = section === 'members' ? this.state.selectedMember : this.state.selectedProvider;
    this.guard(() => {
      const editor = this.selectEditor(section, id) ?? this.selectEditor(section);
      this.activateEditor(editor, section, false);
    });
  }

  add() {
    const { catalog, section } = this.state;
    if (!catalog) {
      return;
    }

    this.guard(() => {
      const editor =
        section === 'members' ? newMember(catalog, this.nextKey()) : newProvider(this.nextKey());
      this.activateEditor(editor, section);
    });
  }

  copy() {
    const { catalog, editor } = this.state;
    if (!catalog || editor?.kind !== 'member') {
      return;
    }

    this.guard(() => this.activateEditor(newMember(catalog, this.nextKey(), editor.draft)));
  }

  editorAction(action: string) {
    switch (action) {
      case 'copy':
        this.copy();
        break;
      case 'up':
      case 'down':
        this.move(action).catch((error) => this.update({ error: message(error) }));
        break;
      case 'disable':
        this.requestDisable();
        break;
      case 'delete':
        this.requestDelete();
        break;
    }
  }

  rowAction(section: Section, id: string, action: string) {
    const target = this.selectEditor(section, id);
    if (!target) {
      this.update({ error: '目标配置已删除，请重新选择。' });
      return;
    }

    this.guard(() => {
      const latest = this.selectEditor(section, id);
      if (!latest) {
        this.update({ error: '目标配置已删除，请重新选择。' });
        return;
      }
      if (latest.base?.revision !== target.base?.revision) {
        this.update({ error: '目标配置已更新，请核对后重试。' });
        return;
      }

      this.activateEditor(latest, section);
      this.editorAction(action);
    });
  }

  backToDirectory() {
    this.guard(() => {
      this.cancelEditor();
      this.update({ showPane: false });
    });
  }

  focusEditor() {
    if (!this.state.showPane && this.state.editor) {
      this.update({ showPane: true });
    }
  }

  editIdentity() {
    const { editor, pending } = this.state;
    if (editor?.kind === 'member' && !pending) {
      this.update({ editor: { ...editor, editingIdentity: true }, notice: undefined });
    }
  }

  changeMember(draft: MemberDraft) {
    const editor = this.state.editor;
    if (editor?.kind === 'member') {
      this.update({ editor: { ...editor, draft }, error: undefined, notice: undefined });
      if (draft.providerId !== editor.draft.providerId) {
        const next = this.state.catalog?.providers.find((item) => item.id === draft.providerId);
        if (next?.enabled && maintenanceDue(next.service) === 'discover') {
          this.maintain(next);
        }
      }
    }
  }

  changeProvider(draft: ProviderDraft) {
    const editor = this.state.editor;
    if (editor?.kind === 'provider') {
      this.update({ editor: { ...editor, draft }, error: undefined, notice: undefined });
    }
  }

  cancelEditor() {
    const { catalog, editor } = this.state;
    if (!catalog || !editor) {
      return;
    }

    const latest = latestEditor(catalog, editor);
    this.activateEditor(
      latest ?? this.selectEditor(this.state.section),
      this.state.section,
      Boolean(editor.base),
    );
  }

  closeDialog() {
    this.update({ dialog: undefined });
  }

  discard() {
    const dialog = this.state.dialog;
    if (dialog?.kind === 'discard') {
      this.closeDialog();
      dialog.proceed();
    }
  }

  compareConflict() {
    this.update({ dialog: { kind: 'conflict', compare: true } });
  }

  resolveConflict(keep: boolean, comparedRevision: number | undefined) {
    const { editor, conflict } = this.state;
    if (!editor || !conflict || conflict.latest?.base?.revision !== comparedRevision) {
      return;
    }

    if (keep && conflict.latest) {
      this.update({
        editor: rebaseEditor(editor, conflict.latest),
        conflict: undefined,
        dialog: undefined,
        error: undefined,
      });

      return;
    }
    this.cancelEditor();
  }

  requestDelete() {
    const editor = this.state.editor;
    if (editor?.base) {
      this.update({ dialog: { kind: 'delete', editor } });
    }
  }

  requestDisable() {
    const editor = this.state.editor;
    if (editor?.kind === 'member' && editor.base) {
      this.update({ dialog: { kind: 'disable', member: editor.base } });
    }
  }

  private async mutate(action: () => Promise<void>, notice: string) {
    if (this.state.pending) {
      return;
    }

    ++this.catalogSequence;
    this.update({ pending: true, dialog: undefined, error: undefined, notice: undefined });
    try {
      await action();
      this.update({ notice });
    } catch (error) {
      this.update({ error: message(error) });
    } finally {
      await this.refresh(true);
      this.update({ pending: false });
      this.maintainSelection();
    }
  }

  async save() {
    const { editor, catalog, conflict } = this.state;
    if (!editor || !catalog || conflict) {
      return;
    }
    if (!dirty(editor) || !validEditor(editor) || selectionIssue(this.state)) {
      return;
    }

    await this.mutate(async () => {
      if (editor.kind === 'member') {
        const member = await this.client.saveMember(editor.draft, editor.base);
        const managed: ManagedMember = {
          references: editor.base?.references ?? { bindings: 0, tasks: 0 },
          ...member,
        };
        this.activateEditor({
          ...editMember(managed, editor.key),
          createdFirstMember: !editor.base && catalog.members.length === 0,
        });
      } else {
        const provider = await this.client.saveProvider(editor.draft, editor.base);
        const managed: ManagedProvider = {
          references: editor.base?.references ?? { members: 0, bindings: 0, tasks: 0 },
          ...provider,
        };
        this.activateEditor(editProvider(managed, editor.key));
      }
    }, '已保存更改');
  }

  async remove() {
    const dialog = this.state.dialog;
    if (dialog?.kind !== 'delete' || !dialog.editor.base) {
      return;
    }

    const editor = dialog.editor;
    await this.mutate(async () => {
      if (editor.kind === 'member' && editor.base) {
        await this.client.removeMember(editor.base);
      }
      if (editor.kind === 'provider' && editor.base) {
        await this.client.removeProvider(editor.base);
      }
      this.activateEditor(undefined, this.state.section, false);
    }, '已删除');
  }

  async disable() {
    const dialog = this.state.dialog;
    if (dialog?.kind !== 'disable') {
      return;
    }

    const editor = editMember(dialog.member, this.nextKey());
    await this.mutate(async () => {
      const saved = await this.client.saveMember(
        { ...editor.draft, enabled: false },
        dialog.member,
      );
      const member = { ...dialog.member, ...saved };
      this.activateEditor(editMember(member, editor.key));
    }, '已停用成员');
  }

  async move(direction: 'up' | 'down') {
    const editor = this.state.editor;
    if (editor?.kind === 'member' && editor.base) {
      const base = editor.base;
      await this.mutate(() => this.client.moveMember(base, direction), '已调整成员顺序');
    }
  }

  providerCredentialStatus(providerId: string, expectedRevision: number) {
    return this.client.providerCredentialStatus(providerId, expectedRevision);
  }

  async changeProviderCredential(provider: ManagedProvider, action: 'set' | 'delete') {
    const { editor, pending, conflict } = this.state;
    const sameProvider =
      editor?.kind === 'provider' &&
      editor.base?.id === provider.id &&
      editor.base.revision === provider.revision;

    if (pending || conflict || !sameProvider) {
      throw new Error('请先核对并保存提供方的启动配置。');
    }
    if (editor.draft.settings.entryPath !== editor.initial.settings.entryPath) {
      throw new Error('请先核对并保存提供方的启动配置。');
    }

    ++this.catalogSequence;
    this.update({ pending: true, notice: undefined, error: undefined });
    let changed = false;
    try {
      const result = await (action === 'set'
        ? this.client.setProviderCredential(provider.id, provider.revision)
        : this.client.deleteProviderCredential(provider.id, provider.revision));

      changed = result.status === 'changed';
      if (changed) {
        const diagnostics = new Map(this.state.diagnostics);
        const options = new Map(this.state.options);
        const providers = this.state.catalog?.providers ?? [];
        for (const item of providers.filter((item) => item.kind === 'deepseek-harness')) {
          const key = providerKey(item);
          diagnostics.delete(key);
          options.delete(key);
          this.maintenance.delete(key);
        }
        this.update({ diagnostics, options });
      }
      return result;
    } finally {
      await this.refresh(true);
      this.update({ pending: false });
      const current = this.state.catalog?.providers.find((item) => item.id === provider.id);
      if (changed && current?.enabled && current.revision === provider.revision) {
        this.maintain(current, true);
      } else {
        this.maintainSelection();
      }
    }
  }

  async discover(providerId: string, modelId?: string) {
    const provider = this.state.catalog?.providers.find((item) => item.id === providerId);
    if (!provider) {
      throw new Error('请先保存提供方配置');
    }

    const key = providerKey(provider);
    const publish = (read: OptionRead) => {
      const reads =
        modelId === undefined
          ? catalogReads(read)
          : new Map(this.state.options.get(key)).set(modelId, read);
      this.update({ options: updateMap(this.state.options, key, reads) });
    };
    const previous = modelReads(this.state, providerId)?.get(modelId);
    const retained: OptionRead = {
      observedAt: Math.max(previous?.observedAt ?? 0, provider.service?.refreshedAt ?? 0),
      options:
        modelId === undefined
          ? previous?.options?.filter((item) => item.id === 'model')
          : undefined,
    };
    const pending: OptionRead = { ...retained, pending: true };
    publish(pending);
    const current = () =>
      this.state.options.get(key)?.get(modelId) === pending &&
      this.state.catalog?.providers.some((item) => providerKey(item) === key);

    try {
      const snapshot = await this.client.discoverOptions(provider, modelId);
      if (!current()) {
        return undefined;
      }

      publish(snapshot);
      await this.refresh();
      return modelReads(this.state, providerId)?.get(modelId) === snapshot
        ? snapshot.options
        : undefined;
    } catch (error) {
      if (!current()) {
        return undefined;
      }

      publish(retained);
      await this.refresh();
      throw error;
    }
  }

  async testConnection(provider: ManagedProvider) {
    const key = providerKey(provider);
    const pending: Diagnostic = { connection: 'checking' };
    const at = Date.now();
    this.update({ diagnostics: updateMap(this.state.diagnostics, key, pending) });
    try {
      const result = await this.client.testConnection(provider);
      if (this.state.diagnostics.get(key) !== pending) {
        return;
      }

      const diagnostic = {
        connection: 'ready' as const,
        at,
        message: result.canResume ? '握手成功，支持恢复会话' : '握手成功，尚不支持恢复会话',
      };
      this.update({ diagnostics: updateMap(this.state.diagnostics, key, diagnostic) });
    } catch (error) {
      if (this.state.diagnostics.get(key) !== pending) {
        return;
      }

      const diagnostic = { connection: 'failed' as const, at, message: message(error) };
      this.update({ diagnostics: updateMap(this.state.diagnostics, key, diagnostic) });
      throw error;
    } finally {
      if (this.state.catalog) {
        await this.refresh();
      }
    }
  }

  openHistory() {
    if (this.state.history) {
      return;
    }

    this.guard(() => {
      ++this.historySequence;
      ++this.detailSequence;
      this.update({
        editor: undefined,
        dialog: undefined,
        conflict: undefined,
        showPane: false,
        error: this.catalogError,
        notice: undefined,
        history: { items: [], query: '', pending: false, hasMore: false },
      });

      if (this.state.catalog?.projectName) {
        this.loadHistory().catch((error: unknown) => this.update({ error: message(error) }));
      }
    });
  }

  selectGroup(group: TaskGroup) {
    const history = this.state.history;
    if (!history) {
      return;
    }

    ++this.detailSequence;
    this.update({
      showPane: true,
      history: {
        ...history,
        selected: group,
        groupError: undefined,
        detail: undefined,
        detailError: undefined,
        detailId: undefined,
      },
    });
  }

  showTaskDirectory() {
    const history = this.state.history;
    if (history) {
      const selected = history.items.find((group) => group.id === history.selected?.id);
      this.update({
        showPane: false,
        history: { ...history, selected: selected ?? history.items[0], groupError: undefined },
      });
    }
  }

  async loadHistory(
    filter?: TaskStatus,
    append = false,
    keep = false,
    query = this.state.history?.query ?? '',
  ) {
    const history = this.state.history;
    if (!history) {
      return;
    }
    if (append && history.pending) {
      return;
    }

    const sequence = ++this.historySequence;
    const changed = history.filter !== filter || history.query !== query;
    if (changed) {
      ++this.detailSequence;
    }
    const itemsBefore = changed ? [] : history.items;
    if (!keep) {
      const requested: HistoryPage = {
        ...(changed ? { hasMore: false } : history),
        query,
        filter,
        items: itemsBefore,
        pending: true,
        error: undefined,
      };
      this.update({ history: requested, ...(changed && { showPane: false }) });
    }
    const limit = keep ? Math.max(pageSize, itemsBefore.length) : pageSize;
    await this.readGroups(sequence, append ? [...itemsBefore] : [], limit, keep);
  }

  private async readGroups(sequence: number, items: TaskGroup[], remaining: number, keep: boolean) {
    const history = this.state.history;
    if (!history) {
      return;
    }

    try {
      let hasMore = true;
      while (remaining > 0 && hasMore) {
        const limit = Math.min(50, remaining);
        const last = items.at(-1);
        const results = await this.client.groups({
          query: history.query.trim() || undefined,
          status: history.filter,
          limit,
          after: last && { createdAt: last.createdAt, id: last.id },
        });

        if (sequence !== this.historySequence || !this.state.history) {
          return;
        }

        items.push(...results.items);
        hasMore = results.hasMore;
        remaining -= limit;
      }

      this.publishHistory(sequence, items, hasMore, keep);
    } catch (error) {
      this.failHistory(sequence, error);
    }
  }

  private publishHistory(sequence: number, items: TaskGroup[], hasMore: boolean, keep: boolean) {
    const latest = this.state.history;
    if (!latest || sequence !== this.historySequence) {
      return;
    }

    const changed = latest.hasMore !== hasMore || !equalValue(latest.items, items);
    if (!keep || latest.error || changed) {
      const matched = items.find((group) => group.id === latest.selected?.id);
      const selected = matched ?? (this.state.showPane ? latest.selected : items[0]);
      this.update({
        history: {
          ...latest,
          items,
          selected,
          hasMore,
          pending: false,
          error: undefined,
          groupError: matched ? undefined : latest.groupError,
        },
      });
    }
  }

  private failHistory(sequence: number, error: unknown) {
    const latest = this.state.history;
    if (!latest || sequence !== this.historySequence) {
      return;
    }

    const failure = message(error);
    if (latest.error !== failure || latest.pending) {
      this.update({ history: { ...latest, error: failure, pending: false } });
    }
  }

  private async refreshHistory() {
    const history = this.state.history;
    if (!history || history.pending) {
      return;
    }

    const detailSequence = this.detailSequence;
    const historySequence = this.historySequence + 1;
    await this.loadHistory(history.filter, false, true);
    if (historySequence === this.historySequence) {
      await this.refreshActiveGroup(historySequence);
    }
    const current = this.state.history;
    const superseded =
      historySequence !== this.historySequence || detailSequence !== this.detailSequence;

    if (!current?.detailId || superseded || detailSequence === this.detailPending) {
      return;
    }

    const summary = current.selected?.tasks.find((item) => item.id === current.detailId);
    const detail = current.detail;
    if (
      current.detailError ||
      !detail ||
      (summary ? summary.revision > detail.revision : detail.finishedAt === null)
    ) {
      await this.openDetail(current.detailId, true);
    }
  }

  private async refreshActiveGroup(sequence: number) {
    const history = this.state.history;
    const selected = history?.selected;
    if (!this.state.showPane || !selected) {
      return;
    }

    const updated = history.items.some((group) => group.id === selected.id);

    if (!history.error && updated) {
      return;
    }

    const current = () => {
      const latest = this.state.history;
      if (
        sequence === this.historySequence &&
        this.state.showPane &&
        latest?.selected?.id === selected.id
      ) {
        return latest;
      }
    };

    try {
      const result = await this.client.groups({ groupId: selected.id, limit: 1 });
      const group = result.items.find((item) => item.id === selected.id);
      if (!group) {
        throw new Error('未找到当前批次，请返回任务目录。');
      }

      const latest = current();
      if (latest && (latest.groupError || !equalValue(latest.selected, group))) {
        this.update({ history: { ...latest, selected: group, groupError: undefined } });
      }
    } catch (error) {
      const latest = current();
      const failure = message(error);
      if (latest && latest.groupError !== failure) {
        this.update({ history: { ...latest, groupError: failure } });
      }
    }
  }

  async openDetail(id: string, keep = false) {
    const history = this.state.history;
    if (!history) {
      return;
    }

    const sequence = ++this.detailSequence;
    this.detailPending = sequence;
    if (!keep) {
      this.update({
        showPane: true,
        history: { ...history, detailId: id, detail: undefined, detailError: undefined },
      });
    }
    try {
      const result = await this.client.detail(id);
      if (sequence === this.detailSequence && this.state.history) {
        const current = this.state.history;
        if (current.detailError || !equalValue(current.detail, result)) {
          this.update({ history: { ...current, detail: result, detailError: undefined } });
        }
      }
    } catch (error) {
      if (sequence === this.detailSequence && this.state.history) {
        const failure = message(error);
        if (this.state.history.detailError !== failure) {
          this.update({ history: { ...this.state.history, detailError: failure } });
        }
      }
    } finally {
      if (this.detailPending === sequence) {
        this.detailPending = undefined;
      }
    }
  }

  closeDetail() {
    ++this.detailSequence;
    const history = this.state.history;
    if (history) {
      this.update({
        history: { ...history, detailId: undefined, detail: undefined, detailError: undefined },
      });
    }
  }
}
