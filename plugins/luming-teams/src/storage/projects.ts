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

function suffixes(path: string): string[] {
  const parts = path.slice(parse(path).root.length).split(sep).filter(Boolean);
  return parts.length ? parts.map((_, index) => parts.slice(-1 - index).join('/')) : ['根目录'];
}

export function projectNames(ids: Set<string>, currentId?: string) {
  const paths = Map.groupBy([...ids].sort(), projectPath);
  const counts = new Map<string, number>();
  for (const path of paths.keys()) {
    for (const suffix of suffixes(path)) {
      counts.set(suffix, (counts.get(suffix) ?? 0) + 1);
    }
  }

  const names = new Map<string, string>();
  const ordinals = new Map<string, number>();
  for (const [path, projects] of paths) {
    const options = suffixes(path);
    const unique = options.find((suffix) => counts.get(suffix) === 1);
    const label = unique ?? options[0]!;
    const kind = projects.includes(currentId ?? '') ? '历史' : '记录';
    for (const id of projects) {
      if (id === currentId || (unique && projects.length === 1)) {
        names.set(id, label);
        continue;
      }

      let n = ordinals.get(label) ?? 0;
      let name: string;
      do {
        n += 1;
        name = label + '（' + kind + ' ' + n + '）';
      } while (counts.has(name));
      ordinals.set(label, n);
      names.set(id, name);
    }
  }

  return names;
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
