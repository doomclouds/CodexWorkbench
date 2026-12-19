import type { Member } from '../contracts/configuration.ts';
import type { SessionBinding } from '../contracts/identity.ts';
import { memberPrompt } from '../core/members/instructions.ts';
import type { ProviderSession } from '../core/ports/provider.ts';
import type { ExecutionObserver } from '../core/ports/tasks.ts';
import { sessionKey } from '../core/projects/project.ts';
import { withSession } from '../core/sessions/manager.ts';
import { configure, createDeepSeekProvider } from '../providers/deepseek-harness/provider.ts';
import { createConfigurationStore } from '../storage/configuration/store.ts';
import { teamsHome } from '../storage/home.ts';
import { projectRoot } from '../storage/projects.ts';
import { createSessionStore } from '../storage/sessions/store.ts';

interface TeamOptions {
  readonly directory?: string;
}

interface MemberTarget {
  readonly project: string;
  readonly memberId: string;
}

type Operation<T> = (
  session: ProviderSession,
  binding: SessionBinding,
  member: Member,
) => Promise<T>;

export function createTeamSessions(options: TeamOptions = {}) {
  const runner = createMemberRunner(options);

  return {
    inspect: (target: MemberTarget) => runner.inspect(target),
    prompt: (target: MemberTarget, text: string) => runner.prompt(target, text),
  };
}

export function createMemberRunner(options: TeamOptions) {
  const directory = options.directory ?? teamsHome();
  const configuration = createConfigurationStore(directory);
  const store = createSessionStore(directory);

  function dispatch<T>(target: MemberTarget, run: Operation<T>, observer?: ExecutionObserver) {
    const key = sessionKey(projectRoot(target.project), target.memberId);

    return withSession<T>(store, key, () => {
      const { member, provider } = configuration.snapshot(key.memberId);
      if (!member.enabled || !provider.enabled) {
        throw new Error('Member or provider is disabled.');
      }

      observer?.start(member, provider);

      return {
        opening: (previous) => observer?.opening(previous),
        provider: createDeepSeekProvider(provider.settings),
        operation: (session, binding) => run(session, binding, member),
      };
    });
  }

  return {
    async inspect(target: MemberTarget) {
      return dispatch(target, async (session, binding) => ({
        binding,
        options: session.options,
      }));
    },
    async prompt(target: MemberTarget, text: string, observer?: ExecutionObserver) {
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
          observer?.dispatch(session.options);
          observer?.working();
          const reply = await session.prompt(prompt, observer);
          observer?.completed(reply);

          return { binding, reply, options: session.options };
        },
        observer,
      );
    },
  };
}
