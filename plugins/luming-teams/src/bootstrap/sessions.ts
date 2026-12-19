import type { Member } from '../contracts/configuration.ts';
import type { SessionBinding } from '../contracts/identity.ts';
import { memberPrompt } from '../core/members/instructions.ts';
import type { ProviderSession } from '../core/ports/provider.ts';
import type { ExecutionObserver } from '../core/ports/tasks.ts';
import { sessionKey } from '../core/projects/project.ts';
import { withSession } from '../core/sessions/manager.ts';
import { configure, createLocalAcpProvider } from '../providers/acp/provider.ts';
import { createDeepSeekProvider } from '../providers/deepseek-harness/provider.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import { teamsHome } from '../storage/home.ts';
import { bindProject, type BoundProject } from '../storage/projects.ts';
import { createSessionStore } from '../storage/sessions/store.ts';

interface TeamOptions {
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
) => Promise<T>;

export function createTeamSessions(options: TeamOptions = {}) {
  const runner = createMemberRunner(options);

  function bind(target: MemberTarget<string>) {
    return { project: bindProject(target.project), memberId: target.memberId };
  }

  return {
    inspect: async (target: MemberTarget<string>) => runner.inspect(bind(target)),
    prompt: async (target: MemberTarget<string>, text: string) => runner.prompt(bind(target), text),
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
  ) {
    const key = sessionKey(target.project.id, target.memberId);

    return withSession<T>(store, key, () => {
      target.project.assertCurrent();
      const { member, provider } = configuration.snapshot(key.memberId);
      if (!member.enabled || !provider.enabled) {
        throw new Error('Member or provider is disabled.');
      }

      observer?.start(member, provider);

      return {
        cwd: target.project.root,
        openObserver: observer,
        provider:
          provider.kind === 'deepseek-harness'
            ? createDeepSeekProvider(provider.settings, provider.id)
            : createLocalAcpProvider(provider),
        endpoint: {
          kind: provider.kind,
          entryPath: provider.settings.entryPath,
          args: provider.settings.args ?? [],
        },
        operation: (session, binding) => run(session, binding, member),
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
    async prompt(target: MemberTarget<BoundProject>, text: string, observer?: ExecutionObserver) {
      if (!text.trim()) {
        throw new Error('Expected a nonempty prompt.');
      }

      return dispatch(
        target,
        async (session, binding, member) => {
          observer?.configuring(binding);
          await configure(session, {
            model: member.modelId,
            reasoningEffort: member.reasoningEffort ?? undefined,
          });
          const prompt = memberPrompt(member, text);
          target.project.assertCurrent();
          observer?.dispatch(session.options);
          const reply = await session.prompt(prompt, observer);
          observer?.completed(reply);

          return { binding, reply, options: session.options };
        },
        observer,
      );
    },
  };
}
