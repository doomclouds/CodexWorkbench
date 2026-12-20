import { realpathSync, statSync } from 'node:fs';
import { parse, sep } from 'node:path';
import type { ProjectId } from '../contracts/identity.ts';
import { isFullyQualifiedPath } from '../core/projects/paths.ts';

export interface BoundProject {
  readonly id: ProjectId;
  readonly root: string;
  assertCurrent(directory?: string): void;
}

function identify(root: string): ProjectId {
  const info = statSync(root, { bigint: true });
  if (!info.isDirectory()) {
    throw new Error('Expected a project directory.');
  }

  return JSON.stringify([
    root,
    info.dev.toString(),
    info.ino.toString(),
    info.birthtimeNs.toString(),
  ]) as ProjectId;
}

function projectPath(id: string): string {
  const identity: unknown = JSON.parse(id);
  if (!Array.isArray(identity) || typeof identity[0] !== 'string') {
    throw new Error('Invalid project identity.');
  }

  return identity[0];
}

export function projectName(id: string) {
  return parse(projectPath(id)).base || '根目录';
}

export function bindProject(directory: string): BoundProject {
  if (!isFullyQualifiedPath(directory, sep)) {
    throw new Error('Expected an absolute project root.');
  }

  const root = realpathSync.native(directory);
  const id = identify(root);

  return {
    id,
    root,
    assertCurrent(source = root) {
      if (realpathSync.native(source) !== root || identify(root) !== id) {
        throw new Error('The authorized project directory has changed.');
      }
    },
  };
}
