import { createServer } from '../server/server.ts';
import { bindProject, projectNames } from '../storage/projects.ts';
import { createTeamConfiguration } from './configuration.ts';
import { createBoundTasks } from './tasks.ts';

interface Options {
  directory?: string;
  cardHtml: string;
  adminHtml: string;
  iconSrc: string;
}

export function createTeamMcp({ directory, cardHtml, adminHtml, iconSrc }: Options) {
  const { members, provider } = createTeamConfiguration(directory);

  return createServer({
    cardHtml,
    adminHtml,
    iconSrc,
    administration: { members, provider, projectNames },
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
