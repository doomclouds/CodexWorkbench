import type { TaskOrigin } from '../contracts/task.ts';
import { createTaskService } from '../core/tasks/service.ts';
import { teamsHome } from '../storage/home.ts';
import { bindProject } from '../storage/projects.ts';
import { taskOwnership } from '../storage/tasks/ownership.ts';
import { createTaskStore } from '../storage/tasks/store.ts';
import { createMemberRunner } from './sessions.ts';

interface TaskOptions {
  project: string;
  directory?: string;
  origin?: TaskOrigin;
}

export function createTeamTasks(options: TaskOptions) {
  const project = bindProject(options.project);
  const directory = options.directory ?? teamsHome();
  const runner = createMemberRunner({ directory });
  const store = createTaskStore(directory, project.root);

  return createTaskService(
    project.root,
    store,
    {
      ...taskOwnership(directory),
      async run(memberId, text, observer) {
        await runner.prompt({ project, memberId }, text, observer);
      },
    },
    options.origin ?? {},
  );
}
