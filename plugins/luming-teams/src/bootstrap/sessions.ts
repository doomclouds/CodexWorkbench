import { sessionKey } from '../core/projects/project.ts';
import { withSession } from '../core/sessions/manager.ts';
import {
  configure,
  createDeepSeekProvider,
  type ModelSelection,
} from '../providers/deepseek-harness/provider.ts';
import { teamsHome } from '../storage/home.ts';
import { projectRoot } from '../storage/projects.ts';
import { createSessionStore } from '../storage/sessions/store.ts';

interface TeamOptions {
  readonly directory?: string;
  readonly dshEntry?: string;
}

interface MemberTarget {
  readonly project: string;
  readonly memberId: string;
}

function identify(target: MemberTarget) {
  return sessionKey(projectRoot(target.project), target.memberId);
}

export function createTeamSessions(options: TeamOptions = {}) {
  const store = createSessionStore(options.directory ?? teamsHome());
  const provider = createDeepSeekProvider(options.dshEntry);

  return {
    inspect(target: MemberTarget) {
      return withSession(store, identify(target), provider, async (session, binding) => ({
        binding,
        options: session.options,
      }));
    },
    async prompt(target: MemberTarget, text: string, selection: ModelSelection = {}) {
      if (!text.trim()) {
        throw new Error('Expected a nonempty prompt.');
      }

      return withSession(store, identify(target), provider, async (session, binding) => {
        await configure(session, selection);
        const reply = await session.prompt(text);

        return { binding, reply, options: session.options };
      });
    },
  };
}
