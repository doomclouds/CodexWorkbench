import { createServer } from '../server/server.ts';
import { bindProject } from '../storage/projects.ts';
import { createTeamConfiguration } from './configuration.ts';
import { createTeamTasks } from './tasks.ts';

interface Options {
  directory?: string;
  cardHtml: string;
}

export function createTeamMcp({ directory, cardHtml }: Options) {
  const { members } = createTeamConfiguration(directory);

  return createServer({
    cardHtml,
    candidates: () => members.candidates(),
    open(path, threadId) {
      const project = bindProject(path);
      const tasks = createTeamTasks({ directory, project: project.root, origin: { threadId } });

      return {
        tasks,
        assertCurrent() {
          project.assertCurrent();
          if (bindProject(path).root !== project.root) {
            throw new Error('Project directory changed.');
          }
        },
      };
    },
  });
}
