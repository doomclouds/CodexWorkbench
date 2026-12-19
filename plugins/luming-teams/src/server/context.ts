import { fileURLToPath } from 'node:url';
import type { createTaskService } from '../core/tasks/service.ts';

export type Tasks = ReturnType<typeof createTaskService>;
export interface Project {
  id: string;
  tasks: Tasks;
  assertCurrent(): void;
}
export type OpenProject = (
  directory: string,
  threadId: string,
) => {
  id: string;
  createTasks(): Tasks;
  assertCurrent: () => void;
};
export type Metadata = Record<string, unknown> | undefined;

export class TeamError extends Error {}

function localProject(meta: Metadata) {
  const state = meta?.['codex/sandbox-state'];
  if (!state || typeof state !== 'object' || !('sandboxCwd' in state)) {
    throw new TeamError('宿主未提供项目目录，无法操作任务。');
  }

  const uri = state.sandboxCwd;
  if (typeof uri !== 'string' || !uri.startsWith('file:///')) {
    throw new TeamError('仅支持宿主提供的本地项目目录。');
  }

  const url = new URL(uri);
  if (url.host || url.search || url.hash) {
    throw new TeamError('项目目录必须是本地文件 URI。');
  }

  return fileURLToPath(url);
}

export function requireThread(meta: Metadata) {
  const threadId = meta?.threadId;
  if (typeof threadId !== 'string' || !threadId.trim()) {
    throw new TeamError('缺少宿主对话标识，无法确认任务归属。');
  }
  if (!threadId.isWellFormed() || threadId.includes('\0')) {
    throw new TeamError('宿主对话标识无效。');
  }

  return threadId;
}

export function createContexts(open: OpenProject) {
  const contexts = new Map<string, Project>();
  const services = new Map<string, Tasks>();

  function current(meta: Metadata) {
    const threadId = requireThread(meta);
    const directory = localProject(meta);
    const key = JSON.stringify([threadId, directory]);
    let project = contexts.get(key);
    if (!project) {
      const binding = open(directory, threadId);
      const identity = JSON.stringify([threadId, binding.id]);
      let tasks = services.get(identity);
      if (!tasks) {
        tasks = binding.createTasks();
        services.set(identity, tasks);
      }
      project = { id: binding.id, tasks, assertCurrent: binding.assertCurrent };
      contexts.set(key, project);
    }

    project.assertCurrent();
    return project;
  }

  return {
    current,
    async drain() {
      await Promise.all([...services.values()].map((tasks) => tasks.drain()));
    },
  };
}
