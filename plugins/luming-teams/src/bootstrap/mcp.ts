import { createServer } from '../server/server.ts';
import { bindProject, projectName } from '../storage/projects.ts';
import { createTeamConfiguration } from './configuration.ts';
import { createBoundTasks } from './tasks.ts';
import type { Credentials } from './credentials.ts';

interface Options {
  credentials?: Credentials;
  directory?: string;
  cardHtml: string;
  adminHtml: string;
  iconSrc: string;
}

export function createTeamMcp({ directory, cardHtml, adminHtml, iconSrc, credentials }: Options) {
  const { members, provider } = createTeamConfiguration(directory, credentials);

  return createServer({
    cardHtml,
    adminHtml,
    iconSrc,
    administration: { members, provider, projectName },
    candidates: () => members.candidates(),
    open(path, threadId) {
      const project = bindProject(path);

      return {
        id: project.id,
        createTasks: () => createBoundTasks(project, directory, { threadId }, credentials),
        assertCurrent: () => project.assertCurrent(path),
      };
    },
  });
}
