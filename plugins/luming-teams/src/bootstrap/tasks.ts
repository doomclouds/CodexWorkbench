import type { TaskOrigin } from '../contracts/task.ts';
import { createTaskService } from '../core/tasks/service.ts';
import { teamsHome } from '../storage/home.ts';
import { bindProject, type BoundProject } from '../storage/projects.ts';
import { taskOwnership } from '../storage/tasks/ownership.ts';
import { createTaskStore } from '../storage/tasks/store.ts';
import { createMemberRunner } from './sessions.ts';

interface TaskOptions {
  project: string;
  directory?: string;
  origin?: TaskOrigin;
}

export function createTeamTasks(options: TaskOptions) {
  return createBoundTasks(bindProject(options.project), options.directory, options.origin);
}

export function createBoundTasks(
  project: BoundProject,
  directory = teamsHome(),
  origin: TaskOrigin = {},
) {
  const runner = createMemberRunner({ directory });
  const store = createTaskStore(directory, project.id);

  return createTaskService(
    project.id,
    store,
    {
      ...taskOwnership(directory),
      async run(memberId, text, observer, access) {
        await runner.prompt({ project, memberId }, text, observer, access);
      },
    },
    origin,
  );
}
