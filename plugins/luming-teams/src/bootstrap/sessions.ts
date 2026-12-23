import {
  permissionModeSchema,
  type Member,
  type PermissionMode,
} from '../contracts/configuration.ts';
import type { SessionBinding } from '../contracts/identity.ts';
import { requireDshModel } from '../contracts/dsh.ts';
import { canWrite } from '../contracts/permissions.ts';
import { memberPrompt } from '../core/members/instructions.ts';
import type { ProviderSession } from '../core/ports/provider.ts';
import type { ExecutionObserver } from '../core/ports/tasks.ts';
import { sessionKey } from '../core/projects/project.ts';
import { withSession } from '../core/sessions/manager.ts';
import { configure, createLocalAcpProvider } from '../providers/acp/provider.ts';
import { createDeepSeekProvider } from '../providers/deepseek-harness/provider.ts';
import { openMemberBridge } from '../server/member/bridge.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import { teamsHome } from '../storage/home.ts';
import { bindProject, type BoundProject } from '../storage/projects.ts';
import { createPermissionPatch } from '../storage/sessions/permission-patch.ts';
import { createSessionStore } from '../storage/sessions/store.ts';
import type { Credentials } from './credentials.ts';

interface TeamOptions {
  readonly credentials?: Credentials;
  readonly directory?: string;
}

interface MemberTarget<Project> {
  readonly project: Project;
  readonly memberId: string;
}

type Operation<T> = (
  session: ProviderSession,
  binding: SessionBinding,
  member: Member,
  assertCurrent: () => void,
) => Promise<T>;

export function createTeamSessions(options: TeamOptions = {}) {
  const runner = createMemberRunner(options);

  function bind(target: MemberTarget<string>) {
    return { project: bindProject(target.project), memberId: target.memberId };
  }

  return {
    inspect: async (target: MemberTarget<string>) => runner.inspect(bind(target)),
    prompt: async (
      target: MemberTarget<string>,
      text: string,
      access: PermissionMode = 'read-only',
    ) => runner.prompt(bind(target), text, undefined, access),
  };
}

export function createMemberRunner(options: TeamOptions) {
  const directory = options.directory ?? teamsHome();
  const configuration = createConfigurationStore(directory);
  const store = createSessionStore(directory);

  function dispatch<T>(
    target: MemberTarget<BoundProject>,
    run: Operation<T>,
    observer?: ExecutionObserver,
    access: PermissionMode = 'read-only',
  ) {
    const key = sessionKey(target.project.id, target.memberId);

    return withSession<T>(store, key, () => {
      target.project.assertCurrent();
      const { member, provider } = configuration.snapshot(key.memberId);
      if (!member.enabled || !provider.enabled) {
        throw new Error('Member or provider is disabled.');
      }

      if (provider.kind === 'deepseek-harness') {
        requireDshModel(member.modelId);
      }
      if (access === 'workspace-write' && !canWrite(provider, member)) {
        throw new Error('Workspace write access denied.');
      }

      observer?.start(member, provider);
      const endpoint = {
        kind: provider.kind,
        entryPath: provider.settings.entryPath,
        args: provider.settings.args ?? [],
        permissionMode: access,
      };

      return {
        cwd: target.project.root,
        openObserver: observer,
        provider:
          provider.kind === 'deepseek-harness'
            ? createDeepSeekProvider(
                provider.settings,
                provider.id,
                access,
                createPermissionPatch,
                openMemberBridge,
                options.credentials,
              )
            : createLocalAcpProvider(provider, openMemberBridge),
        endpoint,
        operation: (session, binding) =>
          run(session, binding, member, () => store.assertCurrent(binding, endpoint)),
      };
    });
  }

  return {
    async inspect(target: MemberTarget<BoundProject>) {
      return dispatch(target, async (session, binding) => ({
        binding,
        options: session.options,
      }));
    },
    async prompt(
      target: MemberTarget<BoundProject>,
      text: string,
      observer?: ExecutionObserver,
      access: PermissionMode = 'read-only',
    ) {
      if (!text.trim()) {
        throw new Error('Expected a nonempty prompt.');
      }

      permissionModeSchema.parse(access);

      return dispatch(
        target,
        async (session, binding, member, assertCurrent) => {
          observer?.configuring(binding);
          await configure(session, {
            model: member.modelId,
            reasoningEffort: member.reasoningEffort ?? undefined,
          });
          const prompt = memberPrompt(member, text);
          target.project.assertCurrent();
          assertCurrent();
          observer?.dispatch(session.options);
          const reply = await session.prompt(prompt, observer);
          observer?.completed(reply);

          return { binding, reply, options: session.options };
        },
        observer,
        access,
      );
    },
  };
}
