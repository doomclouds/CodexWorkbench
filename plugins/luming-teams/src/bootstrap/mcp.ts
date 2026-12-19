import { createServer } from '../server/server.ts';
import { bindProject, projectName } from '../storage/projects.ts';
import { createTeamConfiguration } from './configuration.ts';
import { createBoundTasks } from './tasks.ts';

interface Options {
  directory?: string;
  cardHtml: string;
  adminHtml: string;
}

export function createTeamMcp({ directory, cardHtml, adminHtml }: Options) {
  const { members, provider } = createTeamConfiguration(directory);

  return createServer({
    cardHtml,
    adminHtml,
    administration: { members, provider, projectName },
    candidates: () => members.candidates(),
    open(path, threadId) {
      const project = bindProject(path);

      return {
        id: project.id,
        createTasks: () => createBoundTasks(project, directory, { threadId }),
        assertCurrent: () => project.assertCurrent(path),
      };
    },
  });
}
